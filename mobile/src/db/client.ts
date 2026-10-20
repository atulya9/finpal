import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import { scheduleFromLegacy, type BudgetSchedule } from '../budgetSchedule'
import {
  BUDGET_LABELS_TABLE_SQL,
  BUDGETS_INDEX_SQL,
  BUDGETS_TABLE_SQL,
  DB_NAME,
  SCHEMA_SQL,
  SCHEMA_VERSION,
  SEED_CASH_ACCOUNT,
  SEED_CATEGORIES,
  SMS_MESSAGES_TABLE_SQL,
  SMS_EVENTS_TABLE_SQL,
  SMS_ENRICHMENT_TABLE_SQL,
  MERCHANT_PREFERENCE_LABELS_TABLE_SQL,
  MERCHANT_PREFERENCE_REVISIONS_TABLE_SQL,
  SMS_RULES_TABLE_SQL,
  TRANSACTIONS_INDEX_SQL,
  TRANSACTIONS_TABLE_SQL,
} from './schema'
import { importLegacyIfNeeded } from './legacy'
import { promoteLabelsToCategories } from './promote'
import { nowIso } from './util'

let dbPromise: Promise<SQLiteDatabase> | null = null
let openedForVersion = 0
let restoring = false
let inFlightWork = 0

/** Track SMS/background writers. UI writes holding a cached connection remain untracked. */
export async function trackDbWork<T>(fn: () => Promise<T>): Promise<T> {
  inFlightWork += 1
  try {
    return await fn()
  } finally {
    inFlightWork -= 1
  }
}

export async function waitForDbIdle(timeoutMs = 5000): Promise<void> {
  const startedAt = Date.now()
  while (inFlightWork > 0) {
    if (Date.now() - startedAt >= timeoutMs) throw new Error('Finpal is busy; try again')
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
  }
}

export function getDb(): Promise<SQLiteDatabase> {
  if (restoring) return Promise.reject(new Error('Restoring backup'))
  if (!dbPromise || openedForVersion !== SCHEMA_VERSION) {
    openedForVersion = SCHEMA_VERSION
    dbPromise = openAndMigrate().catch((err) => {
      dbPromise = null
      openedForVersion = 0
      throw err
    })
  }
  return dbPromise
}

/** Block new ledger access until reload. Call the returned function only if the copy fails. */
export function beginRestore(): () => void {
  if (restoring) throw new Error('Restoring backup')
  restoring = true
  return () => { restoring = false }
}

/** Reopen and migrate the restored ledger on the next getDb(). */
export async function closeDbForRestore(): Promise<void> {
  try {
    if (dbPromise) await (await dbPromise).closeAsync()
  } finally {
    dbPromise = null
    openedForVersion = 0
  }
}

async function openAndMigrate(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync(DB_NAME)
  await db.execAsync('PRAGMA foreign_keys = ON;')
  const versionRow = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
  )
  const fresh = (versionRow?.user_version ?? 0) === 0
  await migrate(db)
  await importLegacyIfNeeded(db)
  await promoteLabelsToCategories(db)
  if (fresh) await seedCategoriesIfEmpty(db)
  return db
}

