/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultActivityLayout, newActivityCard, type ActivityCard } from '../activityCards'
import { loadActivityLayout, resetActivityLayout, saveActivityLayout } from './activityCards'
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

function addFilter(id: string) {
  sqlite
    .prepare(
      `INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at)
       VALUES (?, 'Food', '{"version":1}', 0, '2026-11-01', '2026-11-01')`,
    )
    .run(id)
}

describe('activity layout', () => {
  it('is the default until something is saved', async () => {
    expect(await loadActivityLayout()).toEqual(defaultActivityLayout())
  })

  it('round-trips order, pin, filter, period and options', async () => {
    addFilter('filter:food')
    const cards: ActivityCard[] = [
      { ...newActivityCard('budgets', 'b'), pinned: true },
      {
        ...newActivityCard('breakdown', 'd'),
        savedFilterId: 'filter:food',
        period: 'year',
        options: { by: 'label', compact: true },
      },
      { ...newActivityCard('totals', 't'), pinned: false },
      newActivityCard('monthDetail', 'm'),
    ]
    expect(await saveActivityLayout(cards)).toEqual(cards)
    expect(await loadActivityLayout()).toEqual(cards)
  })

  it('removes a card that is left out, and keeps created_at for the ones that stay', async () => {
    await saveActivityLayout(defaultActivityLayout())
    sqlite.exec("UPDATE activity_cards SET created_at = '2026-01-01T00:00:00.000Z'")
    const kept = defaultActivityLayout().filter((card) => card.type !== 'bills')
    await saveActivityLayout(kept)
    expect(await loadActivityLayout()).toEqual(kept)
    expect(sqlite.prepare('SELECT DISTINCT created_at FROM activity_cards').all()).toEqual([
      { created_at: '2026-01-01T00:00:00.000Z' },
    ])
  })

  it('clears a saved filter that does not exist, or is deleted later', async () => {
    addFilter('filter:food')
    const stored = await saveActivityLayout([
      newActivityCard('totals', 't'),
      { ...newActivityCard('cashFlow', 'b'), savedFilterId: 'filter:gone' },
      { ...newActivityCard('list', 'r'), savedFilterId: 'filter:food' },
    ])
    expect(stored.map((card) => card.savedFilterId)).toEqual([null, null, 'filter:food'])
    sqlite.exec("DELETE FROM saved_filters WHERE id = 'filter:food'")
    expect((await loadActivityLayout()).map((card) => card.savedFilterId)).toEqual([
      null,
      null,
      null,
    ])
  })

  it('skips a card type from a newer build and unreadable options', async () => {
    sqlite.exec(`
      INSERT INTO activity_cards (id, type, position, pinned, options_json, created_at, updated_at)
      VALUES ('x', 'hologram', 0, 0, '{}', '2026-11-01', '2026-11-01'),
             ('b', 'budgets', 1, 0, 'not json', '2026-11-01', '2026-11-01');
    `)
    const layout = await loadActivityLayout()
    expect(layout.map((card) => card.type)).toEqual(['totals', 'budgets'])
    expect(layout[1]!.options).toEqual({})
  })

  it("keeps a newer build's card through a save, and drops it on reset", async () => {
    sqlite.exec(`
      INSERT INTO activity_cards (id, type, position, pinned, options_json, created_at, updated_at)
      VALUES ('x', 'hologram', 5, 0, '{}', '2026-11-01', '2026-11-01');
    `)
    await saveActivityLayout([newActivityCard('totals', 't'), newActivityCard('bills', 'r')])
    expect(sqlite.prepare("SELECT id FROM activity_cards WHERE type = 'hologram'").all()).toEqual([
      { id: 'x' },
    ])
    expect((await loadActivityLayout()).map((card) => card.id)).toEqual(['t', 'r'])
    await resetActivityLayout()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM activity_cards').get()).toEqual({ n: 0 })
  })

  it('runs overlapping saves and a reset in the order they were asked for', async () => {
    const first = saveActivityLayout(defaultActivityLayout())
    const second = saveActivityLayout([
      newActivityCard('totals', 't'),
      newActivityCard('bills', 'r'),
    ])
    await Promise.all([first, second])
    expect((await loadActivityLayout()).map((card) => card.id)).toEqual(['t', 'r'])

    const save = saveActivityLayout([newActivityCard('totals', 't')])
    const reset = resetActivityLayout()
    await Promise.all([save, reset])
    expect(await loadActivityLayout()).toEqual(defaultActivityLayout())
  })

  it('resets to the default', async () => {
    await saveActivityLayout([newActivityCard('totals', 't')])
    await resetActivityLayout()
    expect(await loadActivityLayout()).toEqual(defaultActivityLayout())
  })
})
