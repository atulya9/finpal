import type { BudgetRecord } from './db/budgets'
import {
  FILTER_VERSION,
  addLocalDays,
  budgetFilter,
  matchesFilter,
  resolveDateRange,
  startOfLocalDay,
  type Filter,
  type FilterDate,
  type IgnoreStatus,
} from './filter'
import type { ManualTransaction, TxPurpose } from './types'

export type { IgnoreStatus }
export type DatePreset = FilterDate['preset']

export { addLocalDays, startOfLocalDay }
export { localLastMonthRange, localYearRange } from './filter'

export type ActivityFilters = {
  /** Date, kinds, accounts, categories, labels, and ignored. Date is always set. */
  filter: Filter
  /** `YYYY-MM` after the month arrows move; screen state, only used when filter.date.preset is 'month'. */
  monthCursor: string | null
  /** Selected budgets; a row matches if it matches ANY selected budget's filter. */
  budgetIds: string[]
}

export function defaultFilters(_now = new Date()): ActivityFilters {
  return {
    filter: {
      version: FILTER_VERSION,
      date: { preset: 'month' },
    },
    monthCursor: null,
    budgetIds: [],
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

function presetOf(filters: ActivityFilters): DatePreset {
  return filters.filter.date?.preset ?? 'month'
}

/** Inclusive start, exclusive end — same shape as loadTransactions. */
export function filterRange(
  filters: ActivityFilters,
  now = new Date(),
): { from: Date; to: Date } {
  const date = filters.filter.date
  if (date && date.preset !== 'month') return resolveDateRange(date, now)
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
  if (presetOf(filters) === 'month' && filters.monthCursor) {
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
    presetOf(filters) === 'month' &&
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
  return {
    ...filters,
    monthCursor: null,
    filter: { ...filters.filter, date: { preset: 'month' } },
  }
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
  const preset = presetOf(filters)
  if (preset === 'month') {
    return monthCursorTitle(activeMonthCursor(filters, now))
  }
  if (preset === 'lastMonth') return 'Last month'
  if (preset === 'year') return String(now.getFullYear())
  const date = filters.filter.date
  if (date?.preset === 'custom') {
    const { from, to } = resolveDateRange(date, now)
    const end = addLocalDays(to, -1)
    if (from.getTime() === end.getTime()) return formatDay(from, now)
    return `${formatDay(from, now)} – ${formatDay(end, now)}`
  }
  return monthCursorTitle(activeMonthCursor(filters, now))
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
  const facet = filters.filter
  let n = 0
  if (presetOf(filters) !== 'month') n += 1
  if ((facet.categoryIds?.length ?? 0) > 0) n += 1
  if ((facet.labelIds?.length ?? 0) > 0) n += 1
  if (filters.budgetIds.length > 0) n += 1
  if ((facet.accountIds?.length ?? 0) > 0) n += 1
  if ((facet.kinds?.length ?? 0) > 0) n += 1
  if ((facet.ignored?.length ?? 0) === 1) n += 1
  return n
}

export function transactionMatchesBudget(
  item: ManualTransaction,
  budget: BudgetRecord,
): boolean {
  return matchesFilter(item, budgetFilter(budget))
}

/** Category, label, budget, account, and direction. Date is applied when loading. */
export function transactionMatchesFilters(
  item: ManualTransaction,
  filters: ActivityFilters,
  budgets: BudgetRecord[],
): boolean {
  if (!matchesFilter(item, withoutDate(filters.filter))) return false
  if (filters.budgetIds.length > 0) {
    const selected = budgets.filter((b) => filters.budgetIds.includes(b.id))
    const hit = selected.some((budget) =>
      transactionMatchesBudget(item, budget),
    )
    if (!hit) return false
  }
  return true
}

function withoutDate(filter: Filter): Filter {
  if (filter.date === undefined) return filter
  const next: Filter = { ...filter }
  delete next.date
  return next
}

/** Pinned Activity glance holds at most this many rows. */
export const ACTIVITY_BUDGET_SLOTS = 3

/**
 * Which budgets sit in the collapsed glance vs behind See all.
 * Collapsed never shows more than `slots` rows; pinned come first.
 * When not filling, only pinned budgets are eligible for those slots.
 */
export function budgetGlance<TActive, TInactive>(
  pinned: TActive[],
  unpinned: TActive[],
  inactive: TInactive[],
  fillCollapsed: boolean,
  slots = ACTIVITY_BUDGET_SLOTS,
): { active: TActive[]; inactive: TInactive[]; extra: boolean } {
  if (!fillCollapsed) {
    const active = pinned.slice(0, slots)
    return {
      active,
      inactive: [],
      extra: pinned.length > active.length || unpinned.length > 0 || inactive.length > 0,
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

/** Drop selected categories and labels that no longer exist, e.g. after a merge or delete. */
export function pruneMissingIds(
  filters: ActivityFilters,
  categoryIds: ReadonlySet<string>,
  labelIds: ReadonlySet<string>,
): ActivityFilters {
  const { categoryIds: cats, labelIds: labels } = filters.filter
  const keptCats = cats?.filter((id) => categoryIds.has(id))
  const keptLabels = labels?.filter((id) => labelIds.has(id))
  if (keptCats?.length === cats?.length && keptLabels?.length === labels?.length) return filters
  return {
    ...filters,
    filter: { ...filters.filter, categoryIds: keptCats, labelIds: keptLabels },
  }
}
