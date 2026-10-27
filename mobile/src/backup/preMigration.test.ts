/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SQLiteDatabase } from 'expo-sqlite'
import { backup as backupDatabase, DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MIGRATION_BACKUP_FAILED_MESSAGE,
  MIGRATION_FAILED_MESSAGE,
  MIGRATION_RESTORE_FAILED_MESSAGE,
  migrate,
  type Migration,
} from '../db/client'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { openBackup } from './format'
import {
  createPreMigrationHooks,
  preMigrationFileName,
  type PreMigrationDeps,
  type PreMigrationFiles,
} from './preMigration'

const state = vi.hoisted(() => ({ open: vi.fn() }))
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: state.open }))

type Handle = { sqlite: DatabaseSync; path: string }

function createHarness(directory: string) {
  const databases: DatabaseSync[] = []
  const handles = new WeakMap<object, Handle>()
  let seq = 0

  function wrap(path: string): SQLiteDatabase {
    const sqlite = new DatabaseSync(path)
    sqlite.exec('PRAGMA foreign_keys = ON')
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
      withTransactionAsync: async (task: () => Promise<void>) => {
        sqlite.exec('BEGIN')
        try {
          await task()
          sqlite.exec('COMMIT')
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      },
      closeAsync: async () => {
        sqlite.close()
      },
    }
    handles.set(db, { sqlite, path })
    return db as unknown as SQLiteDatabase
  }

  function handle(db: SQLiteDatabase): Handle {
    const found = handles.get(db as object)
    if (!found) throw new Error('unknown database')
    return found
  }

  return {
    databases,
    open: (name = 'ledger.db') => wrap(join(directory, name)),
    sqliteOf: (db: SQLiteDatabase) => handle(db).sqlite,
    async serialize(db: SQLiteDatabase) {
      const path = join(directory, `snap-${++seq}.db`)
      await backupDatabase(handle(db).sqlite, path)
      return new Uint8Array(readFileSync(path))
    },
    async deserialize(bytes: Uint8Array) {
      const path = join(directory, `image-${++seq}.db`)
      writeFileSync(path, bytes)
      return wrap(path)
    },
    async copyDatabase(source: SQLiteDatabase, dest: SQLiteDatabase) {
      await backupDatabase(handle(source).sqlite, handle(dest).path)
    },
  }
}

function memoryFiles() {
  const saved = new Map<string, Uint8Array>()
  let written: Uint8Array | undefined
  let readBuf: Uint8Array | undefined
  const reads: string[] = []
  const store: PreMigrationFiles = {
    list: () => [...saved.keys()],
    write(name, bytes) {
      written = bytes
      saved.set(name, bytes.slice())
    },
    read(name) {
      const found = saved.get(name)
      if (!found) throw new Error(`missing backup ${name}`)
      reads.push(name)
      readBuf = found.slice()
      return readBuf
    },
    remove(name) {
      if (!saved.delete(name)) throw new Error(`missing backup ${name}`)
    },
  }
  return {
    saved,
    store,
    reads,
    written: () => written,
    readBuf: () => readBuf,
  }
}

async function userVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  return row?.user_version ?? -1
}

async function labelNames(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>('SELECT name FROM labels ORDER BY name')
  return rows.map((row) => row.name)
}

async function insertLabel(db: SQLiteDatabase, name: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO labels (id, name, sort_order, created_at, updated_at) VALUES (?, ?, 0, ?, ?)',
    `label:${name}`,
    name,
    '2026-10-20',
    '2026-10-20',
  )
}

let directory: string
let harness: ReturnType<typeof createHarness>

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'finpal-pre-mig-'))
  harness = createHarness(directory)
})
afterEach(() => {
  for (const sqlite of harness.databases) if (sqlite.isOpen) sqlite.close()
  rmSync(directory, { recursive: true, force: true })
})

function useHooks(
  files: PreMigrationFiles,
  now: () => Date,
  overrides: Partial<PreMigrationDeps> = {},
) {
  let serial: Uint8Array | undefined
  let image: Uint8Array | undefined
  const deps: PreMigrationDeps = {
    serialize: async (db) => {
      serial = await harness.serialize(db)
      return serial
    },
    loadSettings: async () => ({ startupView: 'activity' }),
    now,
    files,
    deserialize: async (bytes) => {
      image = bytes
      return harness.deserialize(bytes)
    },
    copyDatabase: (source, dest) => harness.copyDatabase(source, dest),
    ...overrides,
  }
  return { hooks: createPreMigrationHooks(deps), serial: () => serial, image: () => image }
}

