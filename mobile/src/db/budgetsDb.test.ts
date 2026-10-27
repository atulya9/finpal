/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBudget,
  loadAllBudgetProgress,
  loadBudgetRecords,
  setBudgetPinOrder,
  updateBudget,
  type BudgetInput,
} from './budgets'
import { CURRENT_SCHEMA_SQL } from './schema'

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

function budgetInput(): BudgetInput {
  return {
    amountPaise: 50_000,
    color: '#0369a1',
    categoryIds: [],
    accountIds: [],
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
  sqlite.exec(CURRENT_SCHEMA_SQL)
  state.db = adapter()
})

afterEach(() => sqlite.close())

describe('historical budget progress', () => {
  const october = new Date(2026, 9, 16)
  const september = new Date(2026, 8, 1)

  function spend(
    id: string,
    amount: number,
    date: Date,
    kind = 'spend',
    confirmed = true,
    ignored = false,
  ) {
    const at = date.toISOString()
    sqlite
      .prepare(
        `INSERT INTO transactions
      (id, amount_paise, kind, direction, origin, received_at, created_at, updated_at, confirmed_at, ignored_at)
      VALUES (?, ?, ?, 'debit', 'manual', ?, ?, ?, ?, ?)`,
      )
      .run(id, amount, kind, at, at, at, confirmed ? at : null, ignored ? at : null)
  }

  it('switches September and October spend, balance and captions without mixing months', async () => {
    await createBudget({
      ...budgetInput(),
      amountPaise: 10_000_000,
      startsAt: new Date(2026, 9, 1).toISOString(),
      endsAt: new Date(2026, 9, 31).toISOString(),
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
    expect(current.active[0]).toMatchObject({
      spentPaise: 16_425_500,
      remainingPaise: -6_425_500,
      over: true,
      window: { label: 'This month' },
    })
    const past = await loadAllBudgetProgress(october, september)
    expect(past.active[0]).toMatchObject({
      spentPaise: 9_000_000,
      remainingPaise: 1_000_000,
      over: false,
      window: { label: 'Sept 2026', from: september, to: new Date(2026, 9, 1) },
    })
    expect((await loadAllBudgetProgress(october)).active[0]).toMatchObject({
      spentPaise: 16_425_500,
      over: true,
    })

    sqlite.prepare("DELETE FROM transactions WHERE id='september-start'").run()
    expect((await loadAllBudgetProgress(october, september)).active[0]).toMatchObject({
      spentPaise: 3_000_000,
      remainingPaise: 7_000_000,
    })
  })

  it('applies recurring budgets to September while respecting one-off dates', async () => {
    const pastBudget = (
      await createBudget({
        ...budgetInput(),
        repeats: false,
        every: 'span',
        startsAt: september.toISOString(),
        endsAt: new Date(2026, 8, 30).toISOString(),
      })
    )[0]!
    await createBudget(budgetInput())
    const octoberOnly = (
      await createBudget({ ...budgetInput(), repeats: false, every: 'span' })
    ).find((budget) => !budget.repeats && budget.id !== pastBudget.id)!
    const current = await loadAllBudgetProgress(october)
    expect(current.inactive.map((budget) => budget.id)).toContain(pastBudget.id)
    const past = await loadAllBudgetProgress(october, september)
    expect(past.active.map((item) => item.budget.id)).toContain(pastBudget.id)
    expect(past.active).toHaveLength(2)
    expect(past.inactive.map((budget) => budget.id)).toEqual([octoberOnly.id])
  })

  it('keeps a yearly budget cumulative only through the selected month', async () => {
    await createBudget({
      ...budgetInput(),
      every: 'year',
      startsAt: new Date(2026, 0, 1).toISOString(),
      endsAt: new Date(2026, 11, 31).toISOString(),
    })
    spend('january', 10_000, new Date(2026, 0, 10))
    spend('september', 20_000, september)
    spend('october', 40_000, october)
    expect((await loadAllBudgetProgress(october, september)).active[0]).toMatchObject({
      spentPaise: 30_000,
      window: { from: new Date(2026, 0, 1), to: new Date(2026, 9, 1) },
    })
  })
})

describe('createBudget pin', () => {
  it('pins each new budget at the end of the pinned list', async () => {
    const first = await createBudget(budgetInput())
    expect(first.map((budget) => budget.pinOrder)).toEqual([0])

    const second = await createBudget(budgetInput())
    expect(second.map((budget) => budget.pinOrder)).toEqual([0, 1])

    const third = await createBudget(budgetInput())
    expect(third.map((budget) => budget.pinOrder)).toEqual([0, 1, 2])

    const fourth = await createBudget(budgetInput())
    expect(fourth.map((budget) => budget.pinOrder)).toEqual([0, 1, 2, 3])
    expect(sqlite.prepare('SELECT display_order FROM budgets').all()).toEqual([
      { display_order: null },
      { display_order: null },
      { display_order: null },
      { display_order: null },
    ])
  })

  it('pins a new budget after the ones still pinned, with no cap', async () => {
    let rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    const shown = rows.filter((budget) => budget.pinOrder !== null).slice(0, 2)
    rows = await setBudgetPinOrder(shown.map((budget) => budget.id))
    expect(
      rows.filter((budget) => budget.pinOrder !== null).map((budget) => budget.pinOrder),
    ).toEqual([0, 1])

    const before = new Set(rows.map((budget) => budget.id))
    rows = await createBudget(budgetInput())
    const created = rows.find((budget) => !before.has(budget.id))
    expect(created?.pinOrder).toBe(2)
    expect(rows.filter((budget) => budget.pinOrder !== null)).toHaveLength(3)
    expect(rows.map((budget) => budget.pinOrder)).toEqual([0, 1, 2, null, null])
  })

  it('pins every listed budget in order and clears the rest', async () => {
    let rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    const ids = [rows[3]!.id, rows[1]!.id, rows[0]!.id, rows[2]!.id]
    rows = await setBudgetPinOrder(ids)
    expect(rows.map((budget) => [budget.id, budget.pinOrder])).toEqual(
      ids.map((id, index) => [id, index]),
    )
    expect(sqlite.prepare('SELECT display_order FROM budgets').all()).toEqual([
      { display_order: null },
      { display_order: null },
      { display_order: null },
      { display_order: null },
    ])
  })

  it('does not change a pin when the budget is edited', async () => {
    let rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await setBudgetPinOrder([rows[0]!.id])
    const hidden = rows.find((budget) => budget.pinOrder === null)!
    const shown = rows.find((budget) => budget.pinOrder === 0)!
    rows = await updateBudget(hidden.id, { ...budgetInput(), amountPaise: 1_200 })
    expect(rows.find((budget) => budget.id === hidden.id)?.pinOrder).toBeNull()
    expect(rows.find((budget) => budget.id === shown.id)?.pinOrder).toBe(0)
    rows = await updateBudget(shown.id, { ...budgetInput(), amountPaise: 3_400 })
    expect(rows.find((budget) => budget.id === shown.id)).toMatchObject({
      pinOrder: 0,
      amountPaise: 3_400,
    })
    expect(rows.find((budget) => budget.id === hidden.id)?.pinOrder).toBeNull()
  })
})

describe('budget filters', () => {
  function insertCategory(id: string, name: string, emoji: string | null = null) {
    sqlite
      .prepare(
        `INSERT INTO categories (id, name, emoji, kind, created_at, updated_at)
      VALUES (?, ?, ?, 'spend', '2026-10-01', '2026-10-01')`,
      )
      .run(id, name, emoji)
  }

  function insertLabel(id: string, name: string, sortOrder: number) {
    sqlite
      .prepare(
        `INSERT INTO labels (id, name, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, '2026-10-01', '2026-10-01')`,
      )
      .run(id, name, sortOrder)
  }

  function insertAccount(
    id: string,
    name: string,
    options: { archived?: boolean; mergedInto?: string } = {},
  ) {
    sqlite
      .prepare(
        `INSERT INTO accounts
      (id, name, type, archived_at, merged_into_id, created_at, updated_at)
      VALUES (?, ?, 'bank', ?, ?, '2026-10-01', '2026-10-01')`,
      )
      .run(id, name, options.archived ? '2026-10-01' : null, options.mergedInto ?? null)
  }

  it('stores scope in filter_json and derives the category and labels from it', async () => {
    insertCategory('cat:food', 'food', '🍽️')
    insertCategory('cat:travel', 'travel', '🚕')
    insertLabel('lab:work', 'work', 0)
    insertLabel('lab:weekend', 'weekend', 1)

    const created = await createBudget({
      ...budgetInput(),
      categoryIds: ['cat:food'],
      labelIds: ['lab:weekend', 'lab:weekend', ''],
    })
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      categories: [{ id: 'cat:food', name: 'food', emoji: '🍽️' }],
      accounts: [],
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
    expect(created[0]!.filter.accountIds).toBeUndefined()
    expect(sqlite.prepare('SELECT category_id FROM budgets').get()).toEqual({ category_id: null })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM budget_labels').get()).toEqual({ n: 0 })

    const labeled = (
      await createBudget({
        ...budgetInput(),
        labelIds: ['lab:weekend', 'lab:work'],
      })
    ).find((budget) => budget.labels.length === 2)
    expect(labeled?.labels.map((label) => label.id)).toEqual(['lab:work', 'lab:weekend'])

    const id = created[0]!.id
    sqlite.prepare('UPDATE budgets SET filter_json = ? WHERE id = ?').run(
      JSON.stringify({
        ...created[0]!.filter,
        merchants: [{ op: 'contains', value: 'swiggy' }],
        amount: { minPaise: 100 },
      }),
      id,
    )
    await updateBudget(id, { ...budgetInput(), categoryIds: ['cat:travel'], labelIds: [] })
    const stored = JSON.parse(
      (
        sqlite.prepare('SELECT filter_json, category_id FROM budgets WHERE id = ?').get(id) as {
          filter_json: string
          category_id: string | null
        }
      ).filter_json,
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
    expect(stored.accountIds).toBeUndefined()
    expect(
      (
        sqlite.prepare('SELECT category_id FROM budgets WHERE id = ?').get(id) as {
          category_id: string | null
        }
      ).category_id,
    ).toBeNull()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM budget_labels').get()).toEqual({ n: 0 })

    sqlite
      .prepare("UPDATE budgets SET filter_json = 'nope', category_id = 'cat:food' WHERE id = ?")
      .run(id)
    const fallback = (await loadBudgetRecords()).find((budget) => budget.id === id)
    expect(fallback?.filter).toEqual({
      version: 1,
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
    })
    expect(fallback?.categories).toEqual([])
    expect(fallback?.accounts).toEqual([])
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
      options: {
        kind?: string
        confirmed?: boolean
        ignored?: boolean
        categoryId?: string
        labelIds?: string[]
      } = {},
    ) {
      const at = date.toISOString()
      sqlite
        .prepare(
          `INSERT INTO transactions
        (id, amount_paise, kind, direction, origin, received_at, created_at, updated_at, category_id, confirmed_at, ignored_at)
        VALUES (?, ?, ?, 'debit', 'manual', ?, ?, ?, ?, ?, ?)`,
        )
        .run(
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
        sqlite
          .prepare('INSERT INTO transaction_labels (transaction_id, label_id) VALUES (?, ?)')
          .run(id, labelId)
      }
    }

    // Copy of the spend query budgets used before filter_json.
    function legacySpend(
      fromIso: string,
      toIso: string,
      categoryId: string | null,
      labelIds: string[],
    ) {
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
      const row = sqlite
        .prepare(
          `SELECT COALESCE(SUM(amount_paise), 0) AS spent FROM transactions WHERE ${conds.join(' AND ')}`,
        )
        .get(...params) as { spent: number }
      return Math.trunc(row.spent)
    }

    spend('food-weekend', 100, october, { categoryId: 'cat:food', labelIds: ['lab:weekend'] })
    spend('food-only', 200, october, { categoryId: 'cat:food' })
    spend('weekend-only', 40, october, { labelIds: ['lab:weekend'] })
    spend('travel', 80, october, { categoryId: 'cat:travel', labelIds: ['lab:work'] })
    spend('income', 999, october, {
      kind: 'income',
      categoryId: 'cat:food',
      labelIds: ['lab:weekend'],
    })
    spend('transfer', 999, october, {
      kind: 'transfer',
      categoryId: 'cat:food',
      labelIds: ['lab:weekend'],
    })
    spend('review', 999, october, {
      confirmed: false,
      categoryId: 'cat:food',
      labelIds: ['lab:weekend'],
    })
    spend('ignored', 999, october, {
      ignored: true,
      categoryId: 'cat:food',
      labelIds: ['lab:weekend'],
    })
    spend('september', 999, september, { categoryId: 'cat:food', labelIds: ['lab:weekend'] })

    await createBudget(budgetInput())
    await createBudget({ ...budgetInput(), categoryIds: ['cat:food'] })
    await createBudget({ ...budgetInput(), labelIds: ['lab:weekend'] })
    const both = (
      await createBudget({
        ...budgetInput(),
        categoryIds: ['cat:food'],
        labelIds: ['lab:weekend'],
      })
    ).find(
      (budget) =>
        budget.categories.length === 1 &&
        budget.categories[0]?.id === 'cat:food' &&
        budget.labels.length === 1,
    )!

    const progress = await loadAllBudgetProgress(october)
    expect(progress.active).toHaveLength(4)
    for (const item of progress.active) {
      expect(item.budget.categories.length).toBeLessThanOrEqual(1)
      expect(item.budget.accounts).toEqual([])
      expect(item.spentPaise).toBe(
        legacySpend(
          item.window.from.toISOString(),
          item.window.to.toISOString(),
          item.budget.categories[0]?.id ?? null,
          item.budget.labels.map((label) => label.id),
        ),
      )
    }
    const spent = (categoryId: string | null, labelId?: string) =>
      progress.active.find((item) => {
        const ids = item.budget.categories.map((category) => category.id)
        const categoryMatches =
          categoryId === null ? ids.length === 0 : ids.length === 1 && ids[0] === categoryId
        return (
          categoryMatches && item.budget.labels.map((label) => label.id).join() === (labelId ?? '')
        )
      })!.spentPaise
    expect(spent(null)).toBe(420)
    expect(spent('cat:food')).toBe(300)
    expect(spent(null, 'lab:weekend')).toBe(140)
    expect(spent('cat:food', 'lab:weekend')).toBe(100)

    // Legacy columns and a stored date must not change the windowed filter sum.
    sqlite.prepare('UPDATE budgets SET category_id = ? WHERE id = ?').run('cat:travel', both.id)
    sqlite.prepare('DELETE FROM budget_labels WHERE budget_id = ?').run(both.id)
    sqlite
      .prepare('INSERT INTO budget_labels (budget_id, label_id) VALUES (?, ?)')
      .run(both.id, 'lab:work')
    sqlite.prepare('UPDATE budgets SET filter_json = ? WHERE id = ?').run(
      JSON.stringify({
        ...both.filter,
        date: { preset: 'custom', from: '2020-01-01', to: '2020-01-02' },
      }),
      both.id,
    )
    const again = await loadAllBudgetProgress(october)
    const reread = again.active.find((item) => item.budget.id === both.id)!
    expect(reread.spentPaise).toBe(100)
    expect(reread.budget.categories).toEqual([{ id: 'cat:food', name: 'food', emoji: null }])
    expect(reread.budget.labels.map((label) => label.id)).toEqual(['lab:weekend'])
    expect(
      legacySpend(reread.window.from.toISOString(), reread.window.to.toISOString(), 'cat:travel', [
        'lab:work',
      ]),
    ).toBe(80)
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

  it('round-trips several categories and accounts, and keeps other facets', async () => {
    insertCategory('cat:rent', 'rent', '🏠')
    insertCategory('cat:bills', 'bills', '💡')
    insertCategory('cat:groceries', 'groceries', '🛒')
    insertLabel('lab:home', 'home', 0)
    insertAccount('acct:hdfc', 'HDFC')
    insertAccount('acct:cash', 'Cash')
    insertAccount('acct:old', 'Old card', { archived: true })
    insertAccount('acct:merged', 'Merged', { mergedInto: 'acct:hdfc' })

    const created = await createBudget({
      ...budgetInput(),
      categoryIds: ['cat:rent', 'cat:bills', 'cat:rent', ''],
      accountIds: ['acct:hdfc', 'acct:cash', 'acct:hdfc'],
      labelIds: ['lab:home'],
    })
    expect(created[0]).toMatchObject({
      categories: [
        { id: 'cat:rent', name: 'rent', emoji: '🏠' },
        { id: 'cat:bills', name: 'bills', emoji: '💡' },
      ],
      accounts: [
        expect.objectContaining({ id: 'acct:hdfc', name: 'HDFC' }),
        expect.objectContaining({ id: 'acct:cash', name: 'Cash' }),
      ],
      labels: [{ id: 'lab:home', name: 'home' }],
      filter: {
        version: 1,
        kinds: ['spend'],
        ignored: ['active'],
        review: ['confirmed'],
        categoryIds: ['cat:rent', 'cat:bills'],
        accountIds: ['acct:hdfc', 'acct:cash'],
        labelIds: ['lab:home'],
      },
    })

    const id = created[0]!.id
    sqlite.prepare('UPDATE budgets SET filter_json = ? WHERE id = ?').run(
      JSON.stringify({
        ...created[0]!.filter,
        merchants: [{ op: 'contains', value: 'swiggy' }],
        categoryIds: ['cat:rent', 'cat:missing', 'cat:groceries', 'cat:bills'],
        accountIds: ['acct:old', 'acct:gone', 'acct:merged', 'acct:hdfc'],
      }),
      id,
    )
    const loaded = (await loadBudgetRecords()).find((budget) => budget.id === id)!
    expect(loaded.categories).toEqual([
      { id: 'cat:rent', name: 'rent', emoji: '🏠' },
      { id: 'cat:groceries', name: 'groceries', emoji: '🛒' },
      { id: 'cat:bills', name: 'bills', emoji: '💡' },
    ])
    expect(loaded.accounts).toEqual([
      expect.objectContaining({ id: 'acct:old', name: 'Old card' }),
      expect.objectContaining({ id: 'acct:merged', name: 'Merged' }),
      expect.objectContaining({ id: 'acct:hdfc', name: 'HDFC' }),
    ])
    expect(loaded.filter.merchants).toEqual([{ op: 'contains', value: 'swiggy' }])

    await updateBudget(id, {
      ...budgetInput(),
      categoryIds: ['cat:rent'],
      accountIds: ['acct:cash'],
      labelIds: [],
    })
    const stored = JSON.parse(
      (
        sqlite.prepare('SELECT filter_json FROM budgets WHERE id = ?').get(id) as {
          filter_json: string
        }
      ).filter_json,
    )
    expect(stored.categoryIds).toEqual(['cat:rent'])
    expect(stored.accountIds).toEqual(['acct:cash'])
    expect(stored.labelIds).toBeUndefined()
    expect(stored.merchants).toEqual([{ op: 'contains', value: 'swiggy' }])
    expect(stored.kinds).toEqual(['spend'])

    await updateBudget(id, {
      ...budgetInput(),
      categoryIds: [],
      accountIds: [],
      labelIds: [],
    })
    const cleared = JSON.parse(
      (
        sqlite.prepare('SELECT filter_json FROM budgets WHERE id = ?').get(id) as {
          filter_json: string
        }
      ).filter_json,
    )
    expect(cleared.categoryIds).toBeUndefined()
    expect(cleared.accountIds).toBeUndefined()
    expect(cleared.labelIds).toBeUndefined()
    expect(cleared.merchants).toEqual([{ op: 'contains', value: 'swiggy' }])
    const overall = (await loadBudgetRecords()).find((budget) => budget.id === id)!
    expect(overall.categories).toEqual([])
    expect(overall.accounts).toEqual([])
  })

  it('counts spend only in the selected categories paid from the selected accounts', async () => {
    insertCategory('cat:rent', 'rent')
    insertCategory('cat:bills', 'bills')
    insertCategory('cat:food', 'food')
    insertAccount('acct:hdfc', 'HDFC')
    insertAccount('acct:cash', 'Cash')
    insertAccount('acct:card', 'Card')
    const october = new Date(2026, 9, 16, 12)

    function spend(
      id: string,
      amount: number,
      categoryId: string | null,
      accountId: string | null,
      options: { kind?: string; counterpartyId?: string; ignored?: boolean } = {},
    ) {
      const at = october.toISOString()
      sqlite
        .prepare(
          `INSERT INTO transactions
        (id, amount_paise, kind, direction, origin, received_at, created_at, updated_at,
         category_id, account_id, counterparty_account_id, confirmed_at, ignored_at)
        VALUES (?, ?, ?, 'debit', 'manual', ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          amount,
          options.kind ?? 'spend',
          at,
          at,
          at,
          categoryId,
          accountId,
          options.counterpartyId ?? null,
          at,
          options.ignored ? at : null,
        )
    }

    spend('rent-hdfc', 100, 'cat:rent', 'acct:hdfc')
    spend('bills-cash', 40, 'cat:bills', 'acct:cash')
    spend('food-hdfc', 70, 'cat:food', 'acct:hdfc')
    spend('rent-card', 50, 'cat:rent', 'acct:card')
    spend('rent-none', 30, 'cat:rent', null)
    spend('none-hdfc', 20, null, 'acct:hdfc')
    spend('transfer', 999, 'cat:rent', 'acct:hdfc', {
      kind: 'transfer',
      counterpartyId: 'acct:cash',
    })
    spend('ignored', 500, 'cat:rent', 'acct:hdfc', { ignored: true })

    await createBudget({
      ...budgetInput(),
      categoryIds: ['cat:rent', 'cat:bills'],
      accountIds: [],
    })
    await createBudget({
      ...budgetInput(),
      categoryIds: ['cat:rent', 'cat:bills'],
      accountIds: ['acct:hdfc', 'acct:cash'],
    })

    const progress = await loadAllBudgetProgress(october)
    const open = progress.active.find((item) => item.budget.accounts.length === 0)!
    const scoped = progress.active.find((item) => item.budget.accounts.length === 2)!
    expect(open.budget.categories.map((category) => category.id)).toEqual(['cat:rent', 'cat:bills'])
    expect(scoped.budget.accounts.map((account) => account.id)).toEqual(['acct:hdfc', 'acct:cash'])
    expect(open.spentPaise).toBe(220)
    expect(scoped.spentPaise).toBe(140)
  })
})

describe('budget pins', () => {
  it('pins each new budget after the last pin, even with gaps', async () => {
    let rows = await createBudget(budgetInput())
    rows = await createBudget(budgetInput())
    rows = await setBudgetPinOrder([rows[1]!.id, rows[0]!.id])
    sqlite.prepare('UPDATE budgets SET pin_order = 7 WHERE id = ?').run(rows[0]!.id)
    rows = await createBudget(budgetInput())
    expect(rows.map((budget) => budget.pinOrder).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
      1, 7, 8,
    ])
  })
})

describe('budget names', () => {
  it('stores a trimmed name, treats blank as none, and keeps it on edit', async () => {
    let rows = await createBudget({ ...budgetInput(), name: '  Needs  ' })
    expect(rows[0]!.name).toBe('Needs')
    rows = await updateBudget(rows[0]!.id, { ...budgetInput(), name: 'Wants', amountPaise: 2_000 })
    expect(rows[0]).toMatchObject({ name: 'Wants', amountPaise: 2_000 })
    rows = await updateBudget(rows[0]!.id, { ...budgetInput(), name: '   ' })
    expect(rows[0]!.name).toBeNull()
    rows = await createBudget(budgetInput())
    expect(rows.find((budget) => budget.name === null)).toBeTruthy()
  })
})
