import {
  addDays,
  daysBetween,
  daysInMonth,
  MONTHS,
  ordinal,
  periodDays,
  splitDay,
} from './schedule'
import type { Cadence, Cycle, CycleTxn, Day, RecurringSeries } from './types'

/**
 * Something about a tracked bill looks different from what Finpal was told. At most one is
 * shown at a time; "Keep as is" stores `key` so the same change never asks again.
 */
export type SeriesChange =
  | { kind: 'missed'; key: string; count: number; since: Day }
  | { kind: 'amount'; key: string; fromPaise: number; toPaise: number; since: Day }
  | {
      kind: 'date'
      key: string
      fromDate: number
      toDate: number
      latestPaidOn: Day
      /** Paid after the due day (across a month end too), not before it. */
      later?: boolean
    }
  | { kind: 'account'; key: string; fromAccountId: string; toAccountId: string; since: Day }
  | { kind: 'cadence'; key: string; cadence: Cadence; every: number; latestPaidOn: Day }
  | { kind: 'merchant'; key: string; merchantKey: string; name: string }

/** What the engine needs beyond cycles for the account, cadence and payee checks. */
export type ChangeContext = {
  /** Every row that pays the series (`seriesRows`), any age. */
  rows?: readonly CycleTxn[]
  /** Unmatched debits near missed due days, with a payee key and title. */
  nearby?: readonly (CycleTxn & { label: string })[]
}

/** Same amount means within this share (rounding, small fees). */
const SAME_AMOUNT = 0.02
/** A payment this many days off the due day, twice running, is a new date. */
const DATE_SHIFT = 4
/** Two payments on days within this of each other agree on the new date. */
const DATE_AGREE = 2
/** Matches the matcher: less than this share of the amount is part paid. */
const PAID_SHARE = 0.95

function close(a: number, b: number): boolean {
  const max = Math.max(a, b)
  return max > 0 && Math.abs(a - b) / max <= SAME_AMOUNT
}

function paidByRows(cycle: Cycle): boolean {
  return !cycle.marked && cycle.paidPaise > 0 && cycle.paidOn != null
}

/** Signed days from the due day's date of month to the paid day's, wrapping month ends. */
function dateShift(cycle: Cycle): number {
  const due = splitDay(cycle.dueOn)
  const paid = splitDay(cycle.paidOn!)
  const shift = paid.date - due.date
  const len = daysInMonth(paid.year, paid.month)
  if (shift > len / 2) return shift - len
  if (shift < -len / 2) return shift + len
  return shift
}

function missedChange(series: RecurringSeries, past: Cycle[], today: Day): SeriesChange | null {
  const [last, before] = [past[past.length - 1], past[past.length - 2]]
  if (!last || !before) return null
  if (last.status !== 'overdue' || before.status !== 'overdue') return null
  // The latest one must be well past: a payment can still come a few days late.
  const half = Math.max(1, Math.floor(periodDays(series) / 2))
  if (addDays(last.dueOn, half) >= today) return null
  let count = 0
  let since = last.dueOn
  for (let i = past.length - 1; i >= 0 && past[i]!.status === 'overdue'; i -= 1) {
    count += 1
    since = past[i]!.dueOn
  }
  return { kind: 'missed', key: `missed:${since}`, count, since }
}

function amountChange(series: RecurringSeries, paid: Cycle[]): SeriesChange | null {
  if (series.amountMode !== 'fixed' || series.amountPaise == null) return null
  const [last, before] = [paid[paid.length - 1], paid[paid.length - 2]]
  if (!last || !before) return null
  if (!close(last.paidPaise, before.paidPaise) || close(last.paidPaise, series.amountPaise)) {
    return null
  }
  let since = last.dueOn
  for (let i = paid.length - 1; i >= 0 && close(paid[i]!.paidPaise, last.paidPaise); i -= 1) {
    since = paid[i]!.dueOn
  }
  return {
    kind: 'amount',
    key: `amount:${last.paidPaise}`,
    fromPaise: series.amountPaise,
    toPaise: last.paidPaise,
    since,
  }
}

function dateChange(series: RecurringSeries, paid: Cycle[]): SeriesChange | null {
  if (series.cadence !== 'month') return null
  const [last, before] = [paid[paid.length - 1], paid[paid.length - 2]]
  if (!last || !before) return null
  const a = dateShift(last)
  const b = dateShift(before)
  if (Math.abs(a) < DATE_SHIFT || Math.abs(b) < DATE_SHIFT || Math.sign(a) !== Math.sign(b)) {
    return null
  }
  if (Math.abs(a - b) > DATE_AGREE) return null
  const fromDate = splitDay(series.startsOn).date
  const toDate = splitDay(last.paidOn!).date
  return {
    kind: 'date',
    key: `date:${toDate}`,
    fromDate,
    toDate,
    latestPaidOn: last.paidOn!,
    later: a > 0,
  }
}

