import type { BudgetRecord } from './db/budgets'
import {
  FILTER_VERSION,
  UNCATEGORIZED_ID,
  addLocalDays,
  budgetFilter,
  matchesFilter,
  resolveDateRange,
  startOfLocalDay,
  type Filter,
  type FilterDate,
  type IgnoreStatus,
} from './filter'
import { UNKNOWN_CATEGORY } from './monthSummary'
import { cursorWithinLimit } from './monthSwipe'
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
  /** A recurring bill's payments, from its "Open in Activity". Screen state, never saved. */
  series?: SeriesFilter | null
}

/** The rows that pay one recurring bill, as matched when it was opened. */
export type SeriesFilter = { id: string; name: string; txnIds: string[] }

/** One history-month row that resolved to a catalog id. */
export type HistoryFacet = {
  kind: 'category' | 'label' | 'account'
  id: string
}

export type HistoryFacetCatalogs = {
  categories: readonly { id: string; name: string }[]
  labels: readonly { id: string; name: string }[]
  accounts: readonly { id: string }[]
}

/** A summary row before it has been checked against the catalogs. */
export type HistoryFacetRow =
  { kind: 'category' | 'label'; name: string } | { kind: 'account'; id: string | null }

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

function sameFacetName(a: string, b: string): boolean {
  return a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'accent' }) === 0
}

/**
 * Catalog facet for one history-month row, or null when it cannot be a real filter.
 * Category and label match a catalog name (trim, case-insensitive); the first hit wins.
 * The synthetic Unknown category opens the rows with no category (`UNCATEGORIZED_ID`),
 * unless a catalog category is also named Unknown (that row sums both).
 * An account is pressable only when its id is still in the catalog.
 */
export function historyFacetForRow(
  row: HistoryFacetRow,
  catalogs: HistoryFacetCatalogs,
): HistoryFacet | null {
  if (row.kind === 'account') {
    if (!row.id || !catalogs.accounts.some((account) => account.id === row.id)) return null
    return { kind: 'account', id: row.id }
  }
  if (row.kind === 'category' && sameFacetName(row.name, UNKNOWN_CATEGORY)) {
    // That row also sums a catalog category of the same name, which
    // Uncategorized would leave out, so it stays a plain row then.
    if (catalogs.categories.some((item) => sameFacetName(item.name, UNKNOWN_CATEGORY))) return null
    return { kind: 'category', id: UNCATEGORIZED_ID }
  }
  const name = row.name.trim()
  if (!name) return null
  const rows = row.kind === 'category' ? catalogs.categories : catalogs.labels
  const match = rows.find((item) => sameFacetName(item.name, name))
  if (!match) return null
  return { kind: row.kind, id: match.id }
}

/**
 * Filter state the sheet would apply for this one catalog id.
 * An unknown id returns `base` unchanged — never a broken filter.
 */
export function filtersForHistoryFacet(
  base: ActivityFilters,
  facet: HistoryFacet,
  catalogs: HistoryFacetCatalogs,
): ActivityFilters {
  const rows =
    facet.kind === 'category'
      ? catalogs.categories
      : facet.kind === 'label'
        ? catalogs.labels
        : catalogs.accounts
  if (!historyFacetResolves(facet, catalogs)) return base
  const key =
    facet.kind === 'category' ? 'categoryIds' : facet.kind === 'label' ? 'labelIds' : 'accountIds'
  return {
    ...base,
    filter: { ...base.filter, [key]: [facet.id] },
  }
}

/**
 * Clear every facet (categories, labels, accounts, kinds, status, budgets) but
 * keep the period the user is looking at. Search and review are screen state.
 */
export function clearedFilters(filters: ActivityFilters): ActivityFilters {
  const base = defaultFilters()
  return {
    ...base,
    monthCursor: filters.monthCursor,
    filter: { ...base.filter, date: filters.filter.date },
  }
}

/** The facet's id is still in its catalog (not deleted or merged away). No category always resolves. */
export function historyFacetResolves(facet: HistoryFacet, catalogs: HistoryFacetCatalogs): boolean {
  if (facet.kind === 'category' && facet.id === UNCATEGORIZED_ID) return true
  const rows =
    facet.kind === 'category'
      ? catalogs.categories
      : facet.kind === 'label'
        ? catalogs.labels
        : catalogs.accounts
  return Boolean(facet.id) && rows.some((row) => row.id === facet.id)
}

/**
 * A clean Activity view for one month and one facet: no other facets, kinds,
 * status or budgets. Search, review and selection are reset by the screen.
 */
export function filtersForOpenInActivity(
  month: string | null,
  facet: HistoryFacet,
  catalogs: HistoryFacetCatalogs,
): ActivityFilters {
  const base: ActivityFilters = { ...defaultFilters(), monthCursor: month }
  return filtersForHistoryFacet(base, facet, catalogs)
}

