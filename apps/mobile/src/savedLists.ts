/**
 * Smart lists (#255): a saved filter with a name. Pure helpers for the filter
 * sheet, the Lists screen and Activity. The rows are in `db/savedFilters.ts`.
 */
import { defaultFilters, type ActivityFilters } from './activityFilters'
import { FILTER_VERSION, UNCATEGORIZED_ID, type Filter } from './filter'
import { soleChoice } from './filter/types'
import { purposeLabel } from './txnKind'

export const LIST_NAME_MAX = 40

export type ListCatalogs = {
  categories: readonly { id: string; name: string }[]
  labels: readonly { id: string; name: string }[]
  accounts: readonly { id: string; name: string }[]
}

/**
 * The filter a list stores for Activity's current view. Budgets and a bill's
 * payments are screen state, not part of a filter, so they are left out. A
 * month the arrows moved to is saved as "this month": a list follows the
 * calendar rather than freezing on one month.
 */
export function listFilterFromActivity(filters: ActivityFilters): Filter {
  const { filter } = filters
  const next: Filter = { version: FILTER_VERSION, date: filter.date ?? { preset: 'month' } }
  if (filter.kinds?.length) next.kinds = [...filter.kinds]
  if (filter.accountIds?.length) next.accountIds = [...filter.accountIds]
  if (filter.categoryIds?.length) next.categoryIds = [...filter.categoryIds]
  if (filter.labelIds?.length) next.labelIds = [...filter.labelIds]
  if (filter.merchants?.length) next.merchants = filter.merchants.map((item) => ({ ...item }))
  if (filter.amount) next.amount = { ...filter.amount }
  if (filter.instruments?.length) next.instruments = [...filter.instruments]
  // Both choices picked constrain nothing, so a list keeps only a sole one.
  const ignored = soleChoice(filter.ignored)
  if (ignored) next.ignored = [ignored]
  const review = soleChoice(filter.review)
  if (review) next.review = [review]
  return next
}

/** True when the view narrows by something a list can store, beyond its period. */
export function canSaveAsList(filters: ActivityFilters): boolean {
  const filter = listFilterFromActivity(filters)
  return (
    Object.keys(filter).some((key) => key !== 'version' && key !== 'date') ||
    filter.date?.preset !== 'month'
  )
}

/** Activity's view for a list: its filter, on the current month when it has no other period. */
export function filtersForList(filter: Filter): ActivityFilters {
  const base = defaultFilters()
  return {
    ...base,
    filter: { ...filter, version: FILTER_VERSION, date: filter.date ?? base.filter.date },
  }
}

/** Same view, compared by what it filters, so the sheet can mark the list in use. */
export function sameListFilter(a: Filter, b: Filter): boolean {
  return canonical(a) === canonical(b)
}

function canonical(filter: Filter): string {
  const sorted = (values: readonly string[] | undefined) =>
    values && values.length > 0 ? [...values].sort() : null
  return JSON.stringify([
    filter.date ?? { preset: 'month' },
    sorted(filter.kinds),
    sorted(filter.accountIds),
    sorted(filter.categoryIds),
    sorted(filter.labelIds),
    filter.merchants?.length ? filter.merchants : null,
    filter.amount ?? null,
    sorted(filter.instruments),
    sorted(filter.ignored),
    sorted(filter.review),
  ])
}

/** What the filter sheet and summaries call rows with no category. */
export const UNCATEGORIZED_LABEL = 'Uncategorized'

/**
 * The list as Activity applies it: categories and labels no longer in the
 * catalogs dropped, as `pruneMissingIds` does on reload. Uncategorized stays.
 */
export function pruneListFilter(filter: Filter, catalogs: ListCatalogs): Filter {
  const keep = (ids: readonly string[] | undefined, rows: readonly { id: string }[]) => {
    if (!ids) return undefined
    const known = new Set(rows.map((row) => row.id))
    return ids.filter((id) => id === UNCATEGORIZED_ID || known.has(id))
  }
  return {
    ...filter,
    categoryIds: keep(filter.categoryIds, catalogs.categories),
    labelIds: keep(filter.labelIds, catalogs.labels),
  }
}

/** Shown when someone opens a list that can match nothing. */
export const LIST_MATCHES_NOTHING =
  "It points at a deleted category, label or account, so it matches nothing. Delete it in Customize → Lists, or save a new list from Activity's filters."