it('runs each pending step inside its own transaction and lands on baseline + steps', async () => {
  const db = harness.open()
  const sqlite = harness.sqliteOf(db)
  await migrate(db, {}, [])
  const files = memoryFiles()
  const createdAt = new Date('2026-10-20T10:15:00.123Z')
  const { hooks, serial } = useHooks(files.store, () => createdAt)
  const order: number[] = []
  const steps: Migration[] = [
    async () => {
      order.push(sqlite.isTransaction ? 1 : -1)
    },
    async () => {
      order.push(sqlite.isTransaction ? 2 : -2)
    },
  ]
  await migrate(db, hooks, steps)
  expect(order).toEqual([1, 2])
  expect(sqlite.isTransaction).toBe(false)
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION + steps.length)
  const name = preMigrationFileName(BASELINE_SCHEMA_VERSION, createdAt)
  expect([...files.saved.keys()]).toEqual([name])
  const opened = await openBackup({
    file: files.saved.get(name)!,
    maxSchemaVersion: SCHEMA_VERSION,
    minSchemaVersion: BASELINE_SCHEMA_VERSION,
  })
  expect(opened.header).toMatchObject({
    encryption: 'none',
    schemaVersion: BASELINE_SCHEMA_VERSION,
    createdAt: createdAt.toISOString(),
  })
  expect(opened.contents.settings).toEqual({ startupView: 'activity' })
  expect(serial()?.every((byte) => byte === 0)).toBe(true)
  expect(files.written()?.every((byte) => byte === 0)).toBe(true)
  expect(files.saved.get(name)?.some((byte) => byte !== 0)).toBe(true)
})

it('restores the backup from this run when a later step throws', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  await insertLabel(db, 'first')
  const files = memoryFiles()
  let nowMs = Date.parse('2026-10-20T12:00:00.000Z')
  const { hooks, serial, image } = useHooks(files.store, () => new Date(nowMs))
  await migrate(db, hooks, [async () => {}])
  await insertLabel(db, 'second')
  nowMs = Date.parse('2026-10-20T10:15:00.000Z')
  await db.execAsync('PRAGMA user_version = 20')
  const ran: number[] = []
  const boom = new Error('step 2 failed')
  const steps: Migration[] = [
    async (database) => {
      ran.push(1)
      await insertLabel(database, 'step-1')
    },
    async (database) => {
      ran.push(2)
      await insertLabel(database, 'step-2')
      throw boom
    },
    async () => {
      ran.push(3)
    },
  ]
  await expect(migrate(db, hooks, steps)).rejects.toMatchObject({
    name: 'SchemaError',
    code: 'migration-failed',
    message: MIGRATION_FAILED_MESSAGE,
    cause: boom,
  })
  expect(ran).toEqual([1, 2])
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION)
  expect(await labelNames(db)).toEqual(['first', 'second'])
  expect(files.reads).toEqual([preMigrationFileName(BASELINE_SCHEMA_VERSION, new Date(nowMs))])
  expect(serial()?.every((byte) => byte === 0)).toBe(true)
  expect(files.written()?.every((byte) => byte === 0)).toBe(true)
  expect(files.readBuf()?.every((byte) => byte === 0)).toBe(true)
  expect(image()?.every((byte) => byte === 0)).toBe(true)
  expect(files.saved.get(files.reads[0])?.some((byte) => byte !== 0)).toBe(true)
})

it('keeps the failed upgrade in place when the backup cannot be copied back', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  await insertLabel(db, 'keep')
  const files = memoryFiles()
  const copyError = new Error('copy failed')
  const { hooks } = useHooks(files.store, () => new Date('2026-10-20T10:15:00.123Z'), {
    copyDatabase: async () => {
      throw copyError
    },
  })
  const steps: Migration[] = [
    async (database) => {
      await insertLabel(database, 'step-1')
    },
    async () => {
      throw new Error('step 2 failed')
    },
    async () => {
      throw new Error('step 3 ran')
    },
  ]
  await expect(migrate(db, hooks, steps)).rejects.toMatchObject({
    name: 'SchemaError',
    code: 'migration-failed',
    message: MIGRATION_RESTORE_FAILED_MESSAGE,
    cause: copyError,
  })
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION + 1)
  expect(await labelNames(db)).toEqual(['keep', 'step-1'])
})

