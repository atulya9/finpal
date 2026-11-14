import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import { FILTER_VERSION, type Filter } from '../filter/types'
import {
  BASELINE_SCHEMA_VERSION,
  DB_NAME,
  MIGRATION_21_SQL,
  MIGRATION_22_SQL,
  MIGRATION_23_SQL,
  MIGRATION_24_SQL,
  MIGRATION_25_SQL,
  MIGRATION_26_SQL,
  MIGRATION_27_SQL,
  MIGRATION_28_SQL,
  MIGRATION_29_SQL,
  MIGRATION_30_SQL,
  MIGRATION_31_SQL,
  MIGRATION_32_SQL,
  SCHEMA_SQL,
  SCHEMA_VERSION,
  SEED_CASH_ACCOUNT,
  SEED_CATEGORIES,
} from './schema'
import { backfillManualEdits } from './manualEdits'
import { nowIso } from './util'

let dbPromise: Promise<SQLiteDatabase> | null = null
let openedForVersion = 0
let restoring = false
let inFlightWork = 0
let migrating = false

const sharedObjectGuards = new WeakSet<object>()

/**
 * Android converts a SQLite shared object to an integer, then looks it up on
 * another thread. Concurrent prepares can miss a live database and reject
 * prepareAsync. The same call succeeds on a later turn.
 * https://github.com/expo/expo/issues/50855
 */
function isLostSharedObject(error: unknown): boolean {
  const parts: string[] = []
  let current: unknown = error
  for (let depth = 0; depth < 5 && current != null; depth += 1) {
    if (current instanceof Error) {
      parts.push(current.message)
      current = current.cause
    } else {
      parts.push(String(current))
      break
    }
  }
  const text = parts.join('\n')
  return (
    text.includes('NativeDatabase.prepareAsync') &&
    (text.includes("doesn't contain valid id") || text.includes('already released'))
  )
}

async function retryLostSharedObject<T>(run: () => Promise<T>): Promise<T> {
  let error: unknown
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await run()
    } catch (caught) {
      error = caught
      if (!isLostSharedObject(caught) || attempt === 2) throw caught
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }
  throw error
}

type AsyncMethod = (...args: never[]) => Promise<unknown>

function guardMethod(db: object, record: Record<string, unknown>, name: string): void {
  const original = record[name]
  if (typeof original !== 'function') return
  const method = original as AsyncMethod
  record[name] = (...args: never[]) => retryLostSharedObject(() => method.apply(db, args))
}

function installSharedObjectRetry(db: SQLiteDatabase): SQLiteDatabase {
  if (sharedObjectGuards.has(db)) return db
  sharedObjectGuards.add(db)
  const record = db as unknown as Record<string, unknown>
  for (const name of ['runAsync', 'getAllAsync', 'getFirstAsync']) guardMethod(db, record, name)
  const exclusive = record.withExclusiveTransactionAsync
  if (typeof exclusive !== 'function') return db
  const openTransaction = exclusive as (
    this: SQLiteDatabase,
    task: (txn: SQLiteDatabase) => Promise<void>,
  ) => Promise<void>
  record.withExclusiveTransactionAsync = (task: (txn: SQLiteDatabase) => Promise<void>) =>
    retryLostSharedObject(() =>
      openTransaction.call(db, async (txn) => {
        installSharedObjectRetry(txn)
        await task(txn)
      }),
    )
  return db
}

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

/** A restore has started replacing the ledger (cleared only if the copy fails). */
export function isRestoring(): boolean {
  return restoring
}

/** The device ledger is being opened and upgraded. */
export function isMigrating(): boolean {
  return migrating
}

/** Block new ledger access until reload. Call the returned function only if the copy fails. */
export function beginRestore(): () => void {
  if (restoring) throw new Error('Restoring backup')
  restoring = true
  return () => {
    restoring = false
  }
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
  const db = installSharedObjectRetry(await openDatabaseAsync(DB_NAME))
  try {
    await db.execAsync('PRAGMA foreign_keys = ON;')
    migrating = true
    try {
      await migrate(db, migrationHooks ?? undefined)
    } finally {
      migrating = false
    }
  } catch (error) {
    try {
      await db.closeAsync()
    } catch {
      // Keep the migration error.
    }
    throw error
  }
  return db
}

/**
 * One schema step from version N to N + 1. Runs inside a transaction; must not COMMIT.
 * Foreign keys are OFF during steps (so a table rebuild's DROP does not cascade) and
 * PRAGMA foreign_key_check must be clean before the step commits.
 */
