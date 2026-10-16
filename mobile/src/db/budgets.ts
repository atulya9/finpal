import { progressFromSpend, type SpendProgress } from '../budgetProgress'
import {
  currentBudgetWindow,
  monthBudgetWindow,
  type BudgetSchedule,
  type BudgetWindow,
} from '../budgetSchedule'
import type { BudgetEvery } from './types'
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

export type BudgetLabel = {
  id: string
  name: string
}

export type BudgetRecord = BudgetSchedule & {
  id: string
  amountPaise: number
  color: string
  displayOrder: number | null
  categoryId: string | null
  categoryName: string | null
  categoryEmoji: string | null
  labels: BudgetLabel[]
}

export type BudgetInput = BudgetSchedule & {
  amountPaise: number
  color: string
  displayOrder: number | null
  categoryId: string | null
  labelIds: string[]
}

type BudgetSqlRow = {
  id: string
  amount_paise: number
  starts_at: string
  ends_at: string
  repeats: number | string | null
  every: string
  active_from: string | null
  until_at: string | null
  color: string
  display_order: number | null
  category_id: string | null
  category_name: string | null
  category_emoji: string | null
}

function parseEvery(value: string): BudgetEvery {
  if (value === 'week' || value === 'month' || value === 'year' || value === 'span') {
    return value
  }
  return 'span'
}

function parseRepeats(value: number | string | null): boolean {
  return value === 1 || value === '1'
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

/**
 * Glance slot for a budget that is about to be created.
 * The first budgets are shown. Once three exist, a new one stays off the glance
 * even when a display slot is free.
 */
export function displayOrderForNewBudget(
  existing: readonly { displayOrder: number | null }[],
): number | null {
  if (existing.length >= 3) return null
  const taken = new Set(existing.map((budget) => budget.displayOrder))
  if (!taken.has(1)) return 1
  if (!taken.has(2)) return 2
  return 3
}

function toRecord(row: BudgetSqlRow): BudgetRecord {
  return {
    id: row.id,
    amountPaise: row.amount_paise,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    repeats: parseRepeats(row.repeats),
    every: parseEvery(row.every),
    activeFrom: row.active_from,
    untilAt: row.until_at,
    color: row.color,
    displayOrder: parseDisplayOrder(row.display_order),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryEmoji: row.category_emoji,
    labels: [],
  }
}

const SELECT_SQL = `
  SELECT b.id, b.amount_paise, b.starts_at, b.ends_at, b.repeats, b.every,
         b.active_from, b.until_at, b.color, b.display_order,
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
  const records = rows.map(toRecord)
  const labelsByBudget = await loadLabelsForBudgets(records.map((b) => b.id))
  return records.map((b) => ({
    ...b,
    labels: labelsByBudget.get(b.id) ?? [],
  }))
}

async function loadLabelsForBudgets(
  ids: string[],
): Promise<Map<string, BudgetLabel[]>> {
  const map = new Map<string, BudgetLabel[]>()
  if (ids.length === 0) return map
  const db = await getDb()
  const placeholders = ids.map(() => '?').join(', ')
  const rows = await db.getAllAsync<{
    budget_id: string
    id: string
    name: string
  }>(
    `SELECT bl.budget_id, l.id, l.name
     FROM budget_labels bl
     JOIN labels l ON l.id = bl.label_id
     WHERE bl.budget_id IN (${placeholders})
     ORDER BY l.sort_order ASC, l.name ASC`,
    ...ids,
  )
  for (const row of rows) {
    const list = map.get(row.budget_id)
    const item = { id: row.id, name: row.name }
    if (list) list.push(item)
    else map.set(row.budget_id, [item])
  }
  return map
}

async function replaceBudgetLabels(
  db: Awaited<ReturnType<typeof getDb>>,
  budgetId: string,
  labelIds: string[],
): Promise<void> {
  await db.runAsync('DELETE FROM budget_labels WHERE budget_id = ?', budgetId)
  const seen = new Set<string>()
  for (const id of labelIds) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    await db.runAsync(
      `INSERT OR IGNORE INTO budget_labels (budget_id, label_id)
       VALUES (?, ?)`,
      budgetId,
      id,
    )
  }
}

async function progressFor(
  records: BudgetRecord[],
  now: Date,
  viewedMonth?: Date,
): Promise<BudgetProgress[]> {
  const items: BudgetProgress[] = []
  for (const budget of records) {
    const window = viewedMonth
      ? monthBudgetWindow(budget, viewedMonth, now)
      : currentBudgetWindow(budget, now)
    if (!window) continue
    const spentPaise = await sumSpendInWindow(
      window.from.toISOString(),
      window.to.toISOString(),
      budget.categoryId,
      budget.labels.map((l) => l.id),
    )
    items.push({
      budget,
      window,
      ...progressFromSpend(budget.amountPaise, spentPaise),
    })
  }
  return items
}

/** Every budget for its live window, or for the historical month being viewed. */
export async function loadAllBudgetProgress(
  now = new Date(),
  viewedMonth?: Date,
): Promise<{ active: BudgetProgress[]; inactive: BudgetRecord[] }> {
  const records = await loadBudgetRecords()
  const active = await progressFor(records, now, viewedMonth)
  const liveIds = new Set(active.map((item) => item.budget.id))
  return {
    active,
    inactive: records.filter((record) => !liveIds.has(record.id)),
  }
}

async function sumSpendInWindow(
  fromIso: string,
  toIso: string,
  categoryId: string | null,
  labelIds: string[],
): Promise<number> {
  const db = await getDb()
  const conds = [
    'ignored_at IS NULL',
    'confirmed_at IS NOT NULL',
    "kind = 'spend'",
    'received_at >= ?',
    'received_at < ?',
  ]
  const params: string[] = [fromIso, toIso]
  if (categoryId) {
    conds.push('category_id = ?')
    params.push(categoryId)
  }
  if (labelIds.length > 0) {
    const placeholders = labelIds.map(() => '?').join(', ')
    conds.push(
      `id IN (
        SELECT transaction_id FROM transaction_labels
        WHERE label_id IN (${placeholders})
      )`,
    )
    params.push(...labelIds)
  }
  const row = await db.getFirstAsync<{ spent: number }>(
    `SELECT COALESCE(SUM(amount_paise), 0) AS spent
     FROM transactions
     WHERE ${conds.join(' AND ')}`,
    ...params,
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
  const displayOrder = parseDisplayOrder(input.displayOrder) ?? displayOrderForNewBudget(existing)
  const id = newId()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await claimDisplayOrder(txn, displayOrder)
    await txn.runAsync(
      `INSERT INTO budgets
        (id, category_id, amount_paise, starts_at, ends_at, repeats, every,
         active_from, until_at, color, display_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.categoryId,
      input.amountPaise,
      input.startsAt,
      input.endsAt,
      input.repeats ? 1 : 0,
      input.every,
      input.activeFrom,
      input.untilAt,
      color,
      displayOrder,
      now,
      now,
    )
    await replaceBudgetLabels(txn, id, input.labelIds)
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
       SET category_id = ?, amount_paise = ?, starts_at = ?, ends_at = ?,
           repeats = ?, every = ?, active_from = ?, until_at = ?,
           color = ?, display_order = ?, updated_at = ?
       WHERE id = ?`,
      input.categoryId,
      input.amountPaise,
      input.startsAt,
      input.endsAt,
      input.repeats ? 1 : 0,
      input.every,
      input.activeFrom,
      input.untilAt,
      input.color,
      displayOrder,
      now,
      id,
    )
    await replaceBudgetLabels(txn, id, input.labelIds)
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
