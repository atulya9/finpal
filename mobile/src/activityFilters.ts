import { localMonthRange } from './db/util'
import { namesMatch } from './parseEntry'
import type { BudgetRecord } from './db/budgets'
import type { ManualTransaction, TxPurpose } from './types'
import { purposeOf } from './txnKind'

export type DatePreset = 'month' | 'lastMonth' | 'year' | 'custom'

export type IgnoreStatus = 'active' | 'ignored'

export type ActivityFilters = {
  datePreset: DatePreset
  /**
   * `YYYY-MM` when the month arrows have moved off the current month.
   * Null means the current local month. Ignored unless datePreset is `month`.
   */
  monthCursor: string | null
  /** Inclusive local start (used when datePreset is custom). */
  customFrom: Date
  /** Inclusive local end (used when datePreset is custom). */
  customTo: Date
  categoryNames: string[]
  labelNames: string[]
  budgetIds: string[]
  accountIds: string[]
  /** Empty means every purpose. */
  kinds: TxPurpose[]
  /** Empty means both active and ignored. */
  ignored: IgnoreStatus[]
}

export function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addLocalDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
}

export function localYearRange(now = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), 0, 1),
    to: new Date(now.getFullYear() + 1, 0, 1),
  }
}

export function localLastMonthRange(now = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
    to: new Date(now.getFullYear(), now.getMonth(), 1),
  }
}

export function defaultFilters(now = new Date()): ActivityFilters {
  const month = localMonthRange(now)
  return {
    datePreset: 'month',
    monthCursor: null,
    customFrom: month.from,
    customTo: addLocalDays(month.to, -1),
    categoryNames: [],
    labelNames: [],
    budgetIds: [],
    accountIds: [],
    kinds: [],
    ignored: [],
  }
}

export function normalizeCustomRange(
  from: Date,
  to: Date,
): { from: Date; to: Date } {
  const a = startOfLocalDay(from)
  const b = startOfLocalDay(to)
  if (b < a) return { from: b, to: a }
  return { from: a, to: b }
}

/** Inclusive start, exclusive end — same shape as loadTransactions. */
export function filterRange(
  filters: ActivityFilters,
  now = new Date(),
): { from: Date; to: Date } {
  if (filters.datePreset === 'year') return localYearRange(now)
  if (filters.datePreset === 'lastMonth') return localLastMonthRange(now)
  if (filters.datePreset === 'custom') {
    const { from, to } = normalizeCustomRange(
      filters.customFrom,
      filters.customTo,
    )
    return { from, to: addLocalDays(to, 1) }
  }
  return monthRangeFromCursor(activeMonthCursor(filters, now))
}

/** `YYYY-MM` for a local date. */
export function monthCursorKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function activeMonthCursor(
  filters: ActivityFilters,
  now = new Date(),
): string {
  if (filters.datePreset === 'month' && filters.monthCursor) {
    return filters.monthCursor
  }
  return monthCursorKey(now)
}

export function shiftMonthCursor(cursor: string, delta: number): string {
  const [year, month] = cursor.split('-').map(Number)
  return monthCursorKey(new Date(year!, (month ?? 1) - 1 + delta, 1))
}

export function isCurrentMonthCursor(cursor: string, now = new Date()): boolean {
  return cursor === monthCursorKey(now)
}

/** Activity is on this calendar month, not a past month or another duration. */
export function isCurrentMonthView(
  filters: ActivityFilters,
  now = new Date(),
): boolean {
  return (
    filters.datePreset === 'month' &&
    (filters.monthCursor == null ||
      isCurrentMonthCursor(filters.monthCursor, now))
  )
}

/** Drop a past month or another duration. Search and other facets stay. */
export function withCurrentMonth(
  filters: ActivityFilters,
  now = new Date(),
): ActivityFilters {
  if (isCurrentMonthView(filters, now)) return filters
  return { ...filters, datePreset: 'month', monthCursor: null }
}

function monthRangeFromCursor(cursor: string): { from: Date; to: Date } {
  const [year, month] = cursor.split('-').map(Number)
  const from = new Date(year!, (month ?? 1) - 1, 1)
  return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 1) }
}

export function monthCursorTitle(cursor: string): string {
  const { from } = monthRangeFromCursor(cursor)
  return from.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

export function rangeCaption(
  filters: ActivityFilters,
  now = new Date(),
): string {
  if (filters.datePreset === 'month') {
    return monthCursorTitle(activeMonthCursor(filters, now))
  }
  if (filters.datePreset === 'lastMonth') return 'Last month'
  if (filters.datePreset === 'year') return String(now.getFullYear())
  const { from, to } = normalizeCustomRange(
    filters.customFrom,
    filters.customTo,
  )
  if (from.getTime() === to.getTime()) return formatDay(from, now)
  return `${formatDay(from, now)} – ${formatDay(to, now)}`
}

function formatDay(d: Date, now: Date): string {
  const thisYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  })
}