export async function migrate(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
  )
  const current = row?.user_version ?? 0

  if (current === 0) {
    await db.execAsync(SCHEMA_SQL)
    await seedDefaults(db)
  }

  if (await budgetsTableNeedsRebuild(db)) {
    await recreateBudgetsTable(db)
  }

  if (await tableMissing(db, 'budget_labels')) {
    await db.execAsync(BUDGET_LABELS_TABLE_SQL)
  }

  if (current === 7) {
    await rebuildTransactionsDropInvest(db)
  }

  if (await columnMissing(db, 'transactions', 'counterparty_last4')) {
    await db.execAsync(
      'ALTER TABLE transactions ADD COLUMN counterparty_last4 TEXT',
    )
  }

  if (await columnMissing(db, 'transactions', 'sms_body')) {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN sms_body TEXT')
  }

  // Version 12 retains each original SMS leg independently of ledger direction.
  await db.execAsync(SMS_MESSAGES_TABLE_SQL)
  await db.execAsync(SMS_EVENTS_TABLE_SQL)
  await db.execAsync(SMS_ENRICHMENT_TABLE_SQL)
  // Version 18 remembers multiple labels alongside a merchant's name/category.
  await db.execAsync(MERCHANT_PREFERENCE_LABELS_TABLE_SQL)
  await db.execAsync(MERCHANT_PREFERENCE_REVISIONS_TABLE_SQL)
  for (const [column, definition] of [
    ['override_kind', "TEXT CHECK (override_kind IN ('spend','income','transfer'))"],
    ['override_ignored', 'INTEGER CHECK (override_ignored IN (0,1))'],
    ['base_kind', "TEXT CHECK (base_kind IN ('spend','income','transfer','unknown'))"],
    ['base_ignored_at', 'TEXT'],
  ]) if (await columnMissing(db, 'sms_enrichments', column!)) {
    await db.execAsync(`ALTER TABLE sms_enrichments ADD COLUMN ${column} ${definition}`)
  }
  if (current > 0 && current < 19) {
    // Previous preferences applied to all dates. Preserve that scope without
    // inferring a transaction type or ignored setting from old automatic output.
    await db.execAsync(`INSERT INTO merchant_preference_revisions
      (merchant_key,applies_from,display_name,name_set,category_id,category_set,created_at)
      SELECT merchant_key,0,display_name,name_set,category_id,category_set,updated_at FROM merchant_preferences p
      WHERE NOT EXISTS (SELECT 1 FROM merchant_preference_revisions r WHERE r.merchant_key=p.merchant_key);
      INSERT OR IGNORE INTO merchant_preference_revision_labels (revision_id,label_id)
      SELECT r.id,l.label_id FROM merchant_preference_labels l JOIN merchant_preference_revisions r USING(merchant_key);`)
  }
  if (current > 0 && current < 17) {
    // A missing previous default may have been deleted deliberately. Remember
    // that choice instead of silently recreating it during enrichment.
    for (const key of ['food', 'groceries', 'travel', 'shopping', 'bills']) {
      await db.runAsync(`INSERT OR IGNORE INTO merchant_category_mappings (category_key, category_id)
        VALUES (?, (SELECT id FROM categories WHERE archived_at IS NULL AND (id = ? OR name = ? COLLATE NOCASE) ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END LIMIT 1))`,
      key, `cat:${key}`, key, `cat:${key}`)
    }
  }
  if (current < 16) {
    await db.execAsync(`INSERT OR IGNORE INTO sms_events (message_id, sender, body, received_at, outcome)
      SELECT message_id, sender, body, received_at, 'legacy' FROM sms_messages`)
  }
  await db.execAsync(TRANSACTIONS_INDEX_SQL)
  // Version 13 stores user SMS rules. Shipped merchant names stay in code.
  if (await tableMissing(db, 'sms_rules')) {
    await db.execAsync(SMS_RULES_TABLE_SQL)
  }
  // Version 14 keeps a merged or deleted account so a later text can follow the merge
  // or leave the deleted account hidden.
  if (
    !(await tableMissing(db, 'accounts')) &&
    (await columnMissing(db, 'accounts', 'merged_into_id'))
  ) {
    await db.execAsync('ALTER TABLE accounts ADD COLUMN merged_into_id TEXT')
  }
  // Version 15 stores a budget as a start, an end, and whether that window repeats.
  if (
    !(await tableMissing(db, 'budgets')) &&
    !(await columnMissing(db, 'budgets', 'repeat')) &&
    (await columnMissing(db, 'budgets', 'repeats'))
  ) {
    await migrateBudgetSchedules(db)
  }
  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`)
}

async function columnMissing(
  db: SQLiteDatabase,
  table: string,
  column: string,
): Promise<boolean> {
  const cols = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(${table})`,
  )
  return !cols.some((col) => col.name === column)
}

