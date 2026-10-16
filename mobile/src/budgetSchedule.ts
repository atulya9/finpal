import type { BudgetEvery } from './db/types'

export type BudgetPreset = 'week' | 'month' | 'year'

/** The window a budget counts, plus how that window repeats. */
export type BudgetSchedule = {
  /** Inclusive start of a reference window; repeating windows extend in both directions. */
  startsAt: string
  /** Inclusive end of the reference window (the actual end for a one-off budget). */
  endsAt: string
  repeats: boolean
  /** Set from the dates. A preset never asks the user to pick this. */
  every: BudgetEvery
  /**
   * Explicit inclusive first day that counts. Null allows past repeating windows.
   * Retained for legacy budgets with a deliberately clipped start.
   */
  activeFrom: string | null
  /** Inclusive last day of the series. Null means it keeps repeating. */
  untilAt: string | null
}

export type BudgetWindow = {
  /** Inclusive local start. */
  from: Date
  /** Exclusive local end. */
  to: Date
  label: string
}

type Parsed = {
  start: Date
  end: Date
  repeats: boolean
  every: BudgetEvery
  activeFrom: Date | null
  until: Date | null
}

type DayWindow = { from: Date; to: Date }

/** Monday–Sunday, the calendar month, or the calendar year that contains `now`. */
export function presetRange(preset: BudgetPreset, now: Date): { startsAt: Date; endsAt: Date } {
  const day = startOfLocalDay(now)
  if (preset === 'week') {
    const startsAt = startOfWeek(day)
    return { startsAt, endsAt: addLocalDays(startsAt, 6) }
  }
  if (preset === 'year') {
    return {
      startsAt: new Date(day.getFullYear(), 0, 1),
      endsAt: new Date(day.getFullYear(), 11, 31),
    }
  }
  return {
    startsAt: new Date(day.getFullYear(), day.getMonth(), 1),
    endsAt: new Date(day.getFullYear(), day.getMonth() + 1, 0),
  }
}

export function inferEvery(start: Date, end: Date): BudgetEvery {
  const from = startOfLocalDay(start)
  const to = startOfLocalDay(end)
  if (to < from) return 'span'
  if (isCalendarWeek(from, to)) return 'week'
  if (sameMonth(from, to)) return 'month'
  if (isAnniversaryYear(from, to)) return 'year'
  return 'span'
}

/**
 * Map a stored monthly / yearly / custom budget onto the schedule.
 * A mid-month or mid-year start clips only the first window. An old end date stops the series.
 */
export function scheduleFromLegacy(input: {
  repeat: string
  startsAt: string
  endsAt: string | null
}): BudgetSchedule | null {
  const start = parseDate(input.startsAt)
  if (!start) return null
  const startDay = startOfLocalDay(start)
  const end = input.endsAt ? parseDate(input.endsAt) : null
  if (input.endsAt && !end) return null
  const endDay = end ? startOfLocalDay(end) : null

  if (input.repeat === 'none') {
    const windowEnd = endDay ?? startDay
    return {
      startsAt: localDayIso(startDay),
      endsAt: localDayIso(windowEnd),
      repeats: false,
      every: 'span',
      activeFrom: null,
      untilAt: null,
    }
  }

  if (input.repeat === 'yearly') {
    const yearStart = new Date(startDay.getFullYear(), 0, 1)
    return {
      startsAt: localDayIso(yearStart),
      endsAt: localDayIso(new Date(startDay.getFullYear(), 11, 31)),
      repeats: true,
      every: 'year',
      activeFrom: startDay.getTime() > yearStart.getTime() ? localDayIso(startDay) : null,
      untilAt: endDay ? localDayIso(endDay) : null,
    }
  }

  const monthStart = new Date(startDay.getFullYear(), startDay.getMonth(), 1)
  return {
    startsAt: localDayIso(monthStart),
    endsAt: localDayIso(new Date(startDay.getFullYear(), startDay.getMonth() + 1, 0)),
    repeats: true,
    every: 'month',
    activeFrom: startDay.getTime() > monthStart.getTime() ? localDayIso(startDay) : null,
    untilAt: endDay ? localDayIso(endDay) : null,
  }
}

