/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureCategoryId, loadCategoryRecords, setCategoryOrder } from './categories'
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

function category(id: string, sortOrder: number, archivedAt: string | null = null) {
  sqlite
    .prepare(
      `INSERT INTO categories
    (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
    VALUES (?, ?, '🍽️', 'either', ?, ?, '2026-10-01', '2026-10-01')`,
    )
    .run(id, id, sortOrder, archivedAt)
}

function order() {
  return sqlite
    .prepare(
      `SELECT id, sort_order FROM categories
    WHERE archived_at IS NULL ORDER BY sort_order ASC, name ASC`,
    )
    .all()
}

describe('setCategoryOrder', () => {
  it('persists the requested order with zero-based sort positions', async () => {
    category('food', 0)
    category('travel', 1)
    category('bills', 2)
    const before = await loadCategoryRecords()

    await setCategoryOrder(['bills', 'food', 'travel'])

    expect(order()).toEqual([
      { id: 'bills', sort_order: 0 },
      { id: 'food', sort_order: 1 },
      { id: 'travel', sort_order: 2 },
    ])
    expect(await loadCategoryRecords()).toEqual([before[2], before[0], before[1]])
  })

  it('appends omitted categories in their previous order, including name ties', async () => {
    category('travel', 7)
    category('food', 7)
    category('bills', 2)
    category('shopping', 10)

    await setCategoryOrder(['shopping'])

    expect(order()).toEqual([
      { id: 'shopping', sort_order: 0 },
      { id: 'bills', sort_order: 1 },
      { id: 'food', sort_order: 2 },
      { id: 'travel', sort_order: 3 },
    ])
  })

  it('ignores duplicates, unknown ids and archived categories without deleting anything', async () => {
    category('food', 0)
    category('travel', 1)
    category('archived', 9, '2026-10-02')
    const archived = sqlite.prepare("SELECT * FROM categories WHERE id = 'archived'").get()

    await setCategoryOrder(['missing', 'archived', 'travel', 'travel', '', 'food'])

    expect(order()).toEqual([
      { id: 'travel', sort_order: 0 },
      { id: 'food', sort_order: 1 },
    ])
    expect(sqlite.prepare("SELECT * FROM categories WHERE id = 'archived'").get()).toEqual(archived)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM categories').get()!.n).toBe(3)
  })

  it('keeps the existing order for an empty list and handles an empty database', async () => {
    await setCategoryOrder([])
    await setCategoryOrder(['missing'])
    expect(await loadCategoryRecords()).toEqual([])

    category('travel', 5)
    category('food', 2)
    await setCategoryOrder([])
    expect(order()).toEqual([
      { id: 'food', sort_order: 0 },
      { id: 'travel', sort_order: 1 },
    ])
  })

  it('preserves transactions, budgets and their category links', async () => {
    category('food', 0)
    category('travel', 1)
    sqlite.exec(`INSERT INTO transactions
      (id, amount_paise, direction, category_id, received_at, created_at, updated_at)
      VALUES ('payment', 50000, 'debit', 'food', '2026-10-01', '2026-10-01', '2026-10-01');
      INSERT INTO budgets
      (id, category_id, amount_paise, starts_at, ends_at, repeats, every, color, created_at, updated_at)
      VALUES ('budget', 'travel', 100000, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', '2026-10-01', '2026-10-01');`)
    const transactions = sqlite.prepare('SELECT * FROM transactions').all()
    const budgets = sqlite.prepare('SELECT * FROM budgets').all()

    await setCategoryOrder(['travel'])

    expect(sqlite.prepare('SELECT * FROM transactions').all()).toEqual(transactions)
    expect(sqlite.prepare('SELECT * FROM budgets').all()).toEqual(budgets)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM categories').get()!.n).toBe(2)
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('rolls back all order changes if an update fails', async () => {
    category('food', 0)
    category('travel', 1)
    const before = sqlite.prepare('SELECT * FROM categories ORDER BY id').all()
    sqlite.exec(`CREATE TRIGGER reject_order BEFORE UPDATE ON categories
      WHEN NEW.id = 'food' BEGIN SELECT RAISE(ABORT, 'order update failed'); END;`)

    await expect(setCategoryOrder(['travel', 'food'])).rejects.toThrow('order update failed')

    expect(sqlite.prepare('SELECT * FROM categories ORDER BY id').all()).toEqual(before)
  })

  it('keeps the chosen order when resolving used categories and appends new ones', async () => {
    category('food', 0)
    category('travel', 1)
    await setCategoryOrder(['travel', 'food'])

    expect(await ensureCategoryId(db, 'food')).toBe('food')
    const newId = await ensureCategoryId(db, 'bills')

    expect(order()).toEqual([
      { id: 'travel', sort_order: 0 },
      { id: 'food', sort_order: 1 },
      { id: newId, sort_order: 2 },
    ])
  })
})
