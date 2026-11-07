/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { describe, expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL } from './schema'
import { FOREIGN_KEY_DEPENDENTS, readTables, syncQueries, writtenTables } from './syncQueries'

function fakeConnection() {
  const prepared: string[] = []
  const finalized: string[] = []
  const connection = {
    getAllAsync: vi.fn(),
    execSync: vi.fn(),
    prepareSync: (source: string) => {
      prepared.push(source)
      return {
        executeSync: (...params: unknown[]) => ({
          getAllSync: () => [{ source, params }],
          getFirstSync: () => (params[0] === 'none' ? null : { source, params }),
          lastInsertRowId: 7,
          changes: 1,
        }),
        finalizeSync: () => {
          finalized.push(source)
        },
      }
    },
  }
  return {
    connection: connection as unknown as SQLiteDatabase,
    prepared,
    finalized,
    raw: connection,
  }
}

describe('syncQueries', () => {
  it('answers the async interface from one cached statement per query', async () => {
    const { connection, prepared, finalized, raw } = fakeConnection()
    const sync = syncQueries(connection)
    expect(await sync.db.getAllAsync('SELECT a', 1)).toEqual([{ source: 'SELECT a', params: [1] }])
    expect(await sync.db.getFirstAsync('SELECT a', 2)).toEqual({ source: 'SELECT a', params: [2] })
    expect(await sync.db.getFirstAsync('SELECT a', 'none')).toBeNull()
    expect(await sync.db.runAsync('INSERT b', 3)).toEqual({ lastInsertRowId: 7, changes: 1 })
    await sync.db.execAsync('PRAGMA x')
    expect(prepared).toEqual(['SELECT a', 'INSERT b'])
    expect(raw.getAllAsync).not.toHaveBeenCalled()
    expect(raw.execSync).toHaveBeenCalledWith('PRAGMA x')
    sync.close()
    expect(finalized).toEqual(['SELECT a', 'INSERT b'])
  })

  it('reports a failed query as a rejection, like the async API', async () => {
    const { connection } = fakeConnection()
    const failing = Object.assign(connection, {
      prepareSync: () => {
        throw new Error('UNIQUE constraint failed')
      },
    })
    await expect(syncQueries(failing).db.runAsync('INSERT b')).rejects.toThrow(/unique/i)
  })

  it('returns the connection itself when it has no sync API', () => {
    const connection = { getAllAsync: vi.fn() } as unknown as SQLiteDatabase
    expect(syncQueries(connection).db).toBe(connection)
  })
})

/** A real SQLite connection behind the sync API, counting statements that reach it. */
function sqliteConnection() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(
    'CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT); CREATE TABLE transactions (id TEXT PRIMARY KEY, account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL)',
  )
  sqlite.exec('PRAGMA foreign_keys = ON')
  let executed = 0
  const connection = {
    execSync: (source: string) => sqlite.exec(source),
    prepareSync: (source: string) => {
      const statement = sqlite.prepare(source)
      return {
        executeSync: (...params: never[]) => {
          executed += 1
          if (statement.columns().length === 0) {
            const result = statement.run(...params)
            return {
              getAllSync: () => [],
              getFirstSync: () => null,
              changes: Number(result.changes),
              lastInsertRowId: Number(result.lastInsertRowid),
            }
          }
          return {
            getAllSync: () => statement.all(...params),
            getFirstSync: () => statement.get(...params) ?? null,
            changes: 0,
            lastInsertRowId: 0,
          }
        },
        finalizeSync: () => {},
      }
    },
  }
  return { connection: connection as unknown as SQLiteDatabase, executed: () => executed }
}