export function normalizeCustomRange(from: Date, to: Date): { from: Date; to: Date } {
  const a = startOfLocalDay(from)
  const b = startOfLocalDay(to)
  if (b < a) return { from: b, to: a }
  return { from: a, to: b }
}

function presetOf(filters: ActivityFilters): DatePreset {
  return filters.filter.date?.preset ?? 'month'
}

/** Inclusive start, exclusive end — same shape as loadTransactions. */
export function filterRange(filters: ActivityFilters, now = new Date()): { from: Date; to: Date } {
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

export function activeMonthCursor(filters: ActivityFilters, now = new Date()): string {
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
export function isCurrentMonthView(filters: ActivityFilters, now = new Date()): boolean {
  return (
    presetOf(filters) === 'month' &&
    (filters.monthCursor == null || isCurrentMonthCursor(filters.monthCursor, now))
  )
}

/**
 * Pull a month view back to the forward limit when the limit shrank below it
 * (the only later-month row was deleted or re-dated). Other views are untouched.
 */
export function withinForwardLimit(
  filters: ActivityFilters,
  maxCursor: string | null,
  now = new Date(),
): ActivityFilters {
  if (presetOf(filters) !== 'month' || !filters.monthCursor) return filters
  const cursor = cursorWithinLimit(filters.monthCursor, now, maxCursor)
  if (cursor === filters.monthCursor) return filters
  return { ...filters, monthCursor: isCurrentMonthCursor(cursor, now) ? null : cursor }
}

/** Drop a past month or another duration. Search and other facets stay. */
export function withCurrentMonth(filters: ActivityFilters, now = new Date()): ActivityFilters {
  if (isCurrentMonthView(filters, now)) return filters
  return {
    ...filters,
    monthCursor: null,
    filter: { ...filters.filter, date: { preset: 'month' } },
  }
}

/** Local month containing `cursor` (`YYYY-MM`). Inclusive start, exclusive end. */
export function monthRangeFromCursor(cursor: string): { from: Date; to: Date } {
  const [year, month] = cursor.split('-').map(Number)
  const from = new Date(year!, (month ?? 1) - 1, 1)
  return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 1) }
}

export function monthCursorTitle(cursor: string): string {
  const { from } = monthRangeFromCursor(cursor)
  return from.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

export function rangeCaption(filters: ActivityFilters, now = new Date()): string {
  const preset = presetOf(filters)
  if (preset === 'month') {
    return monthCursorTitle(activeMonthCursor(filters, now))
  }
  if (preset === 'lastMonth') return 'Last month'
  if (preset === 'year') return String(now.getFullYear())
  const date = filters.filter.date
  if (date?.preset === 'taxYear') return `Tax year ${date.year}`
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
  if (filters.series) n += 1
  if ((facet.accountIds?.length ?? 0) > 0) n += 1
  if ((facet.kinds?.length ?? 0) > 0) n += 1
  if ((facet.ignored?.length ?? 0) === 1) n += 1
  return n
}

export function transactionMatchesBudget(item: ManualTransaction, budget: BudgetRecord): boolean {
  return matchesFilter(item, budgetFilter(budget))
}

/** Category, label, budget, account, and direction. Date is applied when loading. */
export function transactionMatchesFilters(
  item: ManualTransaction,
  filters: ActivityFilters,
  budgets: BudgetRecord[],
): boolean {
  if (!matchesFilter(item, withoutDate(filters.filter))) return false
  if (filters.series && !filters.series.txnIds.includes(item.id)) return false
  if (filters.budgetIds.length > 0) {
    const selected = budgets.filter((b) => filters.budgetIds.includes(b.id))
    const hit = selected.some((budget) => transactionMatchesBudget(item, budget))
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
      pinned.length + unpinned.length > active.length || inactive.length > shownInactive.length,
  }
}

export function toggleString(list: string[], value: string): string[] {
  if (list.includes(value)) return list.filter((item) => item !== value)
  return [...list, value]
}

export function togglePurpose(list: TxPurpose[], value: TxPurpose): TxPurpose[] {
  if (list.includes(value)) return list.filter((item) => item !== value)
  return [...list, value]
}

export function toggleIgnoreStatus(list: IgnoreStatus[], value: IgnoreStatus): IgnoreStatus[] {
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
  const keptCats = cats?.filter((id) => id === UNCATEGORIZED_ID || categoryIds.has(id))
  const keptLabels = labels?.filter((id) => labelIds.has(id))
  if (keptCats?.length === cats?.length && keptLabels?.length === labels?.length) return filters
  return {
    ...filters,
    filter: { ...filters.filter, categoryIds: keptCats, labelIds: keptLabels },
  }
}
