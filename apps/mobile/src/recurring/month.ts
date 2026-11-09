import { cycleOwedPaise, seriesCycles } from './cycles'
import { addDays, cyclesPerYear, monthDays, periodDays } from './schedule'
import type { Cycle, Day, RecurringData, RecurringSeries } from './types'

export type RecurringRow = { series: RecurringSeries; cycle: Cycle }

export type RecurringMonth = {
  month: string
  /** Overdue first, then due and partly paid, each by due day. */
  due: RecurringRow[]
  /** Paid or skipped, latest first. */
  paid: RecurringRow[]
  paidPaise: number
  /** Still owed this month, from bills with a fixed amount only. */
  duePaise: number
  paidCount: number
  totalCount: number
  /** SIPs and other investments: due first, then paid. Never in the bill totals above. */
  investments: RecurringRow[]
  /** Put into investments this month. */
  investedPaise: number
}

/** Series that show up in lists: not suggestions or dismissed ones. */
export function isTracked(series: RecurringSeries): boolean {
  return series.status === 'active' || series.status === 'paused' || series.status === 'ended'
}

/** Paused and ended series only show cycles that were actually paid. */
function shows(series: RecurringSeries, cycle: Cycle): boolean {
  if (series.status === 'active') return true
  return cycle.paidPaise > 0 || (cycle.marked && cycle.status === 'paid')
}

const DUE_ORDER: Record<Cycle['status'], number> = {
  overdue: 0,
  partial: 1,
  due: 2,
  paid: 3,
  skipped: 4,
}

export function recurringMonth(data: RecurringData, month: string, today: Day): RecurringMonth {
  const { from, to } = monthDays(month)
  const rows: RecurringRow[] = []
  for (const series of data.series) {
    if (!isTracked(series)) continue
    for (const cycle of seriesCycles(
      series,
      data.txns,
      data.marks,
      data.links,
      from,
      to,
      today,
      data.bills,
    )) {
      if (shows(series, cycle)) rows.push({ series, cycle })
    }
  }
  // Recurring income is not offered; skip any income series left from earlier builds.
  const outgoing = rows.filter((row) => row.series.direction === 'debit')
  const bills = outgoing.filter((row) => row.series.role !== 'investment')
  const investments = outgoing
    .filter((row) => row.series.role === 'investment')
    .sort(
      (a, b) =>
        DUE_ORDER[a.cycle.status] - DUE_ORDER[b.cycle.status] ||
        a.cycle.dueOn.localeCompare(b.cycle.dueOn),
    )
  const due = bills
    .filter((row) => DUE_ORDER[row.cycle.status] < DUE_ORDER.paid)
    .sort(
      (a, b) =>
        DUE_ORDER[a.cycle.status] - DUE_ORDER[b.cycle.status] ||
        a.cycle.dueOn.localeCompare(b.cycle.dueOn),
    )
  const paid = bills
    .filter((row) => DUE_ORDER[row.cycle.status] >= DUE_ORDER.paid)
    .sort((a, b) =>
      (b.cycle.paidOn ?? b.cycle.dueOn).localeCompare(a.cycle.paidOn ?? a.cycle.dueOn),
    )
  return {
    month,
    due,
    paid,
    paidPaise: bills.reduce((sum, row) => sum + row.cycle.paidPaise, 0),
    duePaise: bills.reduce((sum, row) => sum + cycleOwedPaise(row.cycle), 0),
    paidCount: bills.filter((row) => row.cycle.status === 'paid' || row.cycle.status === 'skipped')
      .length,
    totalCount: bills.length,
    investments,
    investedPaise: investments.reduce((sum, row) => sum + row.cycle.paidPaise, 0),
  }
}

/** Activity's one line, or null when the month has no bills. */
export function recurringMonthLine(
  summary: Pick<RecurringMonth, 'paidCount' | 'totalCount' | 'duePaise' | 'due'>,
): { left: string; right: string | null; attention: boolean } | null {
  if (summary.totalCount === 0) return null
  const attention = summary.due.some((row) => row.cycle.status === 'overdue')
  if (summary.paidCount === summary.totalCount) {
    return {
      left: summary.totalCount === 1 ? 'Bills: 1 paid' : `Bills: all ${summary.totalCount} paid`,
      right: null,
      attention,
    }
  }
  return {
    left: `Bills: ${summary.paidCount} of ${summary.totalCount} paid`,
    right: summary.duePaise > 0 ? 'due' : null,
    attention,
  }
}

export type SeriesHistory = {
  /** Latest first: the next upcoming cycle (if any), then past ones. */
  cycles: Cycle[]
  /** Fixed: amount × cycles a year. Variable: paid in the last 12 months. */
  yearlyPaise: number | null
}

export function seriesHistory(
  data: RecurringData,
  series: RecurringSeries,
  today: Day,
  count = 12,
): SeriesHistory {
  const span = Math.ceil(periodDays(series) * count)
  const from = series.startsOn > addDays(today, -span) ? series.startsOn : addDays(today, -span)
  const to = addDays(today, Math.ceil(periodDays(series)))
  const all = seriesCycles(series, data.txns, data.marks, data.links, from, to, today, data.bills)
  const past = all.filter((cycle) => cycle.dueOn <= today)
  const next = all.find((cycle) => cycle.dueOn > today)
  const cycles = [...(next && series.status === 'active' ? [next] : []), ...past.reverse()]
  let yearlyPaise: number | null = null
  if (series.amountMode === 'fixed' && series.amountPaise != null) {
    yearlyPaise = Math.round(series.amountPaise * cyclesPerYear(series))
  } else {
    const yearAgo = addDays(today, -365)
    const paid = past.filter((cycle) => cycle.dueOn > yearAgo && cycle.paidPaise > 0)
    yearlyPaise = paid.length ? paid.reduce((sum, cycle) => sum + cycle.paidPaise, 0) : null
  }
  return { cycles, yearlyPaise }
}
