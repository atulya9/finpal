import type { Cadence, Day, RecurringSeries } from './types'

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isDay(value: string): value is Day {
  const match = DAY_RE.exec(value)
  if (!match) return false
  const [, y, m, d] = match.map(Number) as [number, number, number, number]
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m - 1)
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Month is 0-based, like Date. */
export function makeDay(year: number, month: number, day: number): Day {
  return `${year}-${pad(month + 1)}-${pad(day)}`
}

export function splitDay(day: Day): { year: number; month: number; date: number } {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return { year: y, month: m - 1, date: d }
}

/** The local calendar day of a moment. */
export function dayOf(at: Date): Day {
  return makeDay(at.getFullYear(), at.getMonth(), at.getDate())
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** Days since 1970-01-01 for a calendar day. Calendar arithmetic, not time zones. */
export function dayNumber(day: Day): number {
  const { year, month, date } = splitDay(day)
  return Math.round(Date.UTC(year, month, date) / 86_400_000)
}

export function addDays(day: Day, days: number): Day {
  const at = new Date((dayNumber(day) + days) * 86_400_000)
  return makeDay(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())
}

export function daysBetween(from: Day, to: Day): number {
  return dayNumber(to) - dayNumber(from)
}

/** Approximate length of one cycle, for windows and yearly totals. */
export function periodDays(series: Pick<RecurringSeries, 'cadence' | 'every'>): number {
  const per: Record<Cadence, number> = { week: 7, month: 30.44, year: 365.25 }
  return per[series.cadence] * series.every
}

export function cyclesPerYear(series: Pick<RecurringSeries, 'cadence' | 'every'>): number {
  const per: Record<Cadence, number> = { week: 52, month: 12, year: 1 }
  return per[series.cadence] / series.every
}

/** The nth due day (n = 0 is `startsOn`). Month and year cadences clamp to short months. */
export function nthDue(
  series: Pick<RecurringSeries, 'cadence' | 'every' | 'startsOn'>,
  n: number,
): Day {
  if (series.cadence === 'week') return addDays(series.startsOn, n * 7 * series.every)
  const { year, month, date } = splitDay(series.startsOn)
  const months = series.cadence === 'month' ? n * series.every : n * series.every * 12
  const total = year * 12 + month + months
  const y = Math.floor(total / 12)
  const m = total - y * 12
  return makeDay(y, m, Math.min(date, daysInMonth(y, m)))
}

/** Due days in [from, to], inclusive, within the series' start and end. */
export function dueDays(
  series: Pick<RecurringSeries, 'cadence' | 'every' | 'startsOn' | 'endsOn'>,
  from: Day,
  to: Day,
): Day[] {
  const out: Day[] = []
  const last = series.endsOn && series.endsOn < to ? series.endsOn : to
  // Skip ahead close to `from` instead of walking every cycle since the start.
  const approx = Math.floor(daysBetween(series.startsOn, from) / periodDays(series)) - 1
  for (let n = Math.max(0, approx); ; n += 1) {
    const due = nthDue(series, n)
    if (due > last) break
    if (due >= from) out.push(due)
  }
  return out
}

/** First and last day of a `YYYY-MM` month. */
export function monthDays(month: string): { from: Day; to: Day } {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return { from: makeDay(y, m - 1, 1), to: makeDay(y, m - 1, daysInMonth(y, m - 1)) }
}

export function cadenceLabel(
  series: Pick<RecurringSeries, 'cadence' | 'every' | 'startsOn'>,
): string {
  const { date, month } = splitDay(series.startsOn)
  const unit = { week: 'week', month: 'month', year: 'year' }[series.cadence]
  const head =
    series.every === 1
      ? { week: 'Weekly', month: 'Monthly', year: 'Yearly' }[series.cadence]
      : series.cadence === 'month' && series.every === 3
        ? 'Quarterly'
        : `Every ${series.every} ${unit}s`
  if (series.cadence === 'week') {
    const weekday = new Date(dayNumber(series.startsOn) * 86_400_000).getUTCDay()
    return `${head} on ${WEEKDAYS[weekday]}`
  }
  if (series.cadence === 'year') return `${head} on ${date} ${MONTHS[month]}`
  return `${head} on the ${ordinal(date)}`
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTHS = [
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
]

export function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`
}

/** "5 Oct". */
export function shortDay(day: Day): string {
  const { date, month } = splitDay(day)
  return `${date} ${MONTHS[month]}`
}

/** `YYYY-MM` moved by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const total = y * 12 + (m - 1) + delta
  const year = Math.floor(total / 12)
  return `${year}-${pad(total - year * 12 + 1)}`
}

/** `YYYY-MM` of a day. */
export function monthOf(day: Day): string {
  return day.slice(0, 7)
}

/** The first due day on or after `today`, or the start when it is later. */
export function nextDue(
  series: Pick<RecurringSeries, 'cadence' | 'every' | 'startsOn' | 'endsOn'>,
  today: Day,
): Day {
  if (series.startsOn >= today) return series.startsOn
  const span = Math.ceil(periodDays(series) * 2) + 1
  return dueDays({ ...series, endsOn: null }, today, addDays(today, span))[0] ?? series.startsOn
}