export function currentBudgetWindow(
  budget: BudgetSchedule,
  now: Date,
): BudgetWindow | null {
  const parsed = parseSchedule(budget)
  if (!parsed) return null
  if (!parsed.repeats) {
    const window = singleWindow(parsed)
    if (!window || now < window.from || now >= window.to) return null
    return { ...window, label: windowLabel(window.from, window.to, now) }
  }
  const index = indexContaining(parsed, now)
  if (index === null) return null
  const window = clipPeriod(parsed, index)
  if (!window || now < window.from || now >= window.to) return null
  return { ...window, label: windowLabel(window.from, window.to, now) }
}

/**
 * Window to use when a calendar month is on screen.
 * A repeating year shows that year's spend through the end of the month.
 * Everything else shows the part of its window that falls in the month.
 */
export function monthBudgetWindow(
  budget: BudgetSchedule,
  monthFrom: Date,
  now = new Date(),
): BudgetWindow | null {
  const parsed = parseSchedule(budget)
  if (!parsed) return null
  const monthStart = new Date(monthFrom.getFullYear(), monthFrom.getMonth(), 1)
  const monthEnd = new Date(monthFrom.getFullYear(), monthFrom.getMonth() + 1, 1)
  const period = periodOverlapping(parsed, monthStart, monthEnd)
  if (!period) return null
  if (parsed.repeats && parsed.every === 'year') {
    const to = period.to < monthEnd ? period.to : monthEnd
    if (period.from >= to) return null
    return { from: period.from, to, label: windowLabel(period.from, to, now) }
  }
  const from = period.from > monthStart ? period.from : monthStart
  const to = period.to < monthEnd ? period.to : monthEnd
  if (from >= to) return null
  return { from, to, label: windowLabel(from, to, now) }
}

export function describeSchedule(
  start: Date,
  end: Date,
  repeats: boolean,
  extra: { activeFrom: string | null; untilAt: string | null } = {
    activeFrom: null,
    untilAt: null,
  },
): string {
  const from = startOfLocalDay(start)
  const to = startOfLocalDay(end)
  if (to < from) return 'End date cannot be before the start.'
  if (!repeats) return 'One window from start to end.'
  const every = inferEvery(from, to)
  const lines = [repeatSentence(every, from, to)]
  const active = extra.activeFrom ? parseDate(extra.activeFrom) : null
  if (active) {
    const period = every === 'month' ? 'month' : every === 'year' ? 'year' : 'window'
    lines.push(`The first ${period} starts ${formatLong(startOfLocalDay(active))}.`)
  } else {
    lines.push('Also applies to past periods.')
  }
  const until = extra.untilAt ? parseDate(extra.untilAt) : null
  if (until) lines.push(`Stops ${formatLong(startOfLocalDay(until))}.`)
  return lines.join(' ')
}

/** One line for the budgets list. */
export function formatBudgetWhen(budget: BudgetSchedule): string {
  const start = parseDate(budget.activeFrom ?? budget.startsAt)
  const end = parseDate(budget.endsAt)
  const templateStart = parseDate(budget.startsAt)
  if (!start || !end || !templateStart) return ''
  const startLabel = formatLong(startOfLocalDay(start))
  const until = budget.untilAt ? parseDate(budget.untilAt) : null
  const untilLabel = until ? ` until ${formatLong(startOfLocalDay(until))}` : ''
  const fromLabel = budget.activeFrom ? ` · from ${startLabel}` : ''
  if (!budget.repeats) {
    return `${startLabel} – ${formatLong(startOfLocalDay(end))}`
  }
  if (budget.every === 'month' && !isFullMonth(startOfLocalDay(templateStart), startOfLocalDay(end))) {
    return `Each month · ${ordinal(templateStart.getDate())}–${ordinal(end.getDate())}${fromLabel}${untilLabel}`
  }
  if (budget.every === 'month') return `Each month${fromLabel}${untilLabel}`
  if (budget.every === 'year') return `Each year${fromLabel}${untilLabel}`
  if (budget.every === 'week') return `Each week${fromLabel}${untilLabel}`
  const days = inclusiveDays(startOfLocalDay(templateStart), startOfLocalDay(end))
  const length = days === 1 ? 'day' : `${days} days`
  return `Every ${length}${fromLabel}${untilLabel}`
}