export type Migration = (db: SQLiteDatabase) => Promise<void>

/** v21: budget scope moves into filter_json; saved activity filters get a table. */
async function migrationV21(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_21_SQL)
  const budgets = await db.getAllAsync<{ id: string; category_id: string | null }>(
    'SELECT id, category_id FROM budgets',
  )
  const labelRows = await db.getAllAsync<{ budget_id: string; label_id: string }>(
    `SELECT bl.budget_id, bl.label_id
     FROM budget_labels bl
     LEFT JOIN labels l ON l.id = bl.label_id
     ORDER BY bl.budget_id, l.sort_order ASC, l.name ASC, bl.label_id ASC`,
  )
  const labelsByBudget = new Map<string, string[]>()
  for (const row of labelRows) {
    const list = labelsByBudget.get(row.budget_id)
    if (list) list.push(row.label_id)
    else labelsByBudget.set(row.budget_id, [row.label_id])
  }
  for (const budget of budgets) {
    const filter: Filter = {
      version: FILTER_VERSION,
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
    }
    if (budget.category_id) filter.categoryIds = [budget.category_id]
    const labelIds = labelsByBudget.get(budget.id)
    if (labelIds && labelIds.length > 0) filter.labelIds = labelIds
    await db.runAsync(
      'UPDATE budgets SET filter_json = ? WHERE id = ?',
      JSON.stringify(filter),
      budget.id,
    )
  }
}

/** v22: any number of budgets can be pinned, in pin_order. display_order is left untouched. */
async function migrationV22(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_22_SQL)
}

/** v23: optional budget name. */
async function migrationV23(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_23_SQL)
}

/** v24: which fields a merchant preference remembers. */
async function migrationV24(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_24_SQL)
}

/** v25: SMS rules can apply only to texts received at or after a timestamp. */
async function migrationV25(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_25_SQL)
}

/** v26: SMS rules can stop at a received-at time, exclusive. */
async function migrationV26(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_26_SQL)
}

/** v27: a deleted SMS transaction is not booked again by a reload. */
async function migrationV27(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_27_SQL)
}

/** v28: manual edits survive an SMS reload, including ones made before this version. */
async function migrationV28(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_28_SQL)
  await backfillManualEdits(db)
}

/** v29: tax concept mappings and the one-row tax profile. */
async function migrationV29(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_29_SQL)
}

/** v30: recurring series, per-cycle marks and transaction link overrides. */
async function migrationV30(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_30_SQL)
}

/**
 * v31: opening balance and credit limit on accounts. Balances now read
 * `balance_after_paise`, which a transfer booked from a credit text filled with the
 * destination's figure. That can't be told apart from a source figure, so SMS
 * transfers drop theirs; the next debit text on the source sets it again.
 */
async function migrationV31(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_31_SQL)
  await db.execAsync(
    `UPDATE transactions SET balance_after_paise = NULL WHERE kind = 'transfer' AND origin = 'sms'`,
  )
}

/** v32: Activity's card layout. */
async function migrationV32(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(MIGRATION_32_SQL)
}

/**
 * Ordered schema changes after the v20 baseline. MIGRATIONS[i] upgrades
 * user_version BASELINE_SCHEMA_VERSION + i to BASELINE_SCHEMA_VERSION + i + 1.
 * Append only; never edit a step that has shipped.
 */
export const MIGRATIONS: readonly Migration[] = [
  migrationV21,
  migrationV22,
  migrationV23,
  migrationV24,
  migrationV25,
  migrationV26,
  migrationV27,
  migrationV28,
  migrationV29,
  migrationV30,
  migrationV31,
  migrationV32,
]

export type SchemaErrorCode = 'pre-release' | 'too-new' | 'migration-failed'

export class SchemaError extends Error {
  constructor(
    readonly code: SchemaErrorCode,
    message: string,
    readonly fromVersion: number,
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = 'SchemaError'
  }
}

export const PRE_RELEASE_DATABASE_MESSAGE =
  'This database is from a pre-release build. Reinstall Finpal.'

export const MIGRATION_FAILED_MESSAGE =
  "Finpal couldn't upgrade its data. Your ledger was put back as it was; update or reinstall the app."

export const MIGRATION_BACKUP_FAILED_MESSAGE =
  "Finpal couldn't save a backup before upgrading its data, so nothing was changed. Free up storage and reopen the app."