export function hasActiveFilters(filters: ActivityFilters): boolean {
  return activeFilterCount(filters) > 0
}

/** One per dimension that is not the default. */
export function activeFilterCount(filters: ActivityFilters): number {
  let n = 0
  if (filters.datePreset !== 'month') n += 1
  if (filters.categoryNames.length > 0) n += 1
  if (filters.labelNames.length > 0) n += 1
  if (filters.budgetIds.length > 0) n += 1
  if (filters.accountIds.length > 0) n += 1
  if (filters.kinds.length > 0) n += 1
  if (filters.ignored.length === 1) n += 1
  return n
}

export function transactionMatchesBudget(
  item: ManualTransaction,
  budget: BudgetRecord,
): boolean {
  if (item.confirmed === false || item.ignored) return false
  if (purposeOf(item) !== 'spend') return false
  if (
    budget.categoryName &&
    !namesMatch(item.category, budget.categoryName)
  ) {
    return false
  }
  if (budget.labels.length > 0) {
    const wanted = budget.labels.map((l) => l.name)
    const hit = item.labels.some((name) =>
      wanted.some((w) => namesMatch(name, w)),
    )
    if (!hit) return false
  }
  return true
}

/** Category, label, budget, account, and direction. Date is applied when loading. */
export function transactionMatchesFilters(
  item: ManualTransaction,
  filters: ActivityFilters,
  budgets: BudgetRecord[],
): boolean {
  if (filters.kinds.length > 0) {
    if (!filters.kinds.includes(purposeOf(item))) return false
  }
  if (filters.ignored.length === 1) {
    const wantIgnored = filters.ignored[0] === 'ignored'
    if (item.ignored !== wantIgnored) return false
  }
  if (filters.accountIds.length > 0) {
    const hit =
      (item.accountId != null && filters.accountIds.includes(item.accountId)) ||
      (item.counterpartyAccountId != null &&
        filters.accountIds.includes(item.counterpartyAccountId))
    if (!hit) return false
  }
  if (filters.categoryNames.length > 0) {
    const hit = filters.categoryNames.some((name) =>
      namesMatch(item.category, name),
    )
    if (!hit) return false
  }
  if (filters.labelNames.length > 0) {
    const hit = item.labels.some((name) =>
      filters.labelNames.some((wanted) => namesMatch(name, wanted)),
    )
    if (!hit) return false
  }
  if (filters.budgetIds.length > 0) {
    const selected = budgets.filter((b) => filters.budgetIds.includes(b.id))
    const hit = selected.some((budget) =>
      transactionMatchesBudget(item, budget),
    )
    if (!hit) return false
  }
  return true
}

/** Pinned Activity glance holds at most this many rows. */
export const ACTIVITY_BUDGET_SLOTS = 3

/** Which budgets sit in the collapsed glance vs behind See all. */
export function budgetGlance<TActive, TInactive>(
  pinned: TActive[],
  unpinned: TActive[],
  inactive: TInactive[],
  fillCollapsed: boolean,
  slots = ACTIVITY_BUDGET_SLOTS,
): { active: TActive[]; inactive: TInactive[]; extra: boolean } {
  if (!fillCollapsed) {
    return {
      active: pinned,
      inactive: [],
      extra: unpinned.length > 0 || inactive.length > 0,
    }
  }
  const active = [...pinned, ...unpinned].slice(0, slots)
  const leftover = slots - active.length
  const shownInactive = leftover > 0 ? inactive.slice(0, leftover) : []
  return {
    active,
    inactive: shownInactive,
    extra:
      pinned.length + unpinned.length > active.length ||
      inactive.length > shownInactive.length,
  }
}

export function toggleString(list: string[], value: string): string[] {
  if (list.includes(value)) return list.filter((item) => item !== value)
  return [...list, value]
}

export function togglePurpose(
  list: TxPurpose[],
  value: TxPurpose,
): TxPurpose[] {
  if (list.includes(value)) return list.filter((item) => item !== value)
  return [...list, value]
}

export function toggleIgnoreStatus(
  list: IgnoreStatus[],
  value: IgnoreStatus,
): IgnoreStatus[] {
  if (list.includes(value)) return list.filter((item) => item !== value)
  return [...list, value]
}
