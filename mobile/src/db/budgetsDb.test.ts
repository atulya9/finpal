/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBudget, loadAllBudgetProgress, loadBudgetRecords, setBudgetDisplayOrder, updateBudget, type BudgetInput } from './budgets'
import { MIGRATION_21_SQL, SCHEMA_SQL } from './schema'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({ getDb: async () => state.db }))

let sqlite: DatabaseSync

function adapter(): SQLiteDatabase {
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
  return db as unknown as SQLiteDatabase
}

function budgetInput(displayOrder: number | null = null): BudgetInput {
  return {
    amountPaise: 50_000,
    color: '#0369a1',
    displayOrder,
    categoryId: null,
    labelIds: [],
    startsAt: new Date(2026, 9, 1).toISOString(),
    endsAt: new Date(2026, 9, 31).toISOString(),
    repeats: true,
    every: 'month',
    activeFrom: null,
    untilAt: null,
  }
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec(MIGRATION_21_SQL)
  state.db = adapter()
})

afterEach(() => sqlite.close())

describe('historical budget progress', () => {
  const october = new Date(2026, 9, 16)
  const september = new Date(2026, 8, 1)

  function spend(id: string, amount: number, date: Date, kind = 'spend', confirmed = true, ignored = false) {
    const at = date.toISOString()
    sqlite.prepare(`INSERT INTO transactions
      (id, amount_paise, kind, direction, origin, received_at, created_at, updated_at, confirmed_at, ignored_at)
      VALUES (?, ?, ?, 'debit', 'manual', ?, ?, ?, ?, ?)`).run(
      id, amount, kind, at, at, at, confirmed ? at : null, ignored ? at : null,
    )
  }

  it('switches September and October spend, balance and captions without mixing months', async () => {
    await createBudget({
      ...budgetInput(), amountPaise: 10_000_000,
      startsAt: new Date(2026, 9, 1).toISOString(), endsAt: new Date(2026, 9, 31).toISOString(),
    })
    spend('august', 500_000, new Date(2026, 7, 31, 23, 59))
    spend('september-start', 6_000_000, september)
    spend('september-end', 3_000_000, new Date(2026, 8, 30, 23, 59))
    spend('october', 16_425_500, new Date(2026, 9, 1))
    spend('transfer', 9_000_000, september, 'transfer')
    spend('income', 9_000_000, september, 'income')
    spend('review', 9_000_000, september, 'spend', false)
    spend('ignored', 9_000_000, september, 'spend', true, true)

    const current = await loadAllBudgetProgress(october)
    expect(current.active[0]).toMatchObject({ spentPaise: 16_425_500, remainingPaise: -6_425_500, over: true, window: { label: 'This month' } })
    const past = await loadAllBudgetProgress(october, september)
    expect(past.active[0]).toMatchObject({ spentPaise: 9_000_000, remainingPaise: 1_000_000, over: false, window: { label: 'Sept 2026', from: september, to: new Date(2026, 9, 1) } })
    expect((await loadAllBudgetProgress(october)).active[0]).toMatchObject({ spentPaise: 16_425_500, over: true })

    sqlite.prepare("DELETE FROM transactions WHERE id='september-start'").run()
    expect((await loadAllBudgetProgress(october, september)).active[0]).toMatchObject({ spentPaise: 3_000_000, remainingPaise: 7_000_000 })
  })

  it('applies recurring budgets to September while respecting one-off dates', async () => {
    const pastBudget = (await createBudget({
      ...budgetInput(), repeats: false, every: 'span', startsAt: september.toISOString(),
      endsAt: new Date(2026, 8, 30).toISOString(),
    }))[0]!
    await createBudget(budgetInput())
    const octoberOnly = (await createBudget({ ...budgetInput(), repeats: false, every: 'span' }))
      .find(budget => !budget.repeats && budget.id !== pastBudget.id)!
    const current = await loadAllBudgetProgress(october)
    expect(current.inactive.map(budget => budget.id)).toContain(pastBudget.id)
    const past = await loadAllBudgetProgress(october, september)
    expect(past.active.map(item => item.budget.id)).toContain(pastBudget.id)
    expect(past.active).toHaveLength(2)
    expect(past.inactive.map(budget => budget.id)).toEqual([octoberOnly.id])
  })

  it('keeps a yearly budget cumulative only through the selected month', async () => {
    await createBudget({ ...budgetInput(), every: 'year', startsAt: new Date(2026, 0, 1).toISOString(), endsAt: new Date(2026, 11, 31).toISOString() })
    spend('january', 10_000, new Date(2026, 0, 10))
    spend('september', 20_000, september)
    spend('october', 40_000, october)
    expect((await loadAllBudgetProgress(october, september)).active[0]).toMatchObject({ spentPaise: 30_000, window: { from: new Date(2026, 0, 1), to: new Date(2026, 9, 1) } })
  })
})