it('does not run a step when the pre-migration backup cannot be written', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  await insertLabel(db, 'keep')
  const files = memoryFiles()
  let steps = 0
  const diskFull = new Error('disk full')
  const { hooks, serial } = useHooks(files.store, () => new Date('2026-10-20T10:15:00.123Z'), {
    files: {
      ...files.store,
      write() {
        throw diskFull
      },
    },
  })
  await expect(
    migrate(db, hooks, [
      async () => {
        steps += 1
      },
    ]),
  ).rejects.toMatchObject({
    name: 'SchemaError',
    code: 'migration-failed',
    message: MIGRATION_BACKUP_FAILED_MESSAGE,
    cause: diskFull,
  })
  expect(steps).toBe(0)
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION)
  expect(await labelNames(db)).toEqual(['keep'])
  expect([...files.saved.keys()]).toEqual([])
  expect(serial()?.every((byte) => byte === 0)).toBe(true)
})

it('keeps only the newest three pre-migration backups', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  const files = memoryFiles()
  files.saved.set('notes.txt', new Uint8Array([1]))
  files.saved.set('finpal-v20-not-a-stamp.finpal', new Uint8Array([2]))
  let nowMs = Date.parse('2026-10-20T10:15:00.123Z')
  const { hooks } = useHooks(files.store, () => new Date(nowMs))
  const expected: string[] = []
  for (let run = 0; run < 4; run += 1) {
    if (run > 0) await db.execAsync('PRAGMA user_version = 20')
    const createdAt = new Date(nowMs)
    expected.push(preMigrationFileName(BASELINE_SCHEMA_VERSION, createdAt))
    await migrate(db, hooks, [async () => {}])
    nowMs += 1000
  }
  expect([...files.saved.keys()].filter((name) => expected.includes(name)).sort()).toEqual(
    expected.slice(1).sort(),
  )
  expect(files.saved.has(expected[0])).toBe(false)
  expect(files.saved.has('notes.txt')).toBe(true)
  expect(files.saved.has('finpal-v20-not-a-stamp.finpal')).toBe(true)
})

it('does not back up a fresh database or one that is already current', async () => {
  const files = memoryFiles()
  const { hooks } = useHooks(files.store, () => new Date('2026-10-20T10:15:00.123Z'))
  const fresh = harness.open('fresh.db')
  let steps = 0
  await migrate(fresh, hooks, [
    async () => {
      steps += 1
    },
  ])
  expect(steps).toBe(1)
  expect(await userVersion(fresh)).toBe(BASELINE_SCHEMA_VERSION + 1)
  expect([...files.saved.keys()]).toEqual([])

  const current = harness.open('current.db')
  await migrate(current)
  await migrate(current, hooks)
  expect(await userVersion(current)).toBe(SCHEMA_VERSION)
  expect([...files.saved.keys()]).toEqual([])
})