export function localDayIso(day: Date): string {
  return startOfLocalDay(day).toISOString()
}

export function sameLocalDay(a: Date | string, b: Date | string): boolean {
  const left = startOfLocalDay(a instanceof Date ? a : new Date(a))
  const right = startOfLocalDay(b instanceof Date ? b : new Date(b))
  if (Number.isNaN(left.getTime()) || Number.isNaN(right.getTime())) return false
  return left.getTime() === right.getTime()
}

function parseSchedule(budget: BudgetSchedule): Parsed | null {
  const start = parseDate(budget.startsAt)
  const end = parseDate(budget.endsAt)
  if (!start || !end) return null
  const startDay = startOfLocalDay(start)
  const endDay = startOfLocalDay(end)
  if (endDay < startDay) return null
  const active = budget.activeFrom ? parseDate(budget.activeFrom) : null
  if (budget.activeFrom && !active) return null
  const until = budget.untilAt ? parseDate(budget.untilAt) : null
  if (budget.untilAt && !until) return null
  return {
    start: startDay,
    end: endDay,
    repeats: budget.repeats,
    every: budget.every,
    activeFrom: active ? startOfLocalDay(active) : null,
    until: until ? startOfLocalDay(until) : null,
  }
}

function singleWindow(parsed: Parsed): DayWindow | null {
  if (parsed.end < parsed.start) return null
  return { from: parsed.start, to: addLocalDays(parsed.end, 1) }
}

function indexContaining(parsed: Parsed, now: Date): number | null {
  const guess = guessIndex(parsed, startOfLocalDay(now))
  for (const index of [guess, guess - 1, guess + 1]) {
    const window = clipPeriod(parsed, index)
    if (window && now >= window.from && now < window.to) return index
  }
  return null
}

function periodOverlapping(parsed: Parsed, rangeFrom: Date, rangeTo: Date): DayWindow | null {
  if (!parsed.repeats) {
    const window = singleWindow(parsed)
    if (!window || window.from >= rangeTo || window.to <= rangeFrom) return null
    return window
  }
  const guess = guessIndex(parsed, rangeFrom)
  for (let index = guess - 1; index < guess + 48; index += 1) {
    const raw = rawPeriod(parsed, index)
    if (!raw || raw.from >= rangeTo) return null
    const window = clipPeriod(parsed, index)
    if (!window) continue
    if (window.from >= rangeTo) return null
    if (window.to > rangeFrom) return window
  }
  return null
}

function guessIndex(parsed: Parsed, day: Date): number {
  if (parsed.every === 'month') {
    return (day.getFullYear() - parsed.start.getFullYear()) * 12
      + (day.getMonth() - parsed.start.getMonth())
  }
  if (parsed.every === 'year') return day.getFullYear() - parsed.start.getFullYear()
  const step = parsed.every === 'week' ? 7 : inclusiveDays(parsed.start, parsed.end)
  if (step < 1) return 0
  return Math.floor(daysBetween(parsed.start, day) / step)
}

function clipPeriod(parsed: Parsed, index: number): DayWindow | null {
  const raw = rawPeriod(parsed, index)
  if (!raw) return null
  let from = raw.from
  let to = raw.to
  if (parsed.activeFrom && parsed.activeFrom > from) from = parsed.activeFrom
  if (parsed.until) {
    const untilEx = addLocalDays(parsed.until, 1)
    if (untilEx <= from) return null
    if (untilEx < to) to = untilEx
  }
  if (from >= to) return null
  return { from, to }
}

