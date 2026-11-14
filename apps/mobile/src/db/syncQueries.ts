import type { SQLiteDatabase, SQLiteRunResult, SQLiteStatement } from 'expo-sqlite'

type SyncConnection = {
  prepareSync?: (source: string) => SQLiteStatement
}

export type SyncQueries = {
  /** Same async interface as the connection; each query runs synchronously underneath. */
  db: SQLiteDatabase
  /** Finalize cached statements. Call before the transaction closes. */
  close: () => void
}

/**
 * Tables whose rows change when a row of the key table is deleted, through
 * ON DELETE CASCADE or SET NULL. `syncQueries.test.ts` checks this against the schema.
 */
export const FOREIGN_KEY_DEPENDENTS: Readonly<Record<string, readonly string[]>> = {
  accounts: ['transactions', 'recurring_series'],
  budgets: ['budget_labels'],
  categories: [
    'transactions',
    'budgets',
    'merchant_category_mappings',
    'sms_enrichments',
    'merchant_preference_revisions',
    'recurring_series',
  ],
  labels: ['transaction_labels', 'budget_labels', 'merchant_preference_revision_labels'],
  merchant_preference_revisions: ['merchant_preference_revision_labels'],
  recurring_series: ['recurring_marks', 'recurring_links'],
  saved_filters: ['activity_cards', 'tax_mappings'],
  transactions: ['transaction_labels', 'sms_messages', 'sms_reversal_links'],
}

/** The token after FROM or JOIN, and whether a comma follows it or its alias. */
const READ_TABLE =
  /\b(?:FROM|JOIN)\s+([^\s,()]+)(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?\s*(,)?/gi
const PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const WRITE_WORD = /\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i
const WRITE_TABLE =
  /^\s*(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+([A-Za-z_][A-Za-z0-9_]*)/i

/**
 * Tables a read depends on. Null, so the read is never cached, when the statement
 * may write (`WITH … INSERT … RETURNING`) or names a table in a form this does not
 * parse: a comma join, a quoted name, or a schema-qualified one.
 */
export function readTables(source: string): string[] | null {
  if (!/^\s*(SELECT|WITH)\b/i.test(source) || WRITE_WORD.test(source)) return null
  const tables = new Set<string>()
  for (const match of source.matchAll(READ_TABLE)) {
    if (!PLAIN_NAME.test(match[1]!) || match[3]) return null
    tables.add(match[1]!.toLowerCase())
  }
  return tables.size ? [...tables] : null
}

/** Tables a write can change, including foreign-key effects. Null when unknown. */
export function writtenTables(source: string): string[] | null {
  const match = WRITE_TABLE.exec(source)
  if (!match) return null
  const changed = new Set<string>()
  const visit = (table: string) => {
    if (changed.has(table)) return
    changed.add(table)
    for (const dependent of FOREIGN_KEY_DEPENDENTS[table] ?? []) visit(dependent)
  }
  visit(match[1].toLowerCase())
  return [...changed]
}

type CachedRead = { tables: readonly string[]; value: unknown }

function copyRows(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map((row) => (row && typeof row === 'object' ? { ...row } : row))
  return value && typeof value === 'object' ? { ...value } : value
}

/**
 * Async-shaped view of one connection that runs queries with the sync API and
 * reuses prepared statements. An async call on Android hops threads twice; a
 * replay makes thousands of them in one transaction. Callers must still yield
 * now and then, since the JS thread does not run anything else between queries.
 *
 * With `cacheReads`, repeated reads are answered from memory until a write
 * touches one of their tables. Only use it while this view is the only writer,
 * as inside an exclusive transaction.
 *
 * Falls back to the connection itself when it has no sync API.
 */
export function syncQueries(
  connection: SQLiteDatabase,
  options: { cacheReads?: boolean } = {},
): SyncQueries {
  if (typeof (connection as SyncConnection).prepareSync !== 'function') {
    return { db: connection, close: () => {} }
  }
  const statements = new Map<string, SQLiteStatement>()
  const statement = (source: string): SQLiteStatement => {
    let prepared = statements.get(source)
    if (!prepared) {
      prepared = connection.prepareSync(source)
      statements.set(source, prepared)
    }
    return prepared
  }

  const reads = new Map<string, CachedRead>()
  /** Cached read keys by table, so a write only visits reads of what it changed. */
  const byTable = new Map<string, Set<string>>()
  const forget = (key: string) => {
    const entry = reads.get(key)
    if (!entry) return
    reads.delete(key)
    for (const table of entry.tables) byTable.get(table)?.delete(key)
  }
  const clearReads = () => {
    reads.clear()
    byTable.clear()
  }
  const invalidate = (source: string) => {
    if (reads.size === 0) return
    const tables = writtenTables(source)
    if (!tables) {
      clearReads()
      return
    }
    for (const table of tables) {
      const keys = byTable.get(table)
      if (keys) for (const key of [...keys]) forget(key)
    }
  }
  const read = <T>(kind: 'all' | 'first', source: string, params: unknown[], run: () => T): T => {
    const tables = options.cacheReads ? readTables(source) : null
    if (!tables) {
      invalidate(source)
      return run()
    }
    const key = `${kind}\0${source}\0${JSON.stringify(params)}`
    const hit = reads.get(key)
    if (hit) return copyRows(hit.value) as T
    const value = run()
    reads.set(key, { tables, value: copyRows(value) })
    for (const table of tables) {
      let keys = byTable.get(table)
      if (!keys) byTable.set(table, (keys = new Set()))
      keys.add(key)
    }
    return value
  }

  const view = Object.create(connection) as SQLiteDatabase
  Object.assign(view, {
    getAllAsync: async (source: string, ...params: unknown[]) =>
      read('all', source, params, () =>
        statement(source)
          .executeSync(...(params as never[]))
          .getAllSync(),
      ),
    getFirstAsync: async (source: string, ...params: unknown[]) =>
      read('first', source, params, () =>
        statement(source)
          .executeSync(...(params as never[]))
          .getFirstSync(),
      ),
    runAsync: async (source: string, ...params: unknown[]): Promise<SQLiteRunResult> => {
      invalidate(source)
      const result = statement(source).executeSync(...(params as never[]))
      return { lastInsertRowId: result.lastInsertRowId, changes: result.changes }
    },
    execAsync: async (source: string) => {
      clearReads()
      connection.execSync(source)
    },
  })
  return {
    db: view,
    close: () => {
      clearReads()
      for (const prepared of statements.values()) {
        try {
          prepared.finalizeSync()
        } catch {
          // The transaction is closing anyway.
        }
      }
      statements.clear()
    },
  }
}