/** Several payments a day or two apart are one payment (a split bill, or several SIPs). */
function paymentDays(rows: readonly CycleTxn[]): Day[] {
  const days = [...new Set(rows.filter((row) => row.counts).map((row) => row.day))].sort()
  const out: Day[] = []
  for (const day of days) {
    const last = out[out.length - 1]
    if (last && daysBetween(last, day) <= 3) out[out.length - 1] = day
    else out.push(day)
  }
  return out
}

/** Paid every three months or every year now, while the series says more often. */
function cadenceChange(series: RecurringSeries, rows: readonly CycleTxn[]): SeriesChange | null {
  const days = paymentDays(rows)
  if (days.length < 3) return null
  const gaps = days.slice(-3).map((day, i, list) => (i ? daysBetween(list[i - 1]!, day) : 0))
  const [, a, b] = gaps as [number, number, number]
  const fits = (low: number, high: number) => a >= low && a <= high && b >= low && b <= high
  const next = fits(84, 98)
    ? { cadence: 'month' as const, every: 3 }
    : fits(355, 375)
      ? { cadence: 'year' as const, every: 1 }
      : null
  if (!next) return null
  if (periodDays({ cadence: next.cadence, every: next.every }) <= periodDays(series) * 1.5)
    return null
  const latestPaidOn = days[days.length - 1]!
  return {
    kind: 'cadence',
    key: `cadence:${next.cadence}:${next.every}`,
    ...next,
    latestPaidOn,
  }
}

/** The last two payments came from one account, and earlier ones from another. */
function accountChange(
  series: RecurringSeries,
  paid: Cycle[],
  rows: readonly CycleTxn[],
): SeriesChange | null {
  if (series.accountId) return null
  const byId = new Map(rows.map((row) => [row.id, row]))
  const accountOf = (cycle: Cycle) => {
    const ids = new Set(cycle.txnIds.map((id) => byId.get(id)?.accountId ?? null))
    return ids.size === 1 ? [...ids][0]! : null
  }
  const accounts = paid.map(accountOf)
  const n = accounts.length
  if (n < 3) return null
  const to = accounts[n - 1]
  if (!to || accounts[n - 2] !== to) return null
  const before = accounts.slice(0, n - 2).filter((id): id is string => !!id)
  const from = before[before.length - 1]
  if (!from || from === to) return null
  let since = paid[n - 1]!.dueOn
  for (let i = n - 1; i >= 0 && accounts[i] === to; i -= 1) since = paid[i]!.dueOn
  return { kind: 'account', key: `account:${to}`, fromAccountId: from, toAccountId: to, since }
}

/**
 * Two missed cycles, and around both due days a payment of about the usual amount to one
 * other payee: the bank now names it differently (a gateway, a new UPI handle).
 */
function merchantChange(
  series: RecurringSeries,
  past: Cycle[],
  paid: Cycle[],
  nearby: readonly (CycleTxn & { label: string })[],
  today: Day,
): SeriesChange | null {
  // Leave out a latest cycle that can still be paid late, as missedChange does.
  const half = Math.max(1, Math.floor(periodDays(series) / 2))
  const settled = past.filter((cycle) => addDays(cycle.dueOn, half) < today)
  const missed = settled.slice(-2)
  if (missed.length < 2 || missed.some((cycle) => cycle.status !== 'overdue')) return null
  const usual =
    series.amountMode === 'fixed' && series.amountPaise
      ? series.amountPaise
      : (paid[paid.length - 1]?.paidPaise ?? null)
  if (!usual) return null
  const near = (row: CycleTxn, due: Day) =>
    Math.abs(daysBetween(due, row.day)) <= 5 &&
    row.counts &&
    row.direction === series.direction &&
    !!row.merchantKey &&
    row.merchantKey !== series.merchantKey &&
    Math.abs(row.amountPaise - usual) <= usual * 0.1
  const first = nearby.filter((row) => near(row, missed[0]!.dueOn))
  const second = nearby.filter((row) => near(row, missed[1]!.dueOn))
  const keys = [...new Set(second.map((row) => row.merchantKey!))].filter((key) =>
    first.some((row) => row.merchantKey === key),
  )
  if (keys.length !== 1) return null
  const row = second.find((item) => item.merchantKey === keys[0])!
  return {
    kind: 'merchant',
    key: `merchant:${keys[0]}`,
    merchantKey: keys[0]!,
    name: row.label || row.note || keys[0]!,
  }
}

