import {
  currentBudgetWindow,
  progressFromSpend,
  type BudgetWindow,
  type SpendProgress,
} from '../budgetProgress'
import type { BudgetRepeat } from './types'
import { getDb } from './client'
import { newId, nowIso } from './util'

/** Distinct swatches for budget bars. First unused color is the default. */
export const BUDGET_COLORS = [
  '#0369a1',
  '#0d9488',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#2563eb',
  '#059669',
  '#ca8a04',
  '#4f46e5',
  '#0891b2',
  '#dc2626',
  '#65a30d',
] as const

export type BudgetProgress = SpendProgress & {
  budget: BudgetRecord
  window: BudgetWindow
}

export type BudgetRecord = {
  id: string
  amountPaise: number
  repeat: BudgetRepeat
  startsAt: string
  endsAt: string | null
  color: string
  displayOrder: number | null
  categoryId: string | null
  categoryName: string | null
  categoryEmoji: string | null
}

export type BudgetInput = {
  amountPaise: number
  repeat: BudgetRepeat
  startsAt: string
  endsAt: string | null
  color: string
  displayOrder: number | null
  categoryId: string | null
}

type BudgetSqlRow = {
  id: string
  amount_paise: number
  repeat: string
  starts_at: string
  ends_at: string | null
  color: string
  display_order: number | null
  category_id: string | null
  category_name: string | null
  category_emoji: string | null
}

function parseRepeat(value: string): BudgetRepeat {
  if (value === 'monthly' || value === 'yearly' || value === 'none') {
    return value
  }
  return 'monthly'
}

function parseDisplayOrder(value: number | null): number | null {
  if (value === 1 || value === 2 || value === 3) return value
  return null
}

export function pickUnusedBudgetColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()))
  const free = BUDGET_COLORS.find((c) => !taken.has(c.toLowerCase()))
  return free ?? BUDGET_COLORS[used.length % BUDGET_COLORS.length]!
}

function toRecord(row: BudgetSqlRow): BudgetRecord {
  return {
    id: row.id,
    amountPaise: row.amount_paise,
    repeat: parseRepeat(row.repeat),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    color: row.color,
    displayOrder: parseDisplayOrder(row.display_order),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryEmoji: row.category_emoji,
  }
}

const SELECT_SQL = `
  SELECT b.id, b.amount_paise, b.repeat, b.starts_at, b.ends_at,
         b.color, b.display_order,
         b.category_id, c.name AS category_name, c.emoji AS category_emoji
  FROM budgets b
  LEFT JOIN categories c ON c.id = b.category_id
  ORDER BY
    CASE WHEN b.display_order IS NULL THEN 1 ELSE 0 END,
    b.display_order ASC,
    b.created_at DESC
`

export async function loadBudgetRecords(): Promise<BudgetRecord[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<BudgetSqlRow>(SELECT_SQL)
  return rows.map(toRecord)
}

/** Pinned Activity budgets (display_order 1–3) that have a live window. */
export async function loadDisplayedBudgetProgress(
  now = new Date(),
): Promise<BudgetProgress[]> {
  const records = await loadBudgetRecords()
  const shown = records
    .filter((b) => b.displayOrder !== null)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))

  const items: BudgetProgress[] = []
  for (const budget of shown) {
    const window = currentBudgetWindow(budget, now)
    if (!window) continue
    const spentPaise = await sumSpendInWindow(
      window.from.toISOString(),
      window.to.toISOString(),
      budget.categoryId,
    )
    items.push({
      budget,
      window,
      ...progressFromSpend(budget.amountPaise, spentPaise),
    })
  }
  return items
}

async function sumSpendInWindow(
  fromIso: string,
  toIso: string,
  categoryId: string | null,
): Promise<number> {
  const db = await getDb()
  const row = categoryId
    ? await db.getFirstAsync<{ spent: number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS spent
         FROM transactions
         WHERE ignored_at IS NULL
           AND direction = 'debit'
           AND received_at >= ?
           AND received_at < ?
           AND category_id = ?`,
        fromIso,
        toIso,
        categoryId,
      )
    : await db.getFirstAsync<{ spent: number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS spent
         FROM transactions
         WHERE ignored_at IS NULL
           AND direction = 'debit'
           AND received_at >= ?
           AND received_at < ?`,
        fromIso,
        toIso,
      )
  return Math.trunc(row?.spent ?? 0)
}

async function claimDisplayOrder(
  db: Awaited<ReturnType<typeof getDb>>,
  order: number | null,
  exceptId?: string,
): Promise<void> {
  if (order === null) return
  if (exceptId) {
    await db.runAsync(
      `UPDATE budgets SET display_order = NULL
       WHERE display_order = ? AND id != ?`,
      order,
      exceptId,
    )
  } else {
    await db.runAsync(
      'UPDATE budgets SET display_order = NULL WHERE display_order = ?',
      order,
    )
  }
}

export async function createBudget(
  input: BudgetInput,
): Promise<BudgetRecord[]> {
  const db = await getDb()
  const now = nowIso()
  const existing = await loadBudgetRecords()
  const color = input.color || pickUnusedBudgetColor(existing.map((b) => b.color))
  const displayOrder = parseDisplayOrder(input.displayOrder)
  await db.withExclusiveTransactionAsync(async (txn) => {
    await claimDisplayOrder(txn, displayOrder)
    await txn.runAsync(
      `INSERT INTO budgets
        (id, category_id, amount_paise, repeat, starts_at, ends_at,
         color, display_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      input.categoryId,
      input.amountPaise,
      input.repeat,
      input.startsAt,
      input.endsAt,
      color,
      displayOrder,
      now,
      now,
    )
  })
  return loadBudgetRecords()
}

export async function updateBudget(
  id: string,
  input: BudgetInput,
): Promise<BudgetRecord[]> {
  const db = await getDb()
  const now = nowIso()
  const displayOrder = parseDisplayOrder(input.displayOrder)
  await db.withExclusiveTransactionAsync(async (txn) => {
    await claimDisplayOrder(txn, displayOrder, id)
    await txn.runAsync(
      `UPDATE budgets
       SET category_id = ?, amount_paise = ?, repeat = ?,
           starts_at = ?, ends_at = ?, color = ?, display_order = ?,
           updated_at = ?
       WHERE id = ?`,
      input.categoryId,
      input.amountPaise,
      input.repeat,
      input.startsAt,
      input.endsAt,
      input.color,
      displayOrder,
      now,
      id,
    )
  })
  return loadBudgetRecords()
}

/** `ids` are the budgets to show, in order (max 3). Everyone else is hidden. */
export async function setBudgetDisplayOrder(
  ids: string[],
): Promise<BudgetRecord[]> {
  const top = ids.slice(0, 3)
  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('UPDATE budgets SET display_order = NULL')
    for (const [i, id] of top.entries()) {
      await txn.runAsync(
        'UPDATE budgets SET display_order = ?, updated_at = ? WHERE id = ?',
        i + 1,
        now,
        id,
      )
    }
  })
  return loadBudgetRecords()
}

export async function deleteBudget(id: string): Promise<BudgetRecord[]> {
  return deleteBudgets([id])
}

export async function deleteBudgets(ids: string[]): Promise<BudgetRecord[]> {
  if (ids.length === 0) return loadBudgetRecords()
  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const id of ids) {
      await txn.runAsync('DELETE FROM budgets WHERE id = ?', id)
    }
  })
  return loadBudgetRecords()
}
