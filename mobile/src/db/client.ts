import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import {
  BUDGET_LABELS_TABLE_SQL,
  BUDGETS_TABLE_SQL,
  DB_NAME,
  SCHEMA_SQL,
  SCHEMA_VERSION,
  SEED_CASH_ACCOUNT,
  SEED_CATEGORIES,
  SMS_MESSAGES_TABLE_SQL,
  SMS_RULES_TABLE_SQL,
  TRANSACTIONS_INDEX_SQL,
  TRANSACTIONS_TABLE_SQL,
} from './schema'
import { importLegacyIfNeeded } from './legacy'
import { promoteLabelsToCategories } from './promote'
import { nowIso } from './util'

let dbPromise: Promise<SQLiteDatabase> | null = null
let openedForVersion = 0

export function getDb(): Promise<SQLiteDatabase> {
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

async function migrate(db: SQLiteDatabase): Promise<void> {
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
  await db.execAsync(TRANSACTIONS_INDEX_SQL)
  // Version 13 stores user SMS rules. Shipped merchant names stay in code.
  if (await tableMissing(db, 'sms_rules')) {
    await db.execAsync(SMS_RULES_TABLE_SQL)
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
  return !names.has('repeat') || !names.has('color') || !names.has('display_order')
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
  await db.execAsync(BUDGET_LABELS_TABLE_SQL)
  await db.execAsync('PRAGMA foreign_keys = ON')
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