describe('createBudget display', () => {
  it('shows a new budget while fewer than three exist', async () => {
    const first = await createBudget(budgetInput())
    expect(first.map((budget) => budget.displayOrder)).toEqual([1])

    const second = await createBudget(budgetInput())
    expect(second.map((budget) => budget.displayOrder).sort()).toEqual([1, 2])

    const third = await createBudget(budgetInput())
    expect(third.map((budget) => budget.displayOrder).sort()).toEqual([1, 2, 3])
  })

  it('leaves a new budget hidden once three already exist, even with a free slot', async () => {
    let rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    const shown = rows.filter((budget) => budget.displayOrder !== null).slice(0, 2)
    rows = await setBudgetDisplayOrder(shown.map((budget) => budget.id))
    expect(rows.filter((budget) => budget.displayOrder !== null)).toHaveLength(2)

    const before = new Set(rows.map((budget) => budget.id))
    rows = await createBudget(budgetInput())
    const created = rows.find((budget) => !before.has(budget.id))
    expect(created?.displayOrder).toBeNull()
    expect(rows.filter((budget) => budget.displayOrder !== null)).toHaveLength(2)
  })

  it('does not show a budget again when it is edited', async () => {
    let rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    const hidden = rows.find((budget) => budget.displayOrder === null)
    expect(hidden).toBeTruthy()
    rows = await updateBudget(hidden!.id, budgetInput())
    expect(rows.find((budget) => budget.id === hidden!.id)?.displayOrder).toBeNull()
  })
})

