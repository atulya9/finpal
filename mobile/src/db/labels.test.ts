/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLabel, loadLabelRecords, setLabelOrder } from './labels'
import { SCHEMA_SQL } from './schema'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({ getDb: async () => state.db }))

let sqlite: DatabaseSync
let db: SQLiteDatabase

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  const adapter = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
    withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN')
      try {
        await task(db)
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  db = adapter as unknown as SQLiteDatabase
  state.db = db
})

afterEach(() => sqlite.close())

function label(id: string, sortOrder: number) {
  sqlite
    .prepare(
      `INSERT INTO labels (id, name, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, '2026-10-01', '2026-10-01')`,
    )
    .run(id, id, sortOrder)
}

const names = async () => (await loadLabelRecords()).map((item) => item.name)

describe('setLabelOrder', () => {
  it('persists the requested order', async () => {
    label('work', 0)
    label('trip', 1)
    label('family', 2)

    await setLabelOrder(['family', 'work', 'trip'])

    expect(await names()).toEqual(['family', 'work', 'trip'])
  })

  it('appends omitted labels in their previous order and ignores unknown ids', async () => {
    label('work', 3)
    label('trip', 3)
    label('family', 1)

    await setLabelOrder(['work', 'missing'])

    expect(await names()).toEqual(['work', 'family', 'trip'])
  })

  it('keeps a new label at the top after a reorder', async () => {
    label('work', 0)
    label('trip', 1)
    await setLabelOrder(['trip', 'work'])

    await createLabel('family')

    expect(await names()).toEqual(['family', 'trip', 'work'])
  })
})
