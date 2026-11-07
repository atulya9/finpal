/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Filter } from '../filter'
import {
  createSavedFilter,
  deleteSavedFilter,
  loadSavedFilters,
  reorderSavedFilters,
  updateSavedFilter,
} from './savedFilters'
import { CURRENT_SCHEMA_SQL } from './schema'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({ getDb: async () => state.db }))

let sqlite: DatabaseSync

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  const db = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
    withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN')
      try {
        await task(db as unknown as SQLiteDatabase)
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  state.db = db
})

afterEach(() => sqlite.close())

const spend: Filter = {
  version: 1,
  kinds: ['spend'],
  categoryIds: ['cat:food'],
  merchants: [{ op: 'contains', value: 'swiggy' }],
}

describe('saved filters', () => {
  it('trims the name, appends a position, and round-trips the filter', async () => {
    const first = await createSavedFilter('  Dinner  ', spend)
    const second = await createSavedFilter('Fuel', { version: 1, kinds: ['income'] })
    expect(first).toMatchObject({ name: 'Dinner', position: 0, filter: spend })
    expect(second.position).toBe(1)
    expect(await loadSavedFilters()).toEqual([
      expect.objectContaining({ id: first.id, name: 'Dinner', position: 0, filter: spend }),
      expect.objectContaining({
        id: second.id,
        name: 'Fuel',
        position: 1,
        filter: { version: 1, kinds: ['income'] },
      }),
    ])
  })

  it('rejects a blank name or an invalid filter without writing', async () => {
    await expect(createSavedFilter('   ', spend)).rejects.toThrow('Name is required')
    await expect(createSavedFilter('Ok', { version: 2 } as unknown as Filter)).rejects.toThrow(
      'Invalid filter',
    )
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM saved_filters').get()).toEqual({ n: 0 })
  })

  it('orders by position then created_at and skips rows that are not filters', async () => {
    sqlite.exec(`INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at) VALUES
      ('b', 'Later tie', '{"version":1,"kinds":["spend"]}', 1, '2026-10-03T00:00:00.000Z', '2026-10-03T00:00:00.000Z'),
      ('a', 'First', '{"version":1,"labelIds":["lab:a"]}', 0, '2026-10-04T00:00:00.000Z', '2026-10-04T00:00:00.000Z'),
      ('c', 'Earlier tie', '{"version":1}', 1, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z'),
      ('bad', 'Broken', '{', 2, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z'),
      ('old', 'Old', '{"version":2}', 3, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z')`)
    expect((await loadSavedFilters()).map((row) => row.id)).toEqual(['a', 'c', 'b'])
  })

  it('updates the name or the filter and refuses a blank name', async () => {
    const created = await createSavedFilter('Dinner', spend)
    const before = sqlite.prepare('SELECT filter_json, updated_at FROM saved_filters').get() as {
      filter_json: string
      updated_at: string
    }
    await updateSavedFilter(created.id, {})
    expect(sqlite.prepare('SELECT filter_json, updated_at FROM saved_filters').get()).toEqual(
      before,
    )

    await updateSavedFilter(created.id, { name: '  Lunch  ' })
    expect((await loadSavedFilters())[0]).toMatchObject({ name: 'Lunch', filter: spend })
    const named = (
      sqlite.prepare('SELECT filter_json FROM saved_filters').get() as { filter_json: string }
    ).filter_json
    expect(named).toBe(before.filter_json)

    await expect(updateSavedFilter(created.id, { name: ' ' })).rejects.toThrow('Name is required')
    expect((await loadSavedFilters())[0]?.name).toBe('Lunch')

    await updateSavedFilter(created.id, {
      filter: { version: 1, kinds: ['transfer'], accountIds: ['acct:cash'] },
    })
    expect((await loadSavedFilters())[0]?.filter).toEqual({
      version: 1,
      kinds: ['transfer'],
      accountIds: ['acct:cash'],
    })
    expect((await loadSavedFilters())[0]?.name).toBe('Lunch')
  })

  it('deletes one saved filter', async () => {
    const kept = await createSavedFilter('Keep', { version: 1 })
    const gone = await createSavedFilter('Gone', { version: 1 })
    await deleteSavedFilter(gone.id)
    expect((await loadSavedFilters()).map((row) => row.id)).toEqual([kept.id])
  })

  it('reorders named filters and leaves the rest after them', async () => {
    const first = await createSavedFilter('First', { version: 1 })
    const second = await createSavedFilter('Second', { version: 1 })
    const third = await createSavedFilter('Third', { version: 1 })
    await reorderSavedFilters([third.id, 'missing', first.id, first.id])
    expect((await loadSavedFilters()).map((row) => [row.id, row.position])).toEqual([
      [third.id, 0],
      [first.id, 1],
      [second.id, 2],
    ])
  })
})
