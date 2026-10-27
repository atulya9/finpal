/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteCategories, updateCategory } from './categories'
import { deleteLabels, updateLabel } from './labels'
import { CURRENT_SCHEMA_SQL } from './schema'
import { retargetStoredFilters } from './storedFilters'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({ getDb: async () => state.db }))

let sqlite: DatabaseSync
let db: SQLiteDatabase

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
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

function insertCategory(id: string, name: string) {
  sqlite
    .prepare(
      `INSERT INTO categories (id, name, kind, created_at, updated_at)
    VALUES (?, ?, 'spend', '2026-10-01', '2026-10-01')`,
    )
    .run(id, name)
}

function insertLabel(id: string, name: string) {
  sqlite
    .prepare(
      `INSERT INTO labels (id, name, created_at, updated_at)
    VALUES (?, ?, '2026-10-01', '2026-10-01')`,
    )
    .run(id, name)
}

function putFilter(id: string, filter: unknown) {
  const json = JSON.stringify(filter)
  sqlite
    .prepare(
      `INSERT INTO budgets
    (id, amount_paise, starts_at, ends_at, repeats, every, color, filter_json, created_at, updated_at)
    VALUES (?, 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', ?, '2026-10-01', '2026-10-01')`,
    )
    .run(id, json)
  sqlite
    .prepare(
      `INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at)
    VALUES (?, ?, ?, 0, '2026-10-01', '2026-10-01')`,
    )
    .run(`saved:${id}`, id, json)
}

function stored(table: 'budgets' | 'saved_filters', id: string): unknown {
  const row = sqlite.prepare(`SELECT filter_json FROM ${table} WHERE id = ?`).get(id) as {
    filter_json: string
  }
  return JSON.parse(row.filter_json)
}

