/**
 * What Activity's data cards (#115) draw: the window a card reads, and the
 * numbers each card type makes of the rows in it. Pure.
 */
import { cardOption, type ActivityCard, type ActivityCardPeriod } from './activityCards'
import { activityTotals, type ActivityTotals } from './activityTotals'
import { localLastMonthRange, localYearRange, matchesFilter, type Filter } from './filter'
import { monthBucket, summarizeMonth, type MonthBucket } from './monthSummary'
import type { ManualTransaction } from './types'
import { countsAsSpend } from './txnKind'

export type CardWindow = { from: number; to: number }

/** `[from, to)` a card reads. `screen` is the range Activity is showing. */
export function cardWindow(
  period: ActivityCardPeriod,
  screen: CardWindow,
  now = new Date(),
): CardWindow {
  if (period === 'screen') return screen
  if (period === 'month') {
    const bucket = monthBucket(now)
    return { from: bucket.from.getTime(), to: bucket.to.getTime() }
  }
  const range = period === 'lastMonth' ? localLastMonthRange(now) : localYearRange(now)
  return { from: range.from.getTime(), to: range.to.getTime() }
}

/** The months a trend card draws: `count` of them, ending with the month `window` ends in. */
export function trendBuckets(window: CardWindow, count: number, now = new Date()): MonthBucket[] {
  // A window that runs into the future (this year) ends at the current month.
  const lastDay = new Date(Math.min(window.to - 1, now.getTime()))
  const buckets: MonthBucket[] = []
  for (let back = count - 1; back >= 0; back--) {
    buckets.push(monthBucket(new Date(lastDay.getFullYear(), lastDay.getMonth() - back, 1)))
  }
  return buckets
}

/** The rows a trend card needs loaded. */
export function trendWindow(window: CardWindow, count: number, now = new Date()): CardWindow {
  const buckets = trendBuckets(window, count, now)
  return { from: buckets[0]!.from.getTime(), to: buckets.at(-1)!.to.getTime() }
}

/** A list's filter without its own period: the card's window decides the dates. */
export function withoutListDate(filter: Filter): Filter {
  const { date: _date, ...rest } = filter
  return rest
}

/** Rows inside `window` that the list matches. No list keeps every row in the window. */
export function rowsForCard(
  rows: readonly ManualTransaction[],
  window: CardWindow,
  list: Filter | null,
): ManualTransaction[] {
  const filter = list ? withoutListDate(list) : null
  return rows.filter((row) => {
    const at = new Date(row.createdAt).getTime()
    if (!(at >= window.from && at < window.to)) return false
    return filter ? matchesFilter(row, filter) : true
  })
}

export type CashFlow = ActivityTotals & {
  /** Share of the wider bar each side fills, 0 to 1. */
  incomeShare: number
  spendShare: number
}

export function cashFlow(rows: readonly ManualTransaction[]): CashFlow {
  const totals = activityTotals(rows)
  const top = Math.max(totals.income, totals.spend)
  return {
    ...totals,
    incomeShare: top > 0 ? totals.income / top : 0,
    spendShare: top > 0 ? totals.spend / top : 0,
  }
}

export type BreakdownBy = 'category' | 'label' | 'account'

export type BreakdownPart = {
  name: string
  spendPaise: number
  /** True for spend with no category, label or account. */
  unknown: boolean
}

/** How many named parts a breakdown card lists before the rest fold into "Other". */
export const BREAKDOWN_PARTS = 4

const NO_NAME: Record<BreakdownBy, string> = {
  category: 'Unknown',
  label: 'No label',
  account: 'No account',
}

/**
 * Spend split by category, label or account, largest first, with the tail
 * folded into "Other". A row with two labels counts under both, so label parts
 * can add up to more than the spend.
 */
export function spendBreakdown(
  rows: readonly ManualTransaction[],
  by: BreakdownBy,
  limit = BREAKDOWN_PARTS,
): BreakdownPart[] {
  const parts = new Map<string, BreakdownPart>()
  const add = (name: string, paise: number, unknown: boolean) => {
    const key = unknown ? '\u0000' : name.trim().toLowerCase()
    const part = parts.get(key) ?? { name, spendPaise: 0, unknown }
    part.spendPaise += paise
    parts.set(key, part)
  }
  for (const row of rows) {
    if (!countsAsSpend(row)) continue
    if (by === 'label') {
      if (row.labels.length === 0) add(NO_NAME.label, row.amountPaise, true)
      for (const label of row.labels) add(label, row.amountPaise, false)
      continue
    }
    const name = (by === 'category' ? row.category : row.accountName).trim()
    add(name || NO_NAME[by], row.amountPaise, !name)
  }
  const sorted = [...parts.values()]
    .filter((part) => part.spendPaise > 0)
    .sort((a, b) => b.spendPaise - a.spendPaise || a.name.localeCompare(b.name))
  if (sorted.length <= limit + 1) return sorted
  const rest = sorted.slice(limit).reduce((sum, part) => sum + part.spendPaise, 0)
  // Not `unknown`: Other gets a colour of its own, apart from Unknown's grey.
  return [...sorted.slice(0, limit), { name: 'Other', spendPaise: rest, unknown: false }]
}

export type TrendPoint = { key: string; label: string; spendPaise: number; incomePaise: number }

/** Spend and income per month, oldest first. */
export function monthTrend(
  rows: readonly ManualTransaction[],
  buckets: readonly MonthBucket[],
  now = new Date(),
): TrendPoint[] {
  const all = rows as ManualTransaction[]
  return buckets.map((bucket) => {
    const summary = summarizeMonth(all, bucket, now)
    return {
      key: bucket.key,
      label: bucket.shortLabel,
      spendPaise: summary.spendPaise,
      incomePaise: summary.incomePaise,
    }
  })
}

/** The rows a card must have loaded, or null when it reads no transactions. */
export function cardLoadWindow(
  card: ActivityCard,
  screen: CardWindow,
  now = new Date(),
): CardWindow | null {
  if (card.type === 'trend') {
    return trendWindow(cardWindow(card.period, screen, now), trendMonths(card), now)
  }
  if (card.type === 'cashFlow' || card.type === 'breakdown' || card.type === 'list') {
    return cardWindow(card.period, screen, now)
  }
  return null
}

export function trendMonths(card: ActivityCard): number {
  const months = cardOption(card, 'months')
  return typeof months === 'number' ? months : 6
}

export function breakdownBy(card: ActivityCard): BreakdownBy {
  const by = cardOption(card, 'by')
  return by === 'label' || by === 'account' ? by : 'category'
}
