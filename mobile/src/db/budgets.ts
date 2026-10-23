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
import type { AccountType, BudgetEvery } from './types'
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
  /** User title. Null shows the scope (categories, labels, accounts) instead. */
  name: string | null
  /** NULL when not pinned. Lower numbers come first. */
  pinOrder: number | null
  /** Stored scope. Category, account, and label fields below are derived from it. */
  filter: Filter
  /** Filter order. Ids whose category row is gone are skipped. */
  categories: { id: string; name: string; emoji: string | null }[]
  /** Filter order. Kept when the account row exists, including archived or merged. */
  accounts: BudgetAccount[]
  labels: BudgetLabel[]
}

export type BudgetAccount = {
  id: string
  name: string
  institution: string | null
  last4: string | null
  type: AccountType
  iconKey: string | null
  emoji: string | null
}

export type BudgetInput = BudgetSchedule & {
  /** Blank is stored as null. */
  name?: string | null
  amountPaise: number
  color: string
  categoryIds: string[]
  accountIds: string[]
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
  pin_order: number | null
  filter_json: string | null
  name: string | null
}

type Db = Awaited<ReturnType<typeof getDb>>

function cleanName(name: string | null | undefined): string | null {
  return name?.trim() || null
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

function parsePinOrder(value: number | null): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  return value
}

/** Pin a new budget after every budget that is already pinned. */

export function pickUnusedBudgetColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()))
  const free = BUDGET_COLORS.find((c) => !taken.has(c.toLowerCase()))
  return free ?? BUDGET_COLORS[used.length % BUDGET_COLORS.length]!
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

/** Replace category, label, and account facets. Every other facet stays. Empty lists omit the facet. */
function withScope(
  base: Filter,
  categoryIds: readonly string[],
  labelIds: readonly string[],
  accountIds: readonly string[],
): Filter {
  const next: Filter = { ...base }
  setIdFacet(next, 'categoryIds', categoryIds)
  setIdFacet(next, 'labelIds', labelIds)
  setIdFacet(next, 'accountIds', accountIds)
  return next
}

function setIdFacet(
  filter: Filter,
  key: 'categoryIds' | 'labelIds' | 'accountIds',
  ids: readonly string[],
): void {
  const next = uniqueIds(ids)
  if (next.length > 0) filter[key] = next
  else delete filter[key]
}

/** Filter order, first id wins. Rows that are not in `rows` are skipped. */
function inFilterOrder<T>(
  ids: readonly string[] | undefined,
  rows: Map<string, T>,
): ({ id: string } & T)[] {
  const out: ({ id: string } & T)[] = []
  const seen = new Set<string>()
  for (const id of ids ?? []) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    const row = rows.get(id)
    if (!row) continue
    out.push({ id, ...row })
  }
  return out
}

function withoutDate(filter: Filter): Filter {
  if (filter.date === undefined) return filter
  const next = { ...filter }
  delete next.date
  return next
}

const SELECT_SQL = `
  SELECT b.id, b.amount_paise, b.starts_at, b.ends_at, b.repeats, b.every,
         b.active_from, b.until_at, b.color, b.pin_order, b.filter_json, b.name
  FROM budgets b
  ORDER BY
    CASE WHEN b.pin_order IS NULL THEN 1 ELSE 0 END,
    b.pin_order ASC,
    b.created_at DESC
`

export async function loadBudgetRecords(): Promise<BudgetRecord[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<BudgetSqlRow>(SELECT_SQL)
  const loaded = rows.map((row) => ({ row, filter: readStoredFilter(row.filter_json) }))
  const categoryIds = [...new Set(loaded.flatMap((item) => item.filter.categoryIds ?? []))]
  const accountIds = [...new Set(loaded.flatMap((item) => item.filter.accountIds ?? []))]
  const labelIds = [...new Set(loaded.flatMap((item) => item.filter.labelIds ?? []))]
  const categories = await loadCategoriesByIds(db, categoryIds)
  const accounts = await loadAccountsByIds(db, accountIds)
  const labels = await loadLabelsByIds(db, labelIds)
  return loaded.map(({ row, filter }) => {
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
      name: row.name?.trim() || null,
      pinOrder: parsePinOrder(row.pin_order),
      filter,
      categories: inFilterOrder(filter.categoryIds, categories),
      accounts: inFilterOrder(filter.accountIds, accounts),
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

/** Includes archived and merged accounts. Missing ids are omitted by the caller. */
async function loadAccountsByIds(
  db: Db,
  ids: string[],
): Promise<Map<string, Omit<BudgetAccount, 'id'>>> {
  const map = new Map<string, Omit<BudgetAccount, 'id'>>()
  if (ids.length === 0) return map
  const placeholders = ids.map(() => '?').join(', ')
  const rows = await db.getAllAsync<{
    id: string
    name: string
    institution: string | null
    last4: string | null
    type: AccountType
    icon_key: string | null
    emoji: string | null
  }>(
    `SELECT id, name, institution, last4, type, icon_key, emoji FROM accounts WHERE id IN (${placeholders})`,
    ...ids,
  )
  for (const row of rows) {
    map.set(row.id, {
      name: row.name,
      institution: row.institution,
      last4: row.last4,
      type: row.type,
      iconKey: row.icon_key,
      emoji: row.emoji,
    })
  }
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

export async function createBudget(
  input: BudgetInput,
): Promise<BudgetRecord[]> {
  const db = await getDb()
  const now = nowIso()
  const existing = await loadBudgetRecords()
  const color = input.color || pickUnusedBudgetColor(existing.map((b) => b.color))
  const id = newId()
  const filter = withScope(
    spendFilter(),
    input.categoryIds,
    input.labelIds,
    input.accountIds,
  )
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      `INSERT INTO budgets
        (id, category_id, filter_json, amount_paise, starts_at, ends_at, repeats, every,
         active_from, until_at, color, name, display_order, pin_order, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL,
         (SELECT COALESCE(MAX(pin_order), -1) + 1 FROM budgets), ?, ?)`,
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
      cleanName(input.name),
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
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getFirstAsync<{ filter_json: string | null }>(
      'SELECT filter_json FROM budgets WHERE id = ?',
      id,
    )
    const filter = withScope(
      readStoredFilter(existing?.filter_json ?? null),
      input.categoryIds,
      input.labelIds,
      input.accountIds,
    )
    // pin_order stays as it is. display_order is legacy and left NULL.
    await txn.runAsync(
      `UPDATE budgets
       SET category_id = NULL, filter_json = ?, amount_paise = ?, starts_at = ?, ends_at = ?,
           repeats = ?, every = ?, active_from = ?, until_at = ?,
           color = ?, name = ?, display_order = NULL, updated_at = ?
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
      cleanName(input.name),
      now,
      id,
    )
    await txn.runAsync('DELETE FROM budget_labels WHERE budget_id = ?', id)
  })
  return loadBudgetRecords()
}

/** `pinnedIds` are the pinned budgets, in order. Everyone else is unpinned. */
export async function setBudgetPinOrder(
  pinnedIds: string[],
): Promise<BudgetRecord[]> {
  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('UPDATE budgets SET pin_order = NULL, display_order = NULL')
    for (const [i, id] of pinnedIds.entries()) {
      await txn.runAsync(
        'UPDATE budgets SET pin_order = ?, updated_at = ? WHERE id = ?',
        i,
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