describe('retargetStoredFilters', () => {
  const merchants = [{ op: 'is', value: 'Cafe' }]

  it('repoints category ids when categories merge, dropping duplicates', async () => {
    insertCategory('cat:alpha', 'alpha')
    insertCategory('cat:beta', 'beta')
    insertCategory('cat:bills', 'bills')
    const filter = {
      version: 1,
      merchants,
      categoryIds: ['cat:beta', 'cat:alpha', 'cat:bills'],
      labelIds: ['lab:keep'],
    }
    putFilter('b1', filter)
    await updateCategory('alpha', { name: 'beta', emoji: null, kind: 'spend' })
    const expected = {
      version: 1,
      merchants,
      categoryIds: ['cat:beta', 'cat:bills'],
      labelIds: ['lab:keep'],
    }
    expect(stored('budgets', 'b1')).toEqual(expected)
    expect(stored('saved_filters', 'saved:b1')).toEqual(expected)
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE id = 'cat:alpha'").get(),
    ).toEqual({ n: 0 })
  })

  it('drops deleted category ids from budgets but keeps them in saved filters', async () => {
    insertCategory('cat:alpha', 'alpha')
    insertCategory('cat:bills', 'bills')
    putFilter('b1', { version: 1, merchants, categoryIds: ['cat:alpha', 'cat:bills'] })
    putFilter('b2', { version: 1, categoryIds: ['cat:alpha'] })
    await deleteCategories(['alpha'])
    expect(stored('budgets', 'b1')).toEqual({ version: 1, merchants, categoryIds: ['cat:bills'] })
    expect(stored('saved_filters', 'saved:b1')).toEqual({
      version: 1,
      merchants,
      categoryIds: ['cat:alpha', 'cat:bills'],
    })
    expect(stored('budgets', 'b2')).toEqual({ version: 1 })
    // A saved "alpha only" list now matches nothing rather than every transaction.
    expect(stored('saved_filters', 'saved:b2')).toEqual({ version: 1, categoryIds: ['cat:alpha'] })
  })

  it('repoints label ids when labels merge', async () => {
    insertLabel('lab:a', 'alpha')
    insertLabel('lab:b', 'beta')
    const filter = {
      version: 1,
      merchants,
      labelIds: ['lab:a', 'lab:b'],
      categoryIds: ['cat:food'],
    }
    putFilter('b1', filter)
    await updateLabel('alpha', 'beta')
    const expected = { version: 1, merchants, labelIds: ['lab:b'], categoryIds: ['cat:food'] }
    expect(stored('budgets', 'b1')).toEqual(expected)
    expect(stored('saved_filters', 'saved:b1')).toEqual(expected)
  })

  it('drops deleted label ids from budgets but keeps them in saved filters', async () => {
    insertLabel('lab:a', 'alpha')
    insertLabel('lab:b', 'beta')
    putFilter('b1', { version: 1, labelIds: ['lab:a', 'lab:b'] })
    await deleteLabels(['alpha'])
    expect(stored('budgets', 'b1')).toEqual({ version: 1, labelIds: ['lab:b'] })
    expect(stored('saved_filters', 'saved:b1')).toEqual({
      version: 1,
      labelIds: ['lab:a', 'lab:b'],
    })
  })

  it('repoints account ids when accounts merge', async () => {
    putFilter('b1', { version: 1, accountIds: ['acct:a', 'acct:b'] })
    await retargetStoredFilters(db, 'account', 'acct:a', 'acct:b')
    expect(stored('budgets', 'b1')).toEqual({ version: 1, accountIds: ['acct:b'] })
    expect(stored('saved_filters', 'saved:b1')).toEqual({ version: 1, accountIds: ['acct:b'] })
  })

  it('leaves filters unchanged when a category or label is renamed', async () => {
    insertCategory('cat:alpha', 'alpha')
    insertLabel('lab:a', 'alpha-label')
    const filter = { version: 1, categoryIds: ['cat:alpha'], labelIds: ['lab:a'] }
    putFilter('b1', filter)
    const before = (
      sqlite.prepare("SELECT filter_json FROM budgets WHERE id = 'b1'").get() as {
        filter_json: string
      }
    ).filter_json
    const savedBefore = (
      sqlite.prepare("SELECT filter_json FROM saved_filters WHERE id = 'saved:b1'").get() as {
        filter_json: string
      }
    ).filter_json
    await updateCategory('alpha', { name: 'alpha two', emoji: '🥗', kind: 'either' })
    await updateLabel('alpha-label', 'renamed')
    expect(
      (
        sqlite.prepare("SELECT filter_json FROM budgets WHERE id = 'b1'").get() as {
          filter_json: string
        }
      ).filter_json,
    ).toBe(before)
    expect(
      (
        sqlite.prepare("SELECT filter_json FROM saved_filters WHERE id = 'saved:b1'").get() as {
          filter_json: string
        }
      ).filter_json,
    ).toBe(savedBefore)
    expect(stored('budgets', 'b1')).toEqual(filter)
  })

  it('rolls back filter edits when the category delete fails', async () => {
    insertCategory('cat:alpha', 'alpha')
    putFilter('b1', { version: 1, categoryIds: ['cat:alpha'] })
    sqlite.exec(`CREATE TRIGGER reject_delete BEFORE DELETE ON categories
      BEGIN SELECT RAISE(ABORT, 'delete failed'); END;`)
    await expect(deleteCategories(['alpha'])).rejects.toThrow('delete failed')
    expect(stored('budgets', 'b1')).toEqual({ version: 1, categoryIds: ['cat:alpha'] })
    expect(stored('saved_filters', 'saved:b1')).toEqual({ version: 1, categoryIds: ['cat:alpha'] })
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE id = 'cat:alpha'").get(),
    ).toEqual({ n: 1 })
  })

  it('skips invalid json and does not rewrite filters that lack the id', async () => {
    insertCategory('cat:alpha', 'alpha')
    putFilter('b1', { version: 1, categoryIds: ['cat:alpha'] })
    const pretty = '{ "version": 1, "labelIds": ["lab:keep"] }'
    sqlite.prepare('UPDATE budgets SET filter_json = ? WHERE id = ?').run('{', 'b1')
    sqlite
      .prepare(
        `INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at)
      VALUES ('pretty', 'Pretty', ?, 1, '2026-10-02', '2026-10-02')`,
      )
      .run(pretty)
    await retargetStoredFilters(db, 'category', 'cat:alpha', null)
    expect(
      (
        sqlite.prepare("SELECT filter_json FROM budgets WHERE id = 'b1'").get() as {
          filter_json: string
        }
      ).filter_json,
    ).toBe('{')
    expect(
      (
        sqlite.prepare("SELECT filter_json FROM saved_filters WHERE id = 'pretty'").get() as {
          filter_json: string
        }
      ).filter_json,
    ).toBe(pretty)
    expect(stored('saved_filters', 'saved:b1')).toEqual({ version: 1, categoryIds: ['cat:alpha'] })
  })
})
