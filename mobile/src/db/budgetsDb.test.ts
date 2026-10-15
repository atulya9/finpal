/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBudget, setBudgetDisplayOrder, updateBudget, type BudgetInput } from './budgets'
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
