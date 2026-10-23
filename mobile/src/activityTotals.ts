import type { ManualTransaction } from './types'
import { countsAsIncome, countsAsSpend, countsAsTransfer } from './txnKind'

/** Spend, income, moved, and net over the rows Activity's header describes. */
export type ActivityTotals = {
  spend: number
  income: number
  net: number
  transferred: number
}

/**
 * Sum the rows that narrow the header totals — filter facets and the search
 * are applied by the caller, and review rows are never passed in. The
 * `countsAs*` helpers already drop review and ignored rows wherever they are.
 */
export function activityTotals(
  rows: readonly ManualTransaction[],
): ActivityTotals {
  let spend = 0
  let income = 0
  let transferred = 0
  for (const row of rows) {
    if (countsAsSpend(row)) spend += row.amountPaise
    else if (countsAsIncome(row)) income += row.amountPaise
    if (countsAsTransfer(row)) transferred += row.amountPaise
  }
  return { spend, income, net: income - spend, transferred }
}

/** Two facet names fit on the line; a longer list collapses into "+ N more". */
const MAX_FACET_NAMES = 2

/**
 * One line naming what narrows the header totals, or null when they span the
 * whole period: `Food · HDFC`, `Search “swiggy”`, `Food + 2 more · Search “x”`.
 */
export function totalsCaption({
  facetNames,
  query,
  filtered = false,
}: {
  facetNames: readonly string[]
  query: string
  /** A facet is active even if none of its names resolved (e.g. a deleted account). */
  filtered?: boolean
}): string | null {
  const trimmed = query.trim()
  const named = [...new Set(facetNames.filter((name) => name.length > 0))]
  const parts: string[] = []
  if (named.length > MAX_FACET_NAMES) {
    parts.push(`${named[0]} + ${named.length - 1} more`)
  } else if (named.length > 0) {
    parts.push(named.join(' · '))
  } else if (filtered) {
    parts.push('Filtered')
  }
  if (trimmed) parts.push(`Search “${trimmed}”`)
  const caption = parts.join(' · ')
  return caption.length > 0 ? caption : null
}
