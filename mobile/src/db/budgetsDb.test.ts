/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBudget, loadAllBudgetProgress, setBudgetDisplayOrder, updateBudget, type BudgetInput } from './budgets'
import { SCHEMA_SQL } from './schema'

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
