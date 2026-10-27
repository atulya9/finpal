/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  BASELINE_SCHEMA_VERSION,
  SCHEMA_VERSION,
  SEED_CASH_ACCOUNT,
  SEED_CATEGORIES,
} from './schema'

const state = vi.hoisted(() => ({ open: vi.fn() }))
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: state.open }))

let directory: string
let databases: DatabaseSync[]
beforeEach(() => {
  vi.resetModules()
  directory = mkdtempSync(join(import.meta.dirname, '.restore-test-'))
  databases = []
  state.open.mockReset().mockImplementation(async () => openLedger())
})
afterEach(() => {
  vi.useRealTimers()
  for (const sqlite of databases) if (sqlite.isOpen) sqlite.close()
  rmSync(directory, { recursive: true, force: true })
})

const LOST_SHARED_OBJECT =
  "Call to function 'NativeDatabase.prepareAsync' has been rejected.\n→ Caused by: Cannot convert provided JavaScriptObject to the SharedObject, because it doesn't contain valid id"

function openLedger() {
  const sqlite = new DatabaseSync(join(directory, 'ledger.db'))
  databases.push(sqlite)
  const db = {
    execAsync: async (sql: string) => {
      sqlite.exec(sql)
    },
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) => {
      sqlite.prepare(sql).run(...params)
    },
    withTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN')
      try {
        await task(db as unknown as SQLiteDatabase)
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
    closeAsync: vi.fn(async () => sqlite.close()),
  }
  return db
}

it('retries a query when Android loses the shared-object id', async () => {
  let versionReads = 0
  state.open.mockImplementation(async () => {
    const db = openLedger()
    const read = db.getFirstAsync
    db.getFirstAsync = async (sql, ...params) => {
      if (String(sql).includes('user_version')) {
        versionReads += 1
        if (versionReads === 1) throw new Error(LOST_SHARED_OBJECT)
      }
      return read(sql, ...params)
    }
    return db
  })
  const { getDb } = await import('./client')
  const db = await getDb()
  expect(versionReads).toBeGreaterThan(1)
  expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION })
})

it('does not retry a query that failed for another reason', async () => {
  let attempts = 0
  state.open.mockImplementation(async () => {
    const db = openLedger()
    db.getFirstAsync = async () => {
      attempts += 1
      throw new Error('no such table')
    }
    return db
  })
  const { getDb } = await import('./client')
  await expect(getDb()).rejects.toThrow('no such table')
  expect(attempts).toBe(1)
})

it('retries a query inside an exclusive transaction', async () => {
  let attempts = 0
  state.open.mockImplementation(async () => {
    const db = openLedger()
    return {
      ...db,
      withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
        const txn = {
          ...db,
          runAsync: async () => {
            attempts += 1
            if (attempts === 1) throw new Error(LOST_SHARED_OBJECT)
          },
        }
        await task(txn as unknown as SQLiteDatabase)
      },
    }
  })
  const { getDb } = await import('./client')
  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('UPDATE transactions SET note = ? WHERE id = ?', 'x', 'y')
  })
  expect(attempts).toBe(2)
})

it('reopens after closeDbForRestore on a new connection at the current schema', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  const first = await getDb()
  expect(await getDb()).toBe(first)
  expect(state.open).toHaveBeenCalledTimes(1)
  expect(await first.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION })

  await closeDbForRestore()
  expect(first.closeAsync).toHaveBeenCalledTimes(1)
  expect(databases[0].isOpen).toBe(false)

  const reopened = await getDb()
  expect(reopened).not.toBe(first)
  expect(state.open).toHaveBeenCalledTimes(2)
  expect(await reopened.getFirstAsync('PRAGMA user_version')).toEqual({
    user_version: SCHEMA_VERSION,
  })
  expect(await getDb()).toBe(reopened)
})

it('rejects a pre-release database', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  const db = await getDb()
  await db.execAsync('PRAGMA user_version = 19')
  await closeDbForRestore()
  await expect(getDb()).rejects.toMatchObject({ name: 'SchemaError', code: 'pre-release' })
})

it('seeds categories and cash on a fresh database', async () => {
  const { getDb } = await import('./client')
  const db = await getDb()
  expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION })
  const categories = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM categories ORDER BY sort_order',
  )
  expect(categories.map((row) => row.id)).toEqual(SEED_CATEGORIES.map((row) => row.id))
  const cash = await db.getFirstAsync<{ id: string; name: string; type: string }>(
    'SELECT id, name, type FROM accounts',
  )
  expect(cash).toEqual({
    id: SEED_CASH_ACCOUNT.id,
    name: SEED_CASH_ACCOUNT.name,
    type: SEED_CASH_ACCOUNT.type,
  })
})

it('keeps the migration list aligned with the schema version', async () => {
  const { MIGRATIONS } = await import('./client')
  expect(BASELINE_SCHEMA_VERSION + MIGRATIONS.length).toBe(SCHEMA_VERSION)
})