describe('budget filters', () => {
  function insertCategory(id: string, name: string, emoji: string | null = null) {
    sqlite.prepare(`INSERT INTO categories (id, name, emoji, kind, created_at, updated_at)
      VALUES (?, ?, ?, 'spend', '2026-10-01', '2026-10-01')`).run(id, name, emoji)
  }

  function insertLabel(id: string, name: string, sortOrder: number) {
    sqlite.prepare(`INSERT INTO labels (id, name, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, '2026-10-01', '2026-10-01')`).run(id, name, sortOrder)
  }

  it('stores scope in filter_json and derives the category and labels from it', async () => {
    insertCategory('cat:food', 'food', '🍽️')
    insertCategory('cat:travel', 'travel', '🚕')
    insertLabel('lab:work', 'work', 0)
    insertLabel('lab:weekend', 'weekend', 1)

    const created = await createBudget({
      ...budgetInput(),
      categoryId: 'cat:food',
      labelIds: ['lab:weekend', 'lab:weekend', ''],
    })
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      categoryId: 'cat:food',
      categoryName: 'food',
      categoryEmoji: '🍽️',
      labels: [{ id: 'lab:weekend', name: 'weekend' }],
      filter: {
        version: 1,
        kinds: ['spend'],
        ignored: ['active'],
        review: ['confirmed'],
        categoryIds: ['cat:food'],
        labelIds: ['lab:weekend'],
      },
    })
    expect(sqlite.prepare('SELECT category_id FROM budgets').get()).toEqual({ category_id: null })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM budget_labels').get()).toEqual({ n: 0 })

    const labeled = (await createBudget({
      ...budgetInput(),
      labelIds: ['lab:weekend', 'lab:work'],
    })).find((budget) => budget.labels.length === 2)
    expect(labeled?.labels.map((label) => label.id)).toEqual(['lab:work', 'lab:weekend'])

    const id = created[0]!.id
    sqlite.prepare('UPDATE budgets SET filter_json = ? WHERE id = ?').run(JSON.stringify({
      ...created[0]!.filter,
      merchants: [{ op: 'contains', value: 'swiggy' }],
      amount: { minPaise: 100 },
    }), id)
    await updateBudget(id, { ...budgetInput(), categoryId: 'cat:travel', labelIds: [] })
    const stored = JSON.parse(
      (sqlite.prepare('SELECT filter_json, category_id FROM budgets WHERE id = ?').get(id) as {
        filter_json: string
        category_id: string | null
      }).filter_json,
    )
    expect(stored).toMatchObject({
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
      categoryIds: ['cat:travel'],
      merchants: [{ op: 'contains', value: 'swiggy' }],
      amount: { minPaise: 100 },
    })
    expect(stored.labelIds).toBeUndefined()
    expect((sqlite.prepare('SELECT category_id FROM budgets WHERE id = ?').get(id) as {
      category_id: string | null
    }).category_id).toBeNull()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM budget_labels').get()).toEqual({ n: 0 })

    sqlite.prepare("UPDATE budgets SET filter_json = 'nope', category_id = 'cat:food' WHERE id = ?").run(id)
    const fallback = (await loadBudgetRecords()).find((budget) => budget.id === id)
    expect(fallback?.filter).toEqual({
      version: 1,
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
    })
    expect(fallback?.categoryId).toBeNull()
    expect(fallback?.categoryName).toBeNull()
    expect(fallback?.labels).toEqual([])
  })

  it('counts the same spend as the pre-filter budget query for known kinds', async () => {
    insertCategory('cat:food', 'food')
    insertCategory('cat:travel', 'travel')
    insertLabel('lab:weekend', 'weekend', 0)
    insertLabel('lab:work', 'work', 1)
    const october = new Date(2026, 9, 16, 12)
    const september = new Date(2026, 8, 15, 12)

    function spend(
      id: string,
      amount: number,
      date: Date,
      options: { kind?: string; confirmed?: boolean; ignored?: boolean; categoryId?: string; labelIds?: string[] } = {},
    ) {
      const at = date.toISOString()
      sqlite.prepare(`INSERT INTO transactions
        (id, amount_paise, kind, direction, origin, received_at, created_at, updated_at, category_id, confirmed_at, ignored_at)
        VALUES (?, ?, ?, 'debit', 'manual', ?, ?, ?, ?, ?, ?)`).run(
        id,
        amount,
        options.kind ?? 'spend',
        at,
        at,
        at,
        options.categoryId ?? null,
        options.confirmed === false ? null : at,
        options.ignored ? at : null,
      )
      for (const labelId of options.labelIds ?? []) {
        sqlite.prepare('INSERT INTO transaction_labels (transaction_id, label_id) VALUES (?, ?)').run(id, labelId)
      }
    }

    // Copy of the spend query budgets used before filter_json.
    function legacySpend(fromIso: string, toIso: string, categoryId: string | null, labelIds: string[]) {
      const conds = [
        'ignored_at IS NULL',
        'confirmed_at IS NOT NULL',
        "kind = 'spend'",
        'received_at >= ?',
        'received_at < ?',
      ]
      const params: (string | null)[] = [fromIso, toIso]
      if (categoryId) {
        conds.push('category_id = ?')
        params.push(categoryId)
      }
      if (labelIds.length > 0) {
        const placeholders = labelIds.map(() => '?').join(', ')
        conds.push(`id IN (
          SELECT transaction_id FROM transaction_labels
          WHERE label_id IN (${placeholders})
        )`)
        params.push(...labelIds)
      }
      const row = sqlite.prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS spent FROM transactions WHERE ${conds.join(' AND ')}`,
      ).get(...params) as { spent: number }
      return Math.trunc(row.spent)
    }

    spend('food-weekend', 100, october, { categoryId: 'cat:food', labelIds: ['lab:weekend'] })
    spend('food-only', 200, october, { categoryId: 'cat:food' })
    spend('weekend-only', 40, october, { labelIds: ['lab:weekend'] })
    spend('travel', 80, october, { categoryId: 'cat:travel', labelIds: ['lab:work'] })
    spend('income', 999, october, { kind: 'income', categoryId: 'cat:food', labelIds: ['lab:weekend'] })
    spend('transfer', 999, october, { kind: 'transfer', categoryId: 'cat:food', labelIds: ['lab:weekend'] })
    spend('review', 999, october, { confirmed: false, categoryId: 'cat:food', labelIds: ['lab:weekend'] })
    spend('ignored', 999, october, { ignored: true, categoryId: 'cat:food', labelIds: ['lab:weekend'] })
    spend('september', 999, september, { categoryId: 'cat:food', labelIds: ['lab:weekend'] })

    await createBudget(budgetInput())
    await createBudget({ ...budgetInput(), categoryId: 'cat:food' })
    await createBudget({ ...budgetInput(), labelIds: ['lab:weekend'] })
    const both = (await createBudget({
      ...budgetInput(),
      categoryId: 'cat:food',
      labelIds: ['lab:weekend'],
    })).find((budget) => budget.categoryId === 'cat:food' && budget.labels.length === 1)!

    const progress = await loadAllBudgetProgress(october)
    expect(progress.active).toHaveLength(4)
    for (const item of progress.active) {
      expect(item.spentPaise).toBe(legacySpend(
        item.window.from.toISOString(),
        item.window.to.toISOString(),
        item.budget.categoryId,
        item.budget.labels.map((label) => label.id),
      ))
    }
    const spent = (categoryId: string | null, labelId?: string) => progress.active.find((item) =>
      item.budget.categoryId === categoryId
      && item.budget.labels.map((label) => label.id).join() === (labelId ?? ''),
    )!.spentPaise
    expect(spent(null)).toBe(420)
    expect(spent('cat:food')).toBe(300)
    expect(spent(null, 'lab:weekend')).toBe(140)
    expect(spent('cat:food', 'lab:weekend')).toBe(100)

    // Legacy columns and a stored date must not change the windowed filter sum.
    sqlite.prepare('UPDATE budgets SET category_id = ? WHERE id = ?').run('cat:travel', both.id)
    sqlite.prepare('DELETE FROM budget_labels WHERE budget_id = ?').run(both.id)
    sqlite.prepare('INSERT INTO budget_labels (budget_id, label_id) VALUES (?, ?)').run(both.id, 'lab:work')
    sqlite.prepare('UPDATE budgets SET filter_json = ? WHERE id = ?').run(JSON.stringify({
      ...both.filter,
      date: { preset: 'custom', from: '2020-01-01', to: '2020-01-02' },
    }), both.id)
    const again = await loadAllBudgetProgress(october)
    const reread = again.active.find((item) => item.budget.id === both.id)!
    expect(reread.spentPaise).toBe(100)
    expect(reread.budget.categoryId).toBe('cat:food')
    expect(reread.budget.labels.map((label) => label.id)).toEqual(['lab:weekend'])
    expect(legacySpend(
      reread.window.from.toISOString(),
      reread.window.to.toISOString(),
      'cat:travel',
      ['lab:work'],
    )).toBe(80)
  })

  it('counts confirmed debits of unknown kind as spend, like Activity, but not unknown credits', async () => {
    const at = new Date(2026, 9, 16, 12).toISOString()
    const insert = sqlite.prepare(`INSERT INTO transactions
      (id, amount_paise, kind, direction, origin, received_at, created_at, updated_at, confirmed_at)
      VALUES (?, ?, ?, ?, 'sms', ?, ?, ?, ?)`)
    insert.run('spend', 100, 'spend', 'debit', at, at, at, at)
    insert.run('unknown-debit', 30, 'unknown', 'debit', at, at, at, at)
    insert.run('unknown-credit', 999, 'unknown', 'credit', at, at, at, at)
    await createBudget(budgetInput())
    const progress = await loadAllBudgetProgress(new Date(2026, 9, 16, 12))
    expect(progress.active[0]!.spentPaise).toBe(130)
  })
})