describe('syncQueries read cache', () => {
  it('answers repeated reads from memory until a write touches their table', async () => {
    const { connection, executed } = sqliteConnection()
    const { db } = syncQueries(connection, { cacheReads: true })
    await db.runAsync("INSERT INTO accounts (id, name) VALUES ('a', 'Cash')")
    expect(await db.getAllAsync('SELECT id, name FROM accounts')).toEqual([
      { id: 'a', name: 'Cash' },
    ])
    const before = executed()
    expect(await db.getAllAsync('SELECT id, name FROM accounts')).toEqual([
      { id: 'a', name: 'Cash' },
    ])
    expect(executed()).toBe(before)

    await db.runAsync("INSERT INTO transactions (id, account_id) VALUES ('t', 'a')")
    await db.getAllAsync('SELECT id, name FROM accounts')
    expect(executed()).toBe(before + 1) // the insert; accounts stayed cached

    await db.runAsync("UPDATE accounts SET name = 'Wallet' WHERE id = 'a'")
    expect(await db.getAllAsync('SELECT id, name FROM accounts')).toEqual([
      { id: 'a', name: 'Wallet' },
    ])
  })

  it('drops reads of tables a delete changes through foreign keys', async () => {
    const { connection } = sqliteConnection()
    const { db } = syncQueries(connection, { cacheReads: true })
    await db.runAsync("INSERT INTO accounts (id, name) VALUES ('a', 'Cash')")
    await db.runAsync("INSERT INTO transactions (id, account_id) VALUES ('t', 'a')")
    expect(await db.getFirstAsync('SELECT account_id FROM transactions')).toEqual({
      account_id: 'a',
    })
    await db.runAsync("DELETE FROM accounts WHERE id = 'a'")
    expect(await db.getFirstAsync('SELECT account_id FROM transactions')).toEqual({
      account_id: null,
    })
  })

  it('keys cached reads by their parameters and hands out copies', async () => {
    const { connection } = sqliteConnection()
    const { db } = syncQueries(connection, { cacheReads: true })
    await db.runAsync("INSERT INTO accounts (id, name) VALUES ('a', 'Cash'), ('b', 'Bank')")
    expect(await db.getFirstAsync('SELECT name FROM accounts WHERE id = ?', 'a')).toEqual({
      name: 'Cash',
    })
    expect(await db.getFirstAsync('SELECT name FROM accounts WHERE id = ?', 'b')).toEqual({
      name: 'Bank',
    })
    const rows = await db.getAllAsync<{ name: string }>('SELECT name FROM accounts ORDER BY id')
    rows[0]!.name = 'changed'
    rows.pop()
    expect(await db.getAllAsync('SELECT name FROM accounts ORDER BY id')).toEqual([
      { name: 'Cash' },
      { name: 'Bank' },
    ])
  })

  it('does not cache without the option', async () => {
    const { connection, executed } = sqliteConnection()
    const { db } = syncQueries(connection)
    await db.getAllAsync('SELECT id FROM accounts')
    await db.getAllAsync('SELECT id FROM accounts')
    expect(executed()).toBe(2)
  })
})

describe('table detection', () => {
  it('finds every table a read joins or nests', () => {
    expect(
      readTables(`SELECT t.id FROM transactions t
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE EXISTS (SELECT 1 FROM sms_messages m WHERE m.transaction_id = t.id)`)?.sort(),
    ).toEqual(['accounts', 'sms_messages', 'transactions'])
    expect(readTables("UPDATE accounts SET name = 'x'")).toBeNull()
  })

  it('refuses to cache reads it cannot fully parse, or that may write', () => {
    expect(
      readTables('WITH gone AS (DELETE FROM labels RETURNING id) SELECT id FROM gone'),
    ).toBeNull()
    expect(
      readTables('SELECT a.id FROM accounts a, transactions t WHERE t.account_id = a.id'),
    ).toBeNull()
    expect(readTables('SELECT id FROM "accounts"')).toBeNull()
    expect(readTables('SELECT id FROM main.accounts')).toBeNull()
    expect(
      readTables(
        'SELECT id, updated_at FROM accounts WHERE id IN (SELECT account_id FROM transactions)',
      )?.sort(),
    ).toEqual(['accounts', 'transactions'])
  })

  it('follows foreign keys from a written table', () => {
    expect(writtenTables("DELETE FROM transactions WHERE origin = 'sms'")?.sort()).toEqual([
      'sms_messages',
      'sms_reversal_links',
      'transaction_labels',
      'transactions',
    ])
    expect(writtenTables('INSERT OR IGNORE INTO labels (id) VALUES (?)')).toContain(
      'merchant_preference_revision_labels',
    )
    expect(writtenTables('PRAGMA foreign_keys = ON')).toBeNull()
  })

  it('lists every ON DELETE effect in the current schema', () => {
    const sqlite = new DatabaseSync(':memory:')
    sqlite.exec(CURRENT_SCHEMA_SQL)
    const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string
    }[]
    const actual: Record<string, string[]> = {}
    for (const { name } of tables) {
      const keys = sqlite.prepare(`PRAGMA foreign_key_list(${name})`).all() as {
        table: string
        on_delete: string
      }[]
      for (const key of keys) {
        if (key.on_delete === 'NO ACTION' || key.on_delete === 'RESTRICT') continue
        ;(actual[key.table] ??= []).push(name)
      }
    }
    const sorted = (map: Readonly<Record<string, readonly string[]>>) =>
      Object.fromEntries(
        Object.entries(map)
          .map(([key, list]) => [key, [...new Set(list)].sort()])
          .sort(),
      )
    expect(sorted(FOREIGN_KEY_DEPENDENTS)).toEqual(sorted(actual))
  })
})