export const MIGRATION_RESTORE_FAILED_MESSAGE =
  'Finpal could not upgrade its database or put the previous copy back.'

/** Called around pending migrations on the device ledger (not on a backup copy). */
export type MigrationHooks = {
  /** Save a copy before the first pending step. Throwing aborts the upgrade. */
  beforeMigrate?: (db: SQLiteDatabase, fromVersion: number) => Promise<void>
  /** Put the pre-migration copy back after a step failed. */
  onMigrationFailed?: (db: SQLiteDatabase, fromVersion: number, error: unknown) => Promise<void>
}

let migrationHooks: MigrationHooks | null = null

/** Installed by app start-up so getDb() backs up the ledger before upgrading it. */
export function setMigrationHooks(hooks: MigrationHooks | null): void {
  migrationHooks = hooks
}

async function userVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  return row?.user_version ?? 0
}

/**
 * Create the v20 baseline on a new database, then run every pending step.
 * A fresh database does not call backup hooks: there is nothing to restore.
 * `migrations` is for tests; the app always uses MIGRATIONS.
 */
export async function migrate(
  db: SQLiteDatabase,
  hooks: MigrationHooks = {},
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<void> {
  const target = BASELINE_SCHEMA_VERSION + migrations.length
  let current = await userVersion(db)
  const fresh = current === 0

  if (fresh) {
    await db.execAsync('PRAGMA journal_mode = WAL')
    await db.withTransactionAsync(async () => {
      await db.execAsync(SCHEMA_SQL)
      await seedDefaults(db)
      await db.execAsync(`PRAGMA user_version = ${BASELINE_SCHEMA_VERSION}`)
    })
    current = BASELINE_SCHEMA_VERSION
  } else if (current < BASELINE_SCHEMA_VERSION) {
    throw new SchemaError('pre-release', PRE_RELEASE_DATABASE_MESSAGE, current)
  }
  if (current > target) {
    throw new SchemaError(
      'too-new',
      'This database is from a newer version of Finpal. Update the app.',
      current,
    )
  }
  if (current === target) return

  if (!fresh) {
    try {
      await hooks.beforeMigrate?.(db, current)
    } catch (error) {
      throw new SchemaError('migration-failed', MIGRATION_BACKUP_FAILED_MESSAGE, current, {
        cause: error,
      })
    }
  }
  const fk = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys')
  await db.execAsync('PRAGMA foreign_keys = OFF')
  try {
    for (let version = current; version < target; version += 1) {
      const step = migrations[version - BASELINE_SCHEMA_VERSION]!
      // Same connection (not withExclusiveTransactionAsync): a restored backup is an
      // in-memory database that a second connection cannot see. Nothing else holds
      // this connection until getDb() resolves.
      await db.withTransactionAsync(async () => {
        // Old ledgers may already hold a dangling reference; only a step's own breakage fails it.
        const before = new Set((await db.getAllAsync('PRAGMA foreign_key_check')).map(fkKey))
        await step(db)
        const broken = (await db.getAllAsync('PRAGMA foreign_key_check')).find(
          (row) => !before.has(fkKey(row)),
        )
        if (broken)
          throw new Error(`Migration to v${version + 1} left broken references: ${fkKey(broken)}`)
        await db.execAsync(`PRAGMA user_version = ${version + 1}`)
      })
    }
  } catch (error) {
    await db.execAsync(`PRAGMA foreign_keys = ${fk?.foreign_keys ? 'ON' : 'OFF'}`)
    if (fresh || !hooks.onMigrationFailed) {
      throw new SchemaError('migration-failed', 'Finpal could not upgrade its database.', current, {
        cause: error,
      })
    }
    try {
      await hooks.onMigrationFailed(db, current, error)
    } catch (restoreError) {
      throw new SchemaError('migration-failed', MIGRATION_RESTORE_FAILED_MESSAGE, current, {
        cause: restoreError,
      })
    }
    throw new SchemaError('migration-failed', MIGRATION_FAILED_MESSAGE, current, { cause: error })
  }
  await db.execAsync(`PRAGMA foreign_keys = ${fk?.foreign_keys ? 'ON' : 'OFF'}`)
}

function fkKey(row: unknown): string {
  const r = row as { table?: unknown; rowid?: unknown; parent?: unknown; fkid?: unknown }
  return `${String(r.table)}:${String(r.rowid)}->${String(r.parent)}#${String(r.fkid)}`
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

  const accountCount = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM accounts')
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

export { newId } from './util'