it('rejects an sms link that has no source event', async () => {
  const { getDb } = await import('./client')
  const db = await getDb()
  await db.runAsync(
    `INSERT INTO transactions (
       id, amount_paise, direction, kind, origin, received_at, created_at, updated_at, confirmed_at
     ) VALUES ('tx', 100, 'debit', 'spend', 'manual', '2026-10-06', '2026-10-06', '2026-10-06', '2026-10-06')`,
  )
  await expect(
    db.runAsync("INSERT INTO sms_messages (message_id, transaction_id) VALUES ('missing', 'tx')"),
  ).rejects.toThrow(/foreign key/i)
})

it('does not open a ledger just to close it, and can be called twice', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  await closeDbForRestore()
  expect(state.open).not.toHaveBeenCalled()
  const db = await getDb()
  await closeDbForRestore()
  await closeDbForRestore()
  expect(db.closeAsync).toHaveBeenCalledTimes(1)
  expect(state.open).toHaveBeenCalledTimes(1)
})

it('waits for a cached open and its migrations before closing', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  const opening = getDb()
  const closing = closeDbForRestore()
  const db = await opening
  await closing
  expect(db.closeAsync).toHaveBeenCalledTimes(1)
  expect(databases[0].isOpen).toBe(false)
  expect(await getDb()).not.toBe(db)
  expect(state.open).toHaveBeenCalledTimes(2)
})

it('rejects ledger access during restore, including after closing the cached ledger', async () => {
  const { getDb, beginRestore, closeDbForRestore } = await import('./client')
  const db = await getDb()
  beginRestore()
  await expect(getDb()).rejects.toThrow('Restoring backup')
  expect(() => beginRestore()).toThrow('Restoring backup')
  await closeDbForRestore()
  expect(db.closeAsync).toHaveBeenCalledTimes(1)
  await expect(getDb()).rejects.toThrow('Restoring backup')
  expect(state.open).toHaveBeenCalledTimes(1)
})

it('allows access to the cached ledger again when a failed restore is cancelled', async () => {
  const { getDb, beginRestore } = await import('./client')
  const db = await getDb()
  const cancelRestore = beginRestore()
  await expect(getDb()).rejects.toThrow('Restoring backup')
  cancelRestore()
  expect(await getDb()).toBe(db)
  expect(state.open).toHaveBeenCalledTimes(1)
})

it('does not open a new ledger while restoring', async () => {
  const { getDb, beginRestore } = await import('./client')
  beginRestore()
  await expect(getDb()).rejects.toThrow('Restoring backup')
  expect(state.open).not.toHaveBeenCalled()
})

it('returns tracked work results and resolves immediately when idle', async () => {
  const { trackDbWork, waitForDbIdle } = await import('./client')
  await expect(waitForDbIdle()).resolves.toBeUndefined()
  await expect(trackDbWork(async () => 42)).resolves.toBe(42)
  await expect(waitForDbIdle()).resolves.toBeUndefined()
})

it('waits until all tracked work has finished', async () => {
  vi.useFakeTimers()
  const { trackDbWork, waitForDbIdle } = await import('./client')
  let finishFirst!: () => void
  let finishSecond!: () => void
  const first = trackDbWork(
    () =>
      new Promise<void>((resolve) => {
        finishFirst = resolve
      }),
  )
  const second = trackDbWork(
    () =>
      new Promise<void>((resolve) => {
        finishSecond = resolve
      }),
  )
  const idle = vi.fn()
  const waiting = waitForDbIdle().then(idle)
  await vi.advanceTimersByTimeAsync(50)
  expect(idle).not.toHaveBeenCalled()
  finishFirst()
  await first
  await vi.advanceTimersByTimeAsync(50)
  expect(idle).not.toHaveBeenCalled()
  finishSecond()
  await second
  await vi.advanceTimersByTimeAsync(50)
  await waiting
  expect(idle).toHaveBeenCalledOnce()
})

it.each([undefined, 100])(
  'times out while work is still in flight (timeout %s)',
  async (timeoutMs) => {
    vi.useFakeTimers()
    const { trackDbWork, waitForDbIdle } = await import('./client')
    let finish!: () => void
    const work = trackDbWork(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const timedOut = expect(waitForDbIdle(timeoutMs)).rejects.toThrow('Finpal is busy; try again')
    await vi.advanceTimersByTimeAsync(timeoutMs ?? 5000)
    await timedOut
    finish()
    await work
    await expect(waitForDbIdle()).resolves.toBeUndefined()
  },
)

it.each(['reject', 'throw'])(
  'clears tracked work when its callback fails (%s)',
  async (failure) => {
    const { trackDbWork, waitForDbIdle } = await import('./client')
    const error = new Error('write failed')
    await expect(
      trackDbWork(() => {
        if (failure === 'throw') throw error
        return Promise.reject(error)
      }),
    ).rejects.toBe(error)
    await expect(waitForDbIdle()).resolves.toBeUndefined()
  },
)