export type MissingListRefs = { categories: number; labels: number; accounts: number }

/** How many of the list's categories, labels and accounts are no longer in the catalogs. */
export function missingListRefs(filter: Filter, catalogs: ListCatalogs): MissingListRefs {
  const gone = (ids: readonly string[] | undefined, rows: readonly { id: string }[]): number => {
    if (!ids || ids.length === 0) return 0
    const known = new Set(rows.map((row) => row.id))
    return ids.filter((id) => id !== UNCATEGORIZED_ID && !known.has(id)).length
  }
  return {
    categories: gone(filter.categoryIds, catalogs.categories),
    labels: gone(filter.labelIds, catalogs.labels),
    accounts: gone(filter.accountIds, catalogs.accounts),
  }
}

/**
 * True when a facet has lost every id it had: a row can no longer match it, so
 * the list matches nothing. One survivor keeps the facet alive.
 */
export function listMatchesNothing(filter: Filter, catalogs: ListCatalogs): boolean {
  const missing = missingListRefs(filter, catalogs)
  return (
    (missing.categories > 0 && missing.categories === (filter.categoryIds?.length ?? 0)) ||
    (missing.labels > 0 && missing.labels === (filter.labelIds?.length ?? 0)) ||
    (missing.accounts > 0 && missing.accounts === (filter.accountIds?.length ?? 0))
  )
}

/** One line for a list that points at something deleted, or null when all of it is still there. */
export function missingListRefsNote(filter: Filter, catalogs: ListCatalogs): string | null {
  const missing = missingListRefs(filter, catalogs)
  const parts: string[] = []
  if (missing.categories > 0) {
    parts.push(missing.categories === 1 ? 'a deleted category' : 'deleted categories')
  }
  if (missing.labels > 0) parts.push(missing.labels === 1 ? 'a deleted label' : 'deleted labels')
  if (missing.accounts > 0) {
    parts.push(missing.accounts === 1 ? 'a deleted account' : 'deleted accounts')
  }
  if (parts.length === 0) return null
  const what =
    parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
  return listMatchesNothing(filter, catalogs)
    ? `Points at ${what}, so it matches nothing`
    : `Points at ${what}`
}

function periodLabel(filter: Filter): string {
  const date = filter.date
  if (!date || date.preset === 'month') return 'This month'
  if (date.preset === 'lastMonth') return 'Last month'
  if (date.preset === 'year') return 'This year'
  if (date.preset === 'taxYear') return `Tax year ${date.year}`
  if (date.preset === 'custom') {
    return date.from === date.to ? date.from : `${date.from} to ${date.to}`
  }
  return 'This month'
}

/** What a list filters by, e.g. `Food, Groceries · Expense · This year`. Deleted ids are skipped. */
export function listSummary(filter: Filter, catalogs: ListCatalogs): string {
  const names = (
    ids: readonly string[] | undefined,
    rows: readonly { id: string; name: string }[],
  ) => {
    const byId = new Map(rows.map((row) => [row.id, row.name]))
    return (ids ?? []).flatMap(
      (id) => byId.get(id) ?? (id === UNCATEGORIZED_ID ? UNCATEGORIZED_LABEL : []),
    )
  }
  const parts: string[] = []
  const facets = [
    ...names(filter.categoryIds, catalogs.categories),
    ...names(filter.labelIds, catalogs.labels),
    ...names(filter.accountIds, catalogs.accounts),
  ]
  if (facets.length > 0) parts.push(facets.join(', '))
  if (filter.kinds?.length) parts.push(filter.kinds.map(purposeLabel).join(', '))
  const status = soleChoice(filter.ignored)
  if (status) parts.push(status === 'ignored' ? 'Ignored' : 'Active')
  parts.push(periodLabel(filter))
  return parts.join(' · ')
}

/** A name fit to store: trimmed, single spaces, at most {@link LIST_NAME_MAX} characters. */
export function cleanListName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, LIST_NAME_MAX).trim()
}

/** Another list already has this name (ignoring case). `exceptId` is the one being renamed. */
export function listNameTaken(
  name: string,
  lists: readonly { id: string; name: string }[],
  exceptId?: string,
): boolean {
  const wanted = cleanListName(name).toLowerCase()
  return lists.some((list) => list.id !== exceptId && list.name.trim().toLowerCase() === wanted)
}