/**
 * What changed about an active bill, judged on its past cycles (any order): two missed
 * cycles in a row, then two payments of a new amount, then two payments on a new day of
 * the month. Hand marks never count as payments. Changes the user kept are left out.
 */
export function seriesChange(
  series: RecurringSeries,
  cycles: readonly Cycle[],
  today: Day,
  context: ChangeContext = {},
): SeriesChange | null {
  if (series.status !== 'active') return null
  const past = cycles
    .filter((cycle) => cycle.dueOn < today)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  const paid = past.filter(paidByRows)
  // A new schedule or payee explains missed cycles, so they come first.
  for (const change of [
    cadenceChange(series, context.rows ?? []),
    merchantChange(series, past, paid, context.nearby ?? [], today),
    missedChange(series, past, today),
    amountChange(series, paid),
    accountChange(series, paid, context.rows ?? []),
    dateChange(series, paid),
  ]) {
    if (change && !series.keptChanges.includes(change.key)) return change
  }
  return null
}

/** Earlier cycles paid in full at `fromPaise` that a new amount would show as part paid. */
export function cyclesPaidAtOldAmount(
  cycles: readonly Cycle[],
  change: Extract<SeriesChange, { kind: 'amount' }>,
): Day[] {
  return cycles
    .filter(
      (cycle) =>
        cycle.dueOn < change.since &&
        paidByRows(cycle) &&
        cycle.paidPaise >= change.fromPaise * (1 - SAME_AMOUNT) &&
        cycle.paidPaise < change.toPaise * PAID_SHARE,
    )
    .map((cycle) => cycle.dueOn)
}

/**
 * Card copy and button labels. `formatAmount` is the app's rupee formatter; `accountName`
 * turns an account id into its short name.
 */
export function changeCopy(
  change: SeriesChange,
  formatAmount: (paise: number) => string,
  accountName: (id: string) => string = () => 'another account',
): { title: string; body: string; update: string } {
  if (change.kind === 'account') {
    const { year, month } = splitDay(change.since)
    return {
      title: `Now paid from ${accountName(change.toAccountId)}`,
      body: `Since ${MONTHS[month]} ${year}. Before: ${accountName(change.fromAccountId)}.`,
      update: 'Use this account',
    }
  }
  if (change.kind === 'cadence') {
    const label = change.cadence === 'year' ? 'yearly' : 'every three months'
    return {
      title: `Paid ${label} now`,
      body: `The last payments were ${change.cadence === 'year' ? 'a year' : 'three months'} apart.`,
      update: change.cadence === 'year' ? 'Make it yearly' : 'Make it quarterly',
    }
  }
  if (change.kind === 'merchant') {
    return {
      title: `Same bill as "${change.name}"?`,
      body: 'Paid about the same around two missed due dates.',
      update: 'Yes, same bill',
    }
  }
  if (change.kind === 'missed') {
    const { year, month } = splitDay(change.since)
    return {
      title: `No payment seen the last ${change.count} times`,
      body: `Nothing since ${MONTHS[month]} ${year}. Cancelled it?`,
      update: 'Stop tracking',
    }
  }
  if (change.kind === 'amount') {
    const { year, month } = splitDay(change.since)
    return {
      title: 'Amount changed',
      body: `${formatAmount(change.fromPaise)} → ${formatAmount(change.toPaise)} since ${MONTHS[month]} ${year}`,
      update: `Update to ${formatAmount(change.toPaise)}`,
    }
  }
  return {
    title: `Now paid around the ${ordinal(change.toDate)}`,
    body: `Due on the ${ordinal(change.fromDate)}; the last two came ${(change.later ?? change.toDate > change.fromDate) ? 'later' : 'earlier'}.`,
    update: `Move to the ${ordinal(change.toDate)}`,
  }
}

/** A few words for a list row: the card on the bill's screen says the rest. */
export function changeLabel(change: SeriesChange): string {
  switch (change.kind) {
    case 'missed':
      return 'Stopped?'
    case 'amount':
      return 'Amount changed'
    case 'date':
      return 'Date moved'
    case 'account':
      return 'New account'
    case 'cadence':
      return 'Schedule changed'
    case 'merchant':
      return 'New payee?'
  }
}
