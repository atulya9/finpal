import { addDays, daysInMonth, MONTHS, ordinal, periodDays, splitDay } from './schedule'
import type { Cycle, Day, RecurringSeries } from './types'

/**
 * Something about a tracked bill looks different from what Finpal was told. At most one is
 * shown at a time; "Keep as is" stores `key` so the same change never asks again.
 */
export type SeriesChange =
  | { kind: 'missed'; key: string; count: number; since: Day }
  | { kind: 'amount'; key: string; fromPaise: number; toPaise: number; since: Day }
  | { kind: 'date'; key: string; fromDate: number; toDate: number; latestPaidOn: Day }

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
  return { kind: 'date', key: `date:${toDate}`, fromDate, toDate, latestPaidOn: last.paidOn! }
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
): SeriesChange | null {
  if (series.status !== 'active') return null
  const past = cycles
    .filter((cycle) => cycle.dueOn < today)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  const paid = past.filter(paidByRows)
  for (const change of [
    missedChange(series, past, today),
    amountChange(series, paid),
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

/** Card copy and button labels. `formatAmount` is the app's rupee formatter. */
export function changeCopy(
  change: SeriesChange,
  formatAmount: (paise: number) => string,
): { title: string; body: string; update: string } {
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
    body: `Due on the ${ordinal(change.fromDate)}, but the last two payments came ${change.toDate > change.fromDate ? 'later' : 'earlier'}.`,
    update: `Move to the ${ordinal(change.toDate)}`,
  }
}

/** A few words for a list row: the card on the bill's screen says the rest. */
export function changeLabel(change: SeriesChange): string {
  return change.kind === 'missed'
    ? 'Stopped?'
    : change.kind === 'amount'
      ? 'Amount changed'
      : 'Date moved'
}
