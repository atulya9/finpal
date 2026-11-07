import type { AccountType } from './db/types'
import { forwardLimitCursor } from './monthSwipe'
import type { ManualTransaction } from './types'
import { countsAsIncome, countsAsSpend, countsAsTransfer, purposeOf } from './txnKind'

export const UNKNOWN_CATEGORY = 'Unknown'

export type MonthBucket = {
  key: string
  from: Date
  to: Date
  title: string
  shortLabel: string
}

export type CategorySpend = {
  name: string
  emoji: string | null
  spendPaise: number
  incomePaise: number
}

export type LabelSpend = {
  name: string
  spendPaise: number
  incomePaise: number
}

export type AccountSpend = {
  id: string | null
  name: string
  type: AccountType | null
  iconKey: string | null
  last4: string | null
  institution: string | null
  spendPaise: number
  incomePaise: number
}

export type MonthSummary = {
  bucket: MonthBucket
  spendPaise: number
  incomePaise: number
  netPaise: number
  transferredPaise: number
  txnCount: number
  dayCount: number
  dailySpendPaise: number
  uncategorizedSpendPaise: number
  categories: CategorySpend[]
  labels: LabelSpend[]
  accounts: AccountSpend[]
}

/** Local calendar year of a stored timestamp. Null when it is not a real date. */
export function calendarYear(iso: string): number | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const year = date.getFullYear()
  if (!Number.isInteger(year) || year <= 1900 || year >= 3000) return null
  return year
}

/** Unique local years, newest first. */
export function calendarYearsFromTimestamps(isos: readonly string[]): number[] {
  const years = new Set<number>()
  for (const iso of isos) {
    const year = calendarYear(iso)
    if (year != null) years.add(year)
  }
  return [...years].sort((a, b) => b - a)
}

export function monthKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function monthBucket(from: Date): MonthBucket {
  const start = new Date(from.getFullYear(), from.getMonth(), 1)
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1)
  return {
    key: monthKey(start),
    from: start,
    to,
    title: start.toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    }),
    shortLabel: start.toLocaleDateString('en-IN', { month: 'short' }),
  }
}

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

export function monthAbbr(monthIndex: number): string {
  return MONTH_ABBR[monthIndex] ?? ''
}

/** January through December, or through the current month when `year` is this year. */
/**
 * Months of `year` up to the current month, or up to `maxCursor` (`YYYY-MM`,
 * the latest month with a transaction) when that is later.
 */
export function yearBuckets(
  year: number,
  now = new Date(),
  maxCursor?: string | null,
): MonthBucket[] {
  const [limitYear, limitMonth] = forwardLimitCursor(now, maxCursor).split('-').map(Number)
  const lastMonth = year === limitYear ? limitMonth! - 1 : 11
  return monthsThrough(new Date(year, 0, 1), new Date(year, lastMonth, 1))
}

/** Years to offer in History, newest first: the ones with rows, plus this year. */
export function historyYears(found: readonly number[], currentYear: number): number[] {
  return [...new Set([currentYear, ...found])].sort((a, b) => b - a)
}

/** Inclusive first month through inclusive last month. */
export function monthsThrough(first: Date, last: Date): MonthBucket[] {
  const cursor = new Date(first.getFullYear(), first.getMonth(), 1)
  const end = new Date(last.getFullYear(), last.getMonth(), 1)
  const out: MonthBucket[] = []
  while (cursor.getTime() <= end.getTime()) {
    out.push(monthBucket(cursor))
    cursor.setMonth(cursor.getMonth() + 1)
  }
  return out
}

function inRange(iso: string, from: Date, to: Date): boolean {
  const t = new Date(iso).getTime()
  return t >= from.getTime() && t < to.getTime()
}

function daysCovered(from: Date, to: Date, now: Date): number {
  // Only the month `now` sits in is part-way through; a future month counts whole.
  const last =
    now.getTime() >= from.getTime() && now.getTime() < to.getTime()
      ? now
      : new Date(to.getTime() - 1)
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const end = new Date(last.getFullYear(), last.getMonth(), last.getDate())
  const ms = end.getTime() - start.getTime()
  return Math.max(1, Math.round(ms / 86_400_000) + 1)
}

export function buildMonthSummaries(txns: ManualTransaction[], now = new Date()): MonthSummary[] {
  const active = txns.filter((t) => t.confirmed !== false && !t.ignored)
  if (active.length === 0) return []

  let earliest = new Date(active[0]!.createdAt)
  for (const t of active) {
    const d = new Date(t.createdAt)
    if (d < earliest) earliest = d
  }

  const buckets = monthsThrough(earliest, now)
  return buckets.map((bucket) => summarizeMonth(active, bucket, now)).reverse()
}