it('builds a fresh database at the baseline, then runs every migration step', async () => {
  const fresh = harness.open('fresh-steps.db')
  const beforeMigrate = vi.fn(async () => {})
  const onMigrationFailed = vi.fn(async () => {})
  let foreignKeysDuringStep: number | undefined
  await migrate(fresh, { beforeMigrate, onMigrationFailed }, [
    async (db) => {
      const row = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys')
      foreignKeysDuringStep = row?.foreign_keys
      await db.execAsync('CREATE TABLE step_marker (id INTEGER PRIMARY KEY)')
    },
    async (db) => {
      await db.execAsync('ALTER TABLE step_marker ADD COLUMN note TEXT')
    },
  ])
  expect(beforeMigrate).not.toHaveBeenCalled()
  expect(onMigrationFailed).not.toHaveBeenCalled()
  expect(foreignKeysDuringStep).toBe(0)
  expect(await userVersion(fresh)).toBe(BASELINE_SCHEMA_VERSION + 2)
  expect(await fresh.getFirstAsync('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
  const columns = await fresh.getAllAsync<{ name: string }>('PRAGMA table_info(step_marker)')
  expect(columns.map((column) => column.name)).toEqual(['id', 'note'])
})

it('does not restore a fresh database when a migration step fails', async () => {
  const fresh = harness.open('fresh-fail.db')
  const beforeMigrate = vi.fn(async () => {})
  const onMigrationFailed = vi.fn(async () => {})
  const boom = new Error('fresh step failed')
  await expect(
    migrate(fresh, { beforeMigrate, onMigrationFailed }, [
      async (db) => {
        await db.execAsync('CREATE TABLE step_marker (id INTEGER)')
      },
      async () => {
        throw boom
      },
    ]),
  ).rejects.toMatchObject({
    name: 'SchemaError',
    code: 'migration-failed',
    cause: boom,
  })
  expect(beforeMigrate).not.toHaveBeenCalled()
  expect(onMigrationFailed).not.toHaveBeenCalled()
  expect(await userVersion(fresh)).toBe(BASELINE_SCHEMA_VERSION + 1)
  expect(
    await fresh.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'step_marker'",
    ),
  ).toEqual({ name: 'step_marker' })
})

describe('getDb', () => {
  let databases: DatabaseSync[]
  let dbDirectory: string
  beforeEach(() => {
    vi.resetModules()
    dbDirectory = mkdtempSync(join(tmpdir(), 'finpal-pre-mig-getdb-'))
    databases = []
    state.open.mockReset().mockImplementation(async () => {
      const sqlite = new DatabaseSync(join(dbDirectory, 'ledger.db'))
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
        withTransactionAsync: async (task: () => Promise<void>) => {
          sqlite.exec('BEGIN')
          try {
            await task()
            sqlite.exec('COMMIT')
          } catch (error) {
            sqlite.exec('ROLLBACK')
            throw error
          }
        },
        closeAsync: vi.fn(async () => {
          sqlite.close()
        }),
      }
      return db
    })
  })
  afterEach(() => {
    for (const sqlite of databases) if (sqlite.isOpen) sqlite.close()
    rmSync(dbDirectory, { recursive: true, force: true })
  })

  it('uses the hooks installed with setMigrationHooks', async () => {
    const { getDb, setMigrationHooks, closeDbForRestore, MIGRATIONS } = await import('../db/client')
    const beforeMigrate = vi.fn(async () => {})
    const onMigrationFailed = vi.fn(async () => {})
    setMigrationHooks({ beforeMigrate, onMigrationFailed })
    await getDb()
    expect(beforeMigrate).not.toHaveBeenCalled()
    await closeDbForRestore()
    const fromVersion = BASELINE_SCHEMA_VERSION + MIGRATIONS.length
    ;(MIGRATIONS as Migration[]).push(async (db) => {
      await db.execAsync('CREATE TABLE hook_marker (id INTEGER)')
    })
    const upgraded = await getDb()
    expect(beforeMigrate).toHaveBeenCalledOnce()
    expect(beforeMigrate).toHaveBeenCalledWith(upgraded, fromVersion)
    expect(onMigrationFailed).not.toHaveBeenCalled()
    expect(await upgraded.getFirstAsync('PRAGMA user_version')).toEqual({
      user_version: fromVersion + 1,
    })
    setMigrationHooks(null)
  })

  it('reports a failed step through the installed hooks', async () => {
    const {
      getDb,
      setMigrationHooks,
      closeDbForRestore,
      MIGRATIONS,
      MIGRATION_FAILED_MESSAGE: failedMessage,
    } = await import('../db/client')
    const stepError = new Error('step failed')
    const beforeMigrate = vi.fn(async () => {})
    const onMigrationFailed = vi.fn(async () => {})
    setMigrationHooks({ beforeMigrate, onMigrationFailed })
    await getDb()
    await closeDbForRestore()
    const fromVersion = BASELINE_SCHEMA_VERSION + MIGRATIONS.length
    ;(MIGRATIONS as Migration[]).push(async () => {
      throw stepError
    })
    await expect(getDb()).rejects.toMatchObject({
      name: 'SchemaError',
      code: 'migration-failed',
      message: failedMessage,
      cause: stepError,
    })
    expect(beforeMigrate).toHaveBeenCalledOnce()
    expect(onMigrationFailed).toHaveBeenCalledOnce()
    expect(onMigrationFailed).toHaveBeenCalledWith(expect.anything(), fromVersion, stepError)
    setMigrationHooks(null)
  })
})

