import {
  defaultFilters,
  filterRange,
  filtersForHistoryFacet,
  historyFacetResolves,
  monthCursorTitle,
  transactionMatchesFilters,
  type HistoryFacet,
  type HistoryFacetCatalogs,
} from './activityFilters'
import type { AccountType } from './db/types'
import { UNCATEGORIZED_ID } from './filter'
import { UNKNOWN_CATEGORY } from './monthSummary'
import { formatAccountShort } from './format'
import type { ManualTransaction } from './types'

/** Account fields `formatAccountShort` needs, plus the catalog id. */
export type MonthDetailAccount = {
  id: string
  name: string
  institution: string | null
  last4: string | null
  type?: AccountType | null
  iconKey?: string | null
}

export type MonthDetailCatalogs = {
  categories: readonly { id: string; name: string }[]
  labels: readonly { id: string; name: string }[]
  accounts: readonly MonthDetailAccount[]
}

const FALLBACK_NAME: Record<HistoryFacet['kind'], string> = {
  category: 'Category',
  label: 'Label',
  account: 'Account',
}

/**
 * Inclusive start, exclusive end. Same month window Activity loads for `YYYY-MM`.
 */
export function monthDetailRange(month: string): { from: Date; to: Date } {
  return filterRange({ ...defaultFilters(), monthCursor: month })
}

/** "October 2026". */
export function monthDetailBackLabel(month: string): string {
  return monthCursorTitle(month)
}

/** Catalog name for the facet. Accounts use `formatAccountShort`. */
export function monthDetailFacetName(facet: HistoryFacet, catalogs: MonthDetailCatalogs): string {
  if (facet.kind === 'category') {
    if (facet.id === UNCATEGORIZED_ID) return UNKNOWN_CATEGORY
    return trimmedName(catalogs.categories.find((item) => item.id === facet.id)?.name, 'category')
  }
  if (facet.kind === 'label') {
    return trimmedName(catalogs.labels.find((item) => item.id === facet.id)?.name, 'label')
  }
  const account = catalogs.accounts.find((item) => item.id === facet.id)
  if (!account) return FALLBACK_NAME.account
  return formatAccountShort(account).trim() || FALLBACK_NAME.account
}

/** "Food · October 2026". */
export function monthDetailTitle(name: string, month: string): string {
  return `${name} · ${monthDetailBackLabel(month)}`
}

/** "No transactions for Food in October." */
const KIND_NOUN: Record<HistoryFacet['kind'], string> = {
  category: 'category',
  label: 'label',
  account: 'account',
}

export function monthDetailUnavailableCopy(kind: HistoryFacet['kind']): string {
  return `This ${KIND_NOUN[kind]} isn't available any more.`
}

export function monthDetailEmptyCopy(name: string, month: string): string {
  const short = monthDetailBackLabel(month).replace(/ \d{4}$/, '')
  return `No transactions for ${name} in ${short}.`
}

/**
 * Rows Activity would show for this one facet: `filtersForHistoryFacet` plus
 * `transactionMatchesFilters`, newest first. A facet that no longer resolves
 * (deleted or merged) shows nothing rather than the whole month.
 */
export function monthDetailRows(
  rows: readonly ManualTransaction[],
  facet: HistoryFacet,
  catalogs: HistoryFacetCatalogs,
): ManualTransaction[] {
  if (!historyFacetResolves(facet, catalogs)) return []
  const filters = filtersForHistoryFacet(defaultFilters(), facet, catalogs)
  return rows
    .filter((item) => transactionMatchesFilters(item, filters, []))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

function trimmedName(name: string | undefined, kind: HistoryFacet['kind']): string {
  const trimmed = name?.trim() ?? ''
  return trimmed || FALLBACK_NAME[kind]
}
