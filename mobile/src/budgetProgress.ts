import type { BudgetRepeat } from './db/types'

export type BudgetWindowInput = {
  repeat: BudgetRepeat
  startsAt: string
  endsAt: string | null
}

export type BudgetWindow = {
  /** Inclusive local start. */
  from: Date
  /** Exclusive local end. */
  to: Date
  label: string
}

export type SpendProgress = {
  spentPaise: number
  remainingPaise: number
  over: boolean
  /** 0–1, clamped. */
  ratio: number
}

export function currentBudgetWindow(
  budget: BudgetWindowInput,
  now: Date,
): BudgetWindow | null {
  const startsAt = parseDate(budget.startsAt)
  if (!startsAt) return null
  const endsAt = budget.endsAt ? parseDate(budget.endsAt) : null
  if (budget.endsAt && !endsAt) return null

  const startDay = startOfLocalDay(startsAt)
  const endExclusive = endsAt
    ? addLocalDays(startOfLocalDay(endsAt), 1)
    : null

  if (now < startDay) return null
  if (endExclusive && now >= endExclusive) return null

  if (budget.repeat === 'none') {
    if (!endExclusive) return null
    return {
      from: startDay,
      to: endExclusive,
      label: formatRangeLabel(startDay, endExclusive, now),
    }
  }

  const periodFrom =
    budget.repeat === 'yearly'
      ? new Date(now.getFullYear(), 0, 1)
      : new Date(now.getFullYear(), now.getMonth(), 1)
  const periodTo =
    budget.repeat === 'yearly'
      ? new Date(now.getFullYear() + 1, 0, 1)
      : new Date(now.getFullYear(), now.getMonth() + 1, 1)

  const from = startDay > periodFrom ? startDay : periodFrom
  const to = endExclusive && endExclusive < periodTo ? endExclusive : periodTo
  if (now < from || now >= to) return null

  return {
    from,
    to,
    label: repeatingWindowLabel(budget.repeat, from, to, periodFrom, periodTo, now),
  }
}

/**
 * Budget window that applies to a calendar month.
 * Monthly / custom: overlap of the budget with that month.
 * Yearly: year-to-date through the end of that month.
 */
export function monthBudgetWindow(
  budget: BudgetWindowInput,
  monthFrom: Date,
  now = new Date(),
): BudgetWindow | null {
  const startsAt = parseDate(budget.startsAt)
  if (!startsAt) return null
  const endsAt = budget.endsAt ? parseDate(budget.endsAt) : null
  if (budget.endsAt && !endsAt) return null

  const monthStart = new Date(monthFrom.getFullYear(), monthFrom.getMonth(), 1)
  const monthEnd = new Date(monthFrom.getFullYear(), monthFrom.getMonth() + 1, 1)
  const startDay = startOfLocalDay(startsAt)
  const endExclusive = endsAt
    ? addLocalDays(startOfLocalDay(endsAt), 1)
    : null

  if (startDay >= monthEnd) return null
  if (endExclusive && endExclusive <= monthStart) return null

  if (budget.repeat === 'none') {
    if (!endExclusive) return null
    const from = startDay > monthStart ? startDay : monthStart
    const to = endExclusive < monthEnd ? endExclusive : monthEnd
    if (from >= to) return null
    return {
      from,
      to,
      label: formatRangeLabel(from, to, now),
    }
  }

  if (budget.repeat === 'yearly') {
    const yearFrom = new Date(monthStart.getFullYear(), 0, 1)
    const yearTo = new Date(monthStart.getFullYear() + 1, 0, 1)
    const from = startDay > yearFrom ? startDay : yearFrom
    const rawTo = endExclusive && endExclusive < yearTo ? endExclusive : yearTo
    const to = rawTo < monthEnd ? rawTo : monthEnd
    if (from >= to) return null
    return {
      from,
      to,
      label: historyWindowLabel(
        'yearly',
        from,
        to,
        yearFrom,
        yearTo,
        monthStart,
        now,
      ),
    }
  }

  const from = startDay > monthStart ? startDay : monthStart
  const to = endExclusive && endExclusive < monthEnd ? endExclusive : monthEnd
  if (from >= to) return null
  return {
    from,
    to,
    label: historyWindowLabel(
      'monthly',
      from,
      to,
      monthStart,
      monthEnd,
      monthStart,
      now,
    ),
  }
}

export function progressFromSpend(
  limitPaise: number,
  spentPaise: number,
): SpendProgress {
  const spent = Math.max(0, Math.trunc(spentPaise))
  const limit = Math.max(0, Math.trunc(limitPaise))
  const remainingPaise = limit - spent
  return {
    spentPaise: spent,
    remainingPaise,
    over: remainingPaise < 0,
    ratio: limit === 0 ? (spent > 0 ? 1 : 0) : Math.min(1, spent / limit),
  }
}

function historyWindowLabel(
  repeat: Exclude<BudgetRepeat, 'none'>,
  from: Date,
  to: Date,
  periodFrom: Date,
  periodTo: Date,
  monthFrom: Date,
  now: Date,
): string {
  const fullPeriod =
    from.getTime() === periodFrom.getTime() && to.getTime() === periodTo.getTime()
  const isCurrentMonth =
    monthFrom.getFullYear() === now.getFullYear() &&
    monthFrom.getMonth() === now.getMonth()
  if (fullPeriod && repeat === 'monthly') {
    return isCurrentMonth
      ? 'This month'
      : monthFrom.toLocaleDateString('en-IN', {
          month: 'short',
          year: 'numeric',
        })
  }
  if (fullPeriod && repeat === 'yearly') return String(monthFrom.getFullYear())
  return formatRangeLabel(from, to, now)
}

function repeatingWindowLabel(
  repeat: Exclude<BudgetRepeat, 'none'>,
  from: Date,
  to: Date,
  periodFrom: Date,
  periodTo: Date,
  now: Date,
): string {
  const fullPeriod =
    from.getTime() === periodFrom.getTime() && to.getTime() === periodTo.getTime()
  if (fullPeriod && repeat === 'monthly') return 'This month'
  if (fullPeriod && repeat === 'yearly') return String(now.getFullYear())
  return formatRangeLabel(from, to, now)
}

function formatRangeLabel(from: Date, toExclusive: Date, now: Date): string {
  const last = addLocalDays(toExclusive, -1)
  const thisYear =
    from.getFullYear() === now.getFullYear() &&
    last.getFullYear() === now.getFullYear()
  if (from.getTime() === last.getTime()) {
    return formatDay(from, !thisYear)
  }
  if (from.getFullYear() === last.getFullYear() && thisYear) {
    return `${formatDay(from, false)} – ${formatDay(last, false)}`
  }
  return `${formatDay(from, true)} – ${formatDay(last, true)}`
}

function formatDay(d: Date, withYear: boolean): string {
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

function parseDate(iso: string): Date | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function addLocalDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
}