export function summarizeMonth(
  txns: ManualTransaction[],
  bucket: MonthBucket,
  now = new Date(),
): MonthSummary {
  const inMonth = txns.filter(
    (t) => t.confirmed !== false && !t.ignored && inRange(t.createdAt, bucket.from, bucket.to),
  )

  let spendPaise = 0
  let incomePaise = 0
  let transferredPaise = 0
  let uncategorizedSpendPaise = 0
  const categories = new Map<string, CategorySpend>()
  const labels = new Map<string, LabelSpend>()
  const accounts = new Map<string, AccountSpend>()

  for (const t of inMonth) {
    if (countsAsSpend(t)) spendPaise += t.amountPaise
    else if (countsAsIncome(t)) incomePaise += t.amountPaise
    if (countsAsTransfer(t)) transferredPaise += t.amountPaise

    if (purposeOf(t) === 'spend' || purposeOf(t) === 'income') {
      addCategory(categories, t)
      if (countsAsSpend(t) && !t.category.trim()) {
        uncategorizedSpendPaise += t.amountPaise
      }
      for (const name of t.labels) addLabel(labels, name, t)
      addAccount(accounts, t)
    }
  }

  const dayCount = daysCovered(bucket.from, bucket.to, now)
  return {
    bucket,
    spendPaise,
    incomePaise,
    netPaise: incomePaise - spendPaise,
    transferredPaise,
    txnCount: inMonth.length,
    dayCount,
    dailySpendPaise: Math.round(spendPaise / dayCount),
    uncategorizedSpendPaise,
    categories: finalizeCategories(categories),
    labels: sortMoney(labels),
    accounts: sortMoney(accounts),
  }
}

function addCategory(map: Map<string, CategorySpend>, t: ManualTransaction): void {
  const name = t.category.trim() || UNKNOWN_CATEGORY
  const key = categoryKey(name)
  const row = map.get(key) ?? {
    name,
    emoji: t.categoryEmoji,
    spendPaise: 0,
    incomePaise: 0,
  }
  if (!row.emoji && t.categoryEmoji) row.emoji = t.categoryEmoji
  if (countsAsSpend(t)) row.spendPaise += t.amountPaise
  else if (countsAsIncome(t)) row.incomePaise += t.amountPaise
  map.set(key, row)
}

function addLabel(map: Map<string, LabelSpend>, name: string, t: ManualTransaction): void {
  const trimmed = name.trim()
  if (!trimmed) return
  const key = trimmed.toLocaleLowerCase()
  const row = map.get(key) ?? {
    name: trimmed,
    spendPaise: 0,
    incomePaise: 0,
  }
  if (countsAsSpend(t)) row.spendPaise += t.amountPaise
  else if (countsAsIncome(t)) row.incomePaise += t.amountPaise
  map.set(key, row)
}

function addAccount(map: Map<string, AccountSpend>, t: ManualTransaction): void {
  const key = t.accountId ?? '__none__'
  const row = map.get(key) ?? {
    id: t.accountId,
    name: t.accountId ? t.accountName : 'No account',
    type: t.accountType,
    iconKey: t.accountIconKey,
    last4: t.accountLast4,
    institution: t.accountInstitution,
    spendPaise: 0,
    incomePaise: 0,
  }
  if (countsAsSpend(t)) row.spendPaise += t.amountPaise
  else if (countsAsIncome(t)) row.incomePaise += t.amountPaise
  map.set(key, row)
}

function categoryKey(name: string): string {
  return name === UNKNOWN_CATEGORY ? 'unknown' : name.toLocaleLowerCase()
}

function finalizeCategories(map: Map<string, CategorySpend>): CategorySpend[] {
  if (!map.has('unknown')) {
    map.set('unknown', {
      name: UNKNOWN_CATEGORY,
      emoji: null,
      spendPaise: 0,
      incomePaise: 0,
    })
  }
  const unknown = map.get('unknown')!
  map.delete('unknown')
  return [...sortMoney(map), unknown]
}

function sortMoney<T extends { name: string; spendPaise: number; incomePaise: number }>(
  map: Map<string, T>,
): T[] {
  return [...map.values()].sort((a, b) => {
    const total = b.spendPaise + b.incomePaise - (a.spendPaise + a.incomePaise)
    if (total !== 0) return total
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  })
}