function rawPeriod(parsed: Parsed, index: number): DayWindow | null {
  // Negative indices are the same recurring pattern before its reference dates.
  if (parsed.every === 'month') {
    const anchor = new Date(parsed.start.getFullYear(), parsed.start.getMonth() + index, 1)
    // February 1–28 and September 1–30 are whole months. Later months run through
    // their own last day, not that shorter day count.
    if (isFullMonth(parsed.start, parsed.end)) {
      const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
      return { from: anchor, to: addLocalDays(last, 1) }
    }
    const from = clampDay(anchor.getFullYear(), anchor.getMonth(), parsed.start.getDate())
    const last = clampDay(anchor.getFullYear(), anchor.getMonth(), parsed.end.getDate())
    if (last < from) return null
    return { from, to: addLocalDays(last, 1) }
  }
  if (parsed.every === 'year') {
    const from = addYears(parsed.start, index)
    const last = addYears(parsed.end, index)
    if (last < from) return null
    return { from, to: addLocalDays(last, 1) }
  }
  const step = parsed.every === 'week' ? 7 : inclusiveDays(parsed.start, parsed.end)
  if (step < 1) return null
  const from = addLocalDays(parsed.start, index * step)
  const last = addLocalDays(parsed.end, index * step)
  return { from, to: addLocalDays(last, 1) }
}

function repeatSentence(every: BudgetEvery, from: Date, to: Date): string {
  if (every === 'week') return 'Repeats each week.'
  if (every === 'month' && isFullMonth(from, to)) return 'Repeats each month.'
  if (every === 'month') {
    return `Repeats each month, from the ${ordinal(from.getDate())} to the ${ordinal(to.getDate())}.`
  }
  if (every === 'year') return 'Repeats each year.'
  const days = inclusiveDays(from, to)
  if (days === 1) return 'Repeats every day.'
  return `Repeats every ${days} days.`
}

function windowLabel(from: Date, toExclusive: Date, now: Date): string {
  const fullMonth = from.getDate() === 1
    && toExclusive.getTime() === new Date(from.getFullYear(), from.getMonth() + 1, 1).getTime()
  if (fullMonth) {
    const current = from.getFullYear() === now.getFullYear() && from.getMonth() === now.getMonth()
    if (current) return 'This month'
    return from.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
  }
  const fullYear = from.getMonth() === 0 && from.getDate() === 1
    && toExclusive.getTime() === new Date(from.getFullYear() + 1, 0, 1).getTime()
  if (fullYear) return String(from.getFullYear())
  return formatRangeLabel(from, toExclusive, now)
}

function formatRangeLabel(from: Date, toExclusive: Date, now: Date): string {
  const last = addLocalDays(toExclusive, -1)
  const thisYear = from.getFullYear() === now.getFullYear() && last.getFullYear() === now.getFullYear()
  if (from.getTime() === last.getTime()) return formatDay(from, !thisYear)
  if (from.getFullYear() === last.getFullYear() && thisYear) {
    return `${formatDay(from, false)} – ${formatDay(last, false)}`
  }
  return `${formatDay(from, true)} – ${formatDay(last, true)}`
}

function formatDay(day: Date, withYear: boolean): string {
  return day.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

function formatLong(day: Date): string {
  return formatDay(day, true)
}

function isCalendarWeek(from: Date, to: Date): boolean {
  return from.getDay() === 1 && to.getDay() === 0 && daysBetween(from, to) === 6
}

function isFullMonth(from: Date, to: Date): boolean {
  return sameMonth(from, to)
    && from.getDate() === 1
    && to.getDate() === new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate()
}

function isAnniversaryYear(from: Date, to: Date): boolean {
  return addLocalDays(addYears(from, 1), -1).getTime() === to.getTime()
}

function sameMonth(from: Date, to: Date): boolean {
  return from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth()
}

function ordinal(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  if (day % 10 === 1) return `${day}st`
  if (day % 10 === 2) return `${day}nd`
  if (day % 10 === 3) return `${day}rd`
  return `${day}th`
}

function startOfWeek(day: Date): Date {
  return addLocalDays(day, -((day.getDay() + 6) % 7))
}

function inclusiveDays(from: Date, to: Date): number {
  return daysBetween(from, to) + 1
}

function daysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end - start) / 86_400_000)
}

function addYears(day: Date, years: number): Date {
  return clampDay(day.getFullYear() + years, day.getMonth(), day.getDate())
}

function clampDay(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(day, last))
}

function parseDate(iso: string): Date | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date
}

function startOfLocalDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate())
}

function addLocalDays(day: Date, days: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days)
}