it('keeps the newest copy of the oldest version while failed upgrades pile up', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  const files = memoryFiles()
  let nowMs = Date.parse('2026-10-20T10:15:00.123Z')
  const { hooks } = useHooks(files.store, () => new Date(nowMs))
  const first = preMigrationFileName(BASELINE_SCHEMA_VERSION, new Date(nowMs))
  await migrate(db, hooks, [async () => {}])
  for (let run = 0; run < 4; run += 1) {
    // Stand in for a half-upgraded ledger whose restore failed.
    await db.execAsync(`PRAGMA user_version = ${BASELINE_SCHEMA_VERSION + 1}`)
    nowMs += 1000
    await migrate(db, hooks, [async () => {}, async () => {}])
  }
  const kept = [...files.saved.keys()].filter((name) => name.startsWith('finpal-v'))
  expect(kept).toHaveLength(3)
  expect(kept).toContain(first)
})

it('does not block an upgrade when an old backup cannot be removed', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  const files = memoryFiles()
  let nowMs = Date.parse('2026-10-20T10:15:00.123Z')
  const { hooks } = useHooks(files.store, () => new Date(nowMs), {
    files: {
      ...files.store,
      remove() {
        throw new Error('locked')
      },
    },
  })
  for (let run = 0; run < 4; run += 1) {
    if (run > 0) await db.execAsync(`PRAGMA user_version = ${BASELINE_SCHEMA_VERSION}`)
    await migrate(db, hooks, [async () => {}])
    nowMs += 1000
  }
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION + 1)
})

it('runs steps with foreign keys off so a table rebuild does not cascade', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  await db.execAsync('PRAGMA foreign_keys = ON')
  await insertLabel(db, 'keep')
  await db.execAsync(`INSERT INTO budgets (id, amount_paise, starts_at, ends_at, repeats, every, color, created_at, updated_at)
    VALUES ('b1', 100, '2026-10-01', '2026-10-31', 1, 'month', '#000', '2026-10-01', '2026-10-01');
    INSERT INTO budget_labels SELECT 'b1', id FROM labels`)
  const rebuildLabels = async (txn: typeof db) =>
    txn.execAsync(`CREATE TABLE labels_new (
      id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, UNIQUE (name));
    INSERT INTO labels_new SELECT * FROM labels;
    DROP TABLE labels; ALTER TABLE labels_new RENAME TO labels`)
  await migrate(db, {}, [rebuildLabels])
  expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM budget_labels')).toEqual({ n: 1 })
  expect(await db.getFirstAsync('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
})

it('rolls back a step that leaves broken references', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  const files = memoryFiles()
  const { hooks } = useHooks(files.store, () => new Date('2026-10-20T10:15:00.123Z'))
  const orphan = async (txn: typeof db) =>
    txn.execAsync("INSERT INTO budget_labels VALUES ('missing', 'missing')")
  await expect(migrate(db, hooks, [orphan])).rejects.toMatchObject({
    name: 'SchemaError',
    code: 'migration-failed',
  })
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION)
  expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM budget_labels')).toEqual({ n: 0 })
})

it('upgrades a ledger that already held a dangling reference', async () => {
  const db = harness.open()
  await migrate(db, {}, [])
  await db.execAsync('PRAGMA foreign_keys = OFF')
  await db.execAsync("INSERT INTO budget_labels VALUES ('old-missing', 'old-missing')")
  await db.execAsync('PRAGMA foreign_keys = ON')
  const step = async (txn: typeof db) => txn.execAsync('CREATE TABLE step_ran (id TEXT)')
  await migrate(db, {}, [step])
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION + 1)
  const orphan = async (txn: typeof db) =>
    txn.execAsync("INSERT INTO budget_labels VALUES ('new-missing', 'new-missing')")
  await expect(migrate(db, {}, [step, orphan])).rejects.toMatchObject({ code: 'migration-failed' })
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION + 1)
})