async function tableMissing(
  db: SQLiteDatabase,
  name: string,
): Promise<boolean> {
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM sqlite_master
     WHERE type = 'table' AND name = ?`,
    name,
  )
  return (row?.n ?? 0) === 0
}

async function budgetsTableNeedsRebuild(
  db: SQLiteDatabase,
): Promise<boolean> {
  const cols = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(budgets)',
  )
  if (cols.length === 0) return true
  const names = new Set(cols.map((c) => c.name))
  // Older than the color and pin columns. Version 15 migrates `repeat` in place.
  return !names.has('color') || !names.has('display_order')
}

/** Drop kind=invest (folded into transfer). SQLite cannot ALTER a CHECK. */
async function rebuildTransactionsDropInvest(
  db: SQLiteDatabase,
): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = OFF')
  await db.execAsync('DROP TABLE IF EXISTS transactions_new')
  await db.execAsync(
    TRANSACTIONS_TABLE_SQL.replace(
      'CREATE TABLE IF NOT EXISTS transactions',
      'CREATE TABLE transactions_new',
    ),
  )
  await db.execAsync(`
    INSERT INTO transactions_new (
      id, amount_paise, direction, kind, origin, origin_ref,
      received_at, created_at, updated_at,
      account_id, counterparty_account_id, category_id,
      merchant, note, instrument, upi_ref, account_last4,
      balance_after_paise, confidence, confirmed_at, ignored_at
    )
    SELECT
      id, amount_paise, direction,
      CASE WHEN kind = 'invest' THEN 'transfer' ELSE kind END,
      origin, origin_ref,
      received_at, created_at, updated_at,
      account_id, counterparty_account_id, category_id,
      merchant, note, instrument, upi_ref, account_last4,
      balance_after_paise, confidence, confirmed_at, ignored_at
    FROM transactions
  `)
  await db.execAsync('DROP TABLE transactions')
  await db.execAsync('ALTER TABLE transactions_new RENAME TO transactions')
  await db.execAsync(TRANSACTIONS_INDEX_SQL)
  await db.execAsync('PRAGMA foreign_keys = ON')
}

/** Testing: drop and recreate `budgets` when the shape is stale. */
async function recreateBudgetsTable(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = OFF')
  await db.execAsync('DROP TABLE IF EXISTS budget_labels')
  await db.execAsync('DROP TABLE IF EXISTS budgets')
  await db.execAsync(BUDGETS_TABLE_SQL)
  await db.execAsync(BUDGETS_INDEX_SQL)
  await db.execAsync(BUDGET_LABELS_TABLE_SQL)
  await db.execAsync('PRAGMA foreign_keys = ON')
}

type LegacyBudgetRow = {
  id: string
  category_id: string | null
  amount_paise: number
  repeat: string
  starts_at: string
  ends_at: string | null
  color: string
  display_order: number | null
  created_at: string
  updated_at: string
}

/** Copy monthly, yearly, and custom budgets onto start, end, and repeats. */
async function migrateBudgetSchedules(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<LegacyBudgetRow>('SELECT * FROM budgets')
  const createNext = BUDGETS_TABLE_SQL.replace(
    'CREATE TABLE IF NOT EXISTS budgets',
    'CREATE TABLE budgets_v15',
  )
  await db.execAsync('PRAGMA foreign_keys = OFF')
  await db.execAsync('DROP TABLE IF EXISTS budgets_v15')
  await db.execAsync(createNext)
  for (const row of rows) {
    const schedule = scheduleFromLegacy({
      repeat: row.repeat,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
    }) ?? fallbackSchedule(row.starts_at, row.ends_at)
    await db.runAsync(
      `INSERT INTO budgets_v15 (
         id, category_id, amount_paise, starts_at, ends_at, repeats, every,
         active_from, until_at, color, display_order, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.category_id,
      row.amount_paise,
      schedule.startsAt,
      schedule.endsAt,
      schedule.repeats ? 1 : 0,
      schedule.every,
      schedule.activeFrom,
      schedule.untilAt,
      row.color,
      row.display_order,
      row.created_at,
      row.updated_at,
    )
  }
  await db.execAsync('DROP TABLE budgets')
  await db.execAsync('ALTER TABLE budgets_v15 RENAME TO budgets')
  await db.execAsync(BUDGETS_INDEX_SQL)
  await db.execAsync('PRAGMA foreign_keys = ON')
}

function fallbackSchedule(startsAt: string, endsAt: string | null): BudgetSchedule {
  return {
    startsAt,
    endsAt: endsAt && endsAt.length > 0 ? endsAt : startsAt,
    repeats: false,
    every: 'span',
    activeFrom: null,
    untilAt: null,
  }
}

async function seedDefaults(db: SQLiteDatabase): Promise<void> {
  const now = nowIso()
  const categoryCount = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM categories',
  )
  if ((categoryCount?.n ?? 0) === 0) {
    for (const [i, cat] of SEED_CATEGORIES.entries()) {
      await db.runAsync(
        `INSERT INTO categories
          (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
        cat.id,
        cat.name,
        cat.emoji,
        cat.kind,
        i,
        now,
        now,
      )
    }
  }

  const accountCount = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM accounts',
  )
  if ((accountCount?.n ?? 0) === 0) {
    const cash = SEED_CASH_ACCOUNT
    await db.runAsync(
      `INSERT INTO accounts
        (id, name, type, institution, last4, icon_key, emoji, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, NULL, NULL, ?, ?, NULL, ?, ?)`,
      cash.id,
      cash.name,
      cash.type,
      cash.icon_key,
      cash.emoji,
      now,
      now,
    )
  }
}

async function seedCategoriesIfEmpty(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM categories',
  )
  if ((row?.n ?? 0) > 0) return
  await seedDefaults(db)
}

export { newId } from './util'
