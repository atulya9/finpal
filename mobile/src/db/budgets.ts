import { progressFromSpend, type SpendProgress } from '../budgetProgress'
import {
  currentBudgetWindow,
  monthBudgetWindow,
  type BudgetSchedule,
  type BudgetWindow,
} from '../budgetSchedule'
import { parseFilter } from '../filter/evaluate'
import { buildFilterSql } from '../filter/sql'
import { FILTER_VERSION, type Filter } from '../filter/types'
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
  /** Stored scope. Category and label fields below are derived from it for the editor. */
  filter: Filter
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
  filter_json: string | null
}

type Db = Awaited<ReturnType<typeof getDb>>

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

function spendFilter(): Filter {
  return {
    version: FILTER_VERSION,
    kinds: ['spend'],
    ignored: ['active'],
    review: ['confirmed'],
  }
}

function readStoredFilter(raw: string | null): Filter {
  if (raw) {
    try {
      const parsed = parseFilter(JSON.parse(raw))
      if (parsed) return parsed
    } catch {
      // Invalid JSON uses the same default as an empty overall budget.
    }
  }
  return spendFilter()
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const id of ids) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    next.push(id)
  }
  return next
}

/** Replace only the category and label facets. Every other facet stays. */
function withScope(base: Filter, categoryId: string | null, labelIds: readonly string[]): Filter {
  const next: Filter = { ...base }
  const labels = uniqueIds(labelIds)
  // The editor shows one category; keep any others while that one is unchanged.
  if (categoryId) {
    next.categoryIds = base.categoryIds?.[0] === categoryId ? [...base.categoryIds] : [categoryId]
  } else delete next.categoryIds
  if (labels.length > 0) next.labelIds = labels
  else delete next.labelIds
  return next
}

function withoutDate(filter: Filter): Filter {
  if (filter.date === undefined) return filter
  const next = { ...filter }
  delete next.date
  return next
}

const SELECT_SQL = `
  SELECT b.id, b.amount_paise, b.starts_at, b.ends_at, b.repeats, b.every,
         b.active_from, b.until_at, b.color, b.display_order, b.filter_json
  FROM budgets b
  ORDER BY
    CASE WHEN b.display_order IS NULL THEN 1 ELSE 0 END,
    b.display_order ASC,
    b.created_at DESC
`

export async function loadBudgetRecords(): Promise<BudgetRecord[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<BudgetSqlRow>(SELECT_SQL)
  const loaded = rows.map((row) => ({ row, filter: readStoredFilter(row.filter_json) }))
  const categoryIds = [...new Set(loaded.flatMap((item) => {
    const id = item.filter.categoryIds?.[0]
    return id ? [id] : []
  }))]
  const labelIds = [...new Set(loaded.flatMap((item) => item.filter.labelIds ?? []))]
  const categories = await loadCategoriesByIds(db, categoryIds)
  const labels = await loadLabelsByIds(db, labelIds)
  return loaded.map(({ row, filter }) => {
    const categoryId = filter.categoryIds?.[0] ?? null
    const category = categoryId ? categories.get(categoryId) : undefined
    const wanted = new Set(filter.labelIds ?? [])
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
      filter,
      categoryId,
      categoryName: category?.name ?? null,
      categoryEmoji: category?.emoji ?? null,
      labels: labels.filter((label) => wanted.has(label.id)),
    }
  })
}

async function loadCategoriesByIds(
  db: Db,
  ids: string[],
): Promise<Map<string, { name: string; emoji: string | null }>> {
  const map = new Map<string, { name: string; emoji: string | null }>()
  if (ids.length === 0) return map
  const placeholders = ids.map(() => '?').join(', ')
  const rows = await db.getAllAsync<{ id: string; name: string; emoji: string | null }>(
    `SELECT id, name, emoji FROM categories WHERE id IN (${placeholders})`,
    ...ids,
  )
  for (const row of rows) map.set(row.id, { name: row.name, emoji: row.emoji })
  return map
}

async function loadLabelsByIds(db: Db, ids: string[]): Promise<BudgetLabel[]> {
  if (ids.length === 0) return []
  const placeholders = ids.map(() => '?').join(', ')
  return db.getAllAsync<BudgetLabel>(
    `SELECT id, name FROM labels
     WHERE id IN (${placeholders})
     ORDER BY sort_order ASC, name ASC`,
    ...ids,
  )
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
      budget.filter,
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
  filter: Filter,
): Promise<number> {
  const db = await getDb()
  const { where, params } = buildFilterSql(withoutDate(filter))
  const row = await db.getFirstAsync<{ spent: number }>(
    `SELECT COALESCE(SUM(t.amount_paise), 0) AS spent
     FROM transactions t
     WHERE (${where}) AND t.received_at >= ? AND t.received_at < ?`,
    ...params,
    fromIso,
    toIso,
  )
  return Math.trunc(row?.spent ?? 0)
}

async function claimDisplayOrder(
  db: Db,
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
  const filter = withScope(spendFilter(), input.categoryId, input.labelIds)
  await db.withExclusiveTransactionAsync(async (txn) => {
    await claimDisplayOrder(txn, displayOrder)
    await txn.runAsync(
      `INSERT INTO budgets
        (id, category_id, filter_json, amount_paise, starts_at, ends_at, repeats, every,
         active_from, until_at, color, display_order, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      JSON.stringify(filter),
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
    const existing = await txn.getFirstAsync<{ filter_json: string | null }>(
      'SELECT filter_json FROM budgets WHERE id = ?',
      id,
    )
    const filter = withScope(
      readStoredFilter(existing?.filter_json ?? null),
      input.categoryId,
      input.labelIds,
    )
    await txn.runAsync(
      `UPDATE budgets
       SET category_id = NULL, filter_json = ?, amount_paise = ?, starts_at = ?, ends_at = ?,
           repeats = ?, every = ?, active_from = ?, until_at = ?,
           color = ?, display_order = ?, updated_at = ?
       WHERE id = ?`,
      JSON.stringify(filter),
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
    await txn.runAsync('DELETE FROM budget_labels WHERE budget_id = ?', id)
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
