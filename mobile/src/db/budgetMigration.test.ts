/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => state.db }))
vi.mock('./legacy', () => ({ importLegacyIfNeeded: async () => {} }))
vi.mock('./promote', () => ({ promoteLabelsToCategories: async () => {} }))

let sqlite: DatabaseSync
beforeEach(() => {
  vi.resetModules()
  sqlite = new DatabaseSync(':memory:')
  state.db = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
  }
})
afterEach(() => sqlite.close())

function iso(year: number, month: number, day: number): string {
  return new Date(year, month, day).toISOString()
}

function day(value: string): string {
  const date = new Date(value)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

it('copies monthly, yearly, and custom budgets onto a start, an end, and repeats', async () => {
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec('DROP TABLE budgets')
  sqlite.exec(`
    CREATE TABLE budgets (
      id            TEXT PRIMARY KEY NOT NULL,
      category_id   TEXT REFERENCES categories(id) ON DELETE SET NULL,
      amount_paise  INTEGER NOT NULL CHECK (amount_paise >= 0),
      repeat        TEXT NOT NULL CHECK (repeat IN ('none', 'monthly', 'yearly')),
      starts_at     DATETIME NOT NULL,
      ends_at       DATETIME,
      color         TEXT NOT NULL,
      display_order INTEGER CHECK (display_order IS NULL OR display_order IN (1, 2, 3)),
      created_at    DATETIME NOT NULL,
      updated_at    DATETIME NOT NULL
    );
  `)
  sqlite.prepare(`INSERT INTO labels (id, name, sort_order, created_at, updated_at)
    VALUES ('label-1', 'cafe', 0, '2026-08-01', '2026-08-01')`).run()
  sqlite.prepare(`INSERT INTO budgets (
      id, amount_paise, repeat, starts_at, ends_at, color, display_order, created_at, updated_at
    ) VALUES (?, 50000, 'monthly', ?, NULL, '#0369a1', 1, '2026-08-12', '2026-08-12')`)
    .run('month-budget', iso(2026, 7, 12))
  sqlite.prepare(`INSERT INTO budgets (
      id, amount_paise, repeat, starts_at, ends_at, color, display_order, created_at, updated_at
    ) VALUES ('year-budget', 100, 'yearly', ?, NULL, '#0d9488', NULL, '2026-03-15', '2026-03-15')`)
    .run(iso(2026, 2, 15))
  sqlite.prepare(`INSERT INTO budgets (
      id, amount_paise, repeat, starts_at, ends_at, color, display_order, created_at, updated_at
    ) VALUES ('once-budget', 100, 'none', ?, ?, '#7c3aed', NULL, '2026-08-01', '2026-08-01')`)
    .run(iso(2026, 7, 1), iso(2026, 11, 31))
  sqlite.prepare(`INSERT INTO budget_labels (budget_id, label_id) VALUES ('month-budget', 'label-1')`).run()
  sqlite.exec('PRAGMA user_version = 14')

  const { getDb } = await import('./client')
  await getDb()

  const columns = sqlite.prepare('PRAGMA table_info(budgets)').all() as { name: string }[]
  const names = columns.map((column) => column.name)
  expect(names).toContain('repeats')
  expect(names).toContain('every')
  expect(names).not.toContain('repeat')
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)

  const month = sqlite.prepare('SELECT * FROM budgets WHERE id = ?').get('month-budget') as {
    repeats: number
    every: string
    starts_at: string
    ends_at: string
    active_from: string | null
    until_at: string | null
    amount_paise: number
    display_order: number
  }
  expect(month.repeats).toBe(1)
  expect(month.every).toBe('month')
  expect(day(month.starts_at)).toBe('2026-7-1')
  expect(day(month.ends_at)).toBe('2026-7-31')
  expect(month.active_from && day(month.active_from)).toBe('2026-7-12')
  expect(month.until_at).toBeNull()
  expect(month.amount_paise).toBe(50000)
  expect(month.display_order).toBe(1)

  const year = sqlite.prepare('SELECT every, repeats, active_from, starts_at, ends_at FROM budgets WHERE id = ?')
    .get('year-budget') as { every: string; repeats: number; active_from: string; starts_at: string; ends_at: string }
  expect(year).toMatchObject({ every: 'year', repeats: 1 })
  expect(day(year.starts_at)).toBe('2026-0-1')
  expect(day(year.ends_at)).toBe('2026-11-31')
  expect(day(year.active_from)).toBe('2026-2-15')

  const once = sqlite.prepare('SELECT repeats, every, starts_at, ends_at FROM budgets WHERE id = ?')
    .get('once-budget') as { repeats: number; every: string; starts_at: string; ends_at: string }
  expect(once).toMatchObject({ repeats: 0, every: 'span' })
  expect(day(once.starts_at)).toBe('2026-7-1')
  expect(day(once.ends_at)).toBe('2026-11-31')
  expect(sqlite.prepare('SELECT label_id FROM budget_labels').get()).toEqual({ label_id: 'label-1' })
  expect(sqlite.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
})
