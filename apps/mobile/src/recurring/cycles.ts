import { addDays, dayNumber, dueDays, periodDays } from './schedule'
import type {
  Cycle,
  CycleMark,
  CycleStatus,
  CycleTxn,
  Day,
  RecurringSeries,
  SeriesLink,
} from './types'

/** A fixed series paid at least this share of its amount counts as paid, not partial. */
const PAID_SHARE = 0.95

function normalized(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

/** Whether a ledger row belongs to the series by its own fields (links aside). */
export function rowMatchesSeries(series: RecurringSeries, txn: CycleTxn): boolean {
  if (!txn.counts || txn.direction !== series.direction) return false
  if (
    series.accountId &&
    txn.accountId !== series.accountId &&
    txn.counterpartyAccountId !== series.accountId
  ) {
    return false
  }
  if (series.merchantKey && txn.merchantKey === series.merchantKey) return true
  const name = normalized(series.name)
  return name !== '' && normalized(txn.note) === name
}

/** Rows that pay this series: matched by fields or linked by hand, minus rows kept out. */
export function seriesRows(
  series: RecurringSeries,
  txns: readonly CycleTxn[],
  links: readonly SeriesLink[],
): CycleTxn[] {
  const linked = new Map<string, boolean>()
  for (const link of links) if (link.seriesId === series.id) linked.set(link.ref, link.linked)
  return txns.filter((txn) => {
    const override = linked.get(txn.ref)
    if (override === false) return false
    if (override === true) return txn.counts && txn.direction === series.direction
    return rowMatchesSeries(series, txn)
  })
}

/**
 * Cycles of one series due in [from, to]. Each matching row pays the nearest due day
 * within half a cycle, so a payment a few days early or late still counts.
 * A series without a fixed amount has no expected amount: Finpal never guesses one.
 */
export function seriesCycles(
  series: RecurringSeries,
  txns: readonly CycleTxn[],
  marks: readonly CycleMark[],
  links: readonly SeriesLink[],
  from: Day,
  to: Day,
  today: Day,
): Cycle[] {
  const half = Math.max(1, Math.floor(periodDays(series) / 2))
  // Due days just outside the window keep nearby payments from landing on the wrong cycle.
  const dues = dueDays(series, addDays(from, -periodDays(series)), addDays(to, half))
  if (dues.length === 0) return []

  const rows = seriesRows(series, txns, links)
  const byDue = new Map<Day, CycleTxn[]>()
  const dueNumbers = dues.map(dayNumber)
  for (const row of rows) {
    const at = dayNumber(row.day)
    let best = -1
    let bestGap = Infinity
    for (let i = 0; i < dues.length; i += 1) {
      const gap = Math.abs(dueNumbers[i]! - at)
      // Ties go to the later due day: paying ahead is more common than paying late.
      if (gap < bestGap || (gap === bestGap && dueNumbers[i]! > at)) {
        best = i
        bestGap = gap
      }
    }
    if (best < 0 || bestGap > half) continue
    const due = dues[best]!
    const list = byDue.get(due)
    if (list) list.push(row)
    else byDue.set(due, [row])
  }

  const markFor = new Map<Day, CycleMark['status']>()
  for (const mark of marks) if (mark.seriesId === series.id) markFor.set(mark.dueOn, mark.status)

  const out: Cycle[] = []
  for (const due of dues) {
    if (due > to) break
    const paidRows = byDue.get(due) ?? []
    const paidPaise = paidRows.reduce((sum, row) => sum + row.amountPaise, 0)
    const paidOn = paidRows.reduce<Day | null>(
      (latest, row) => (latest && latest > row.day ? latest : row.day),
      null,
    )
    const expectedPaise = series.amountMode === 'fixed' ? series.amountPaise : null
    const mark = markFor.get(due)
    let status: CycleStatus
    if (mark) status = mark
    else if (paidPaise > 0) {
      status =
        series.amountMode === 'fixed' && expectedPaise && paidPaise < expectedPaise * PAID_SHARE
          ? 'partial'
          : 'paid'
    } else status = due < today ? 'overdue' : 'due'
    if (due >= from) {
      out.push({
        seriesId: series.id,
        dueOn: due,
        status,
        expectedPaise,
        paidPaise,
        paidOn,
        txnIds: paidRows.map((row) => row.id),
        marked: mark != null,
      })
    }
  }
  return out
}

/** Still owed on a cycle: nothing once paid or skipped. */
export function cycleOwedPaise(cycle: Cycle): number {
  if (cycle.status === 'paid' || cycle.status === 'skipped') return 0
  if (cycle.expectedPaise == null) return 0
  return Math.max(0, cycle.expectedPaise - cycle.paidPaise)
}
