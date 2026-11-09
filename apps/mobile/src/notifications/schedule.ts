import { defaultFilters, startOfLocalDay, type ActivityFilters } from '../activityFilters'
import { formatLocalDay } from '../filter'
import {
  parseNotificationPrefs,
  type AlarmSlot,
  type NotificationPrefs,
  type SummaryCadence,
} from './prefs'

export type TimeWindow = { from: Date; to: Date }

function atClock(year: number, month: number, day: number, hour: number, minute: number): Date {
  return new Date(year, month, day, hour, minute, 0, 0)
}

/** Next local time strictly after `now`. */
export function nextDaily(hour: number, minute: number, now: Date): Date {
  const today = atClock(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute)
  if (today.getTime() > now.getTime()) return today
  return atClock(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, minute)
}

export function nextWeekly(weekday: number, hour: number, minute: number, now: Date): Date {
  for (let add = 0; add < 8; add++) {
    const date = atClock(now.getFullYear(), now.getMonth(), now.getDate() + add, hour, minute)
    if (date.getDay() === weekday && date.getTime() > now.getTime()) return date
  }
  return atClock(now.getFullYear(), now.getMonth(), now.getDate() + 7, hour, minute)
}

export function nextMonthly(day: number, hour: number, minute: number, now: Date): Date {
  const thisMonth = atClock(now.getFullYear(), now.getMonth(), day, hour, minute)
  if (thisMonth.getTime() > now.getTime()) return thisMonth
  return atClock(now.getFullYear(), now.getMonth() + 1, day, hour, minute)
}

export function previousDaily(hour: number, minute: number, now: Date): Date {
  const upcoming = nextDaily(hour, minute, now)
  return atClock(upcoming.getFullYear(), upcoming.getMonth(), upcoming.getDate() - 1, hour, minute)
}

export function previousWeekly(weekday: number, hour: number, minute: number, now: Date): Date {
  const upcoming = nextWeekly(weekday, hour, minute, now)
  return atClock(upcoming.getFullYear(), upcoming.getMonth(), upcoming.getDate() - 7, hour, minute)
}

export function previousMonthly(day: number, hour: number, minute: number, now: Date): Date {
  const upcoming = nextMonthly(day, hour, minute, now)
  return atClock(upcoming.getFullYear(), upcoming.getMonth() - 1, day, hour, minute)
}

function sameClock(at: Date, dayOffset: number, monthOffset = 0): Date {
  return new Date(
    at.getFullYear(),
    at.getMonth() + monthOffset,
    at.getDate() + dayOffset,
    at.getHours(),
    at.getMinutes(),
    at.getSeconds(),
    at.getMilliseconds(),
  )
}

/**
 * The stretch since the previous alert of the same kind.
 * Daily is one local day at the same clock time. Weekly is seven.
 * Monthly is the same day and time one month earlier.
 * The end instant belongs to the next alert.
 */
export function summaryWindow(cadence: SummaryCadence, at: Date): TimeWindow {
  if (cadence === 'weekly') return { from: sameClock(at, -7), to: at }
  if (cadence === 'monthly') return { from: sameClock(at, 0, -1), to: at }
  return { from: sameClock(at, -1), to: at }
}

export type ScheduledAlarm = { cadence: AlarmSlot; at: number }

export function scheduledAlarms(prefs: NotificationPrefs, now: Date): ScheduledAlarm[] {
  const alarms: ScheduledAlarm[] = []
  if (prefs.daily.enabled) {
    alarms.push({
      cadence: 'daily',
      at: nextDaily(prefs.daily.hour, prefs.daily.minute, now).getTime(),
    })
  }
  if (prefs.weekly.enabled) {
    alarms.push({
      cadence: 'weekly',
      at: nextWeekly(prefs.weekly.weekday, prefs.weekly.hour, prefs.weekly.minute, now).getTime(),
    })
  }
  if (prefs.monthly.enabled) {
    alarms.push({
      cadence: 'monthly',
      at: nextMonthly(prefs.monthly.day, prefs.monthly.hour, prefs.monthly.minute, now).getTime(),
    })
  }
  return alarms
}

function previousSlot(prefs: NotificationPrefs, cadence: SummaryCadence, now: Date): number {
  if (cadence === 'weekly') {
    return previousWeekly(
      prefs.weekly.weekday,
      prefs.weekly.hour,
      prefs.weekly.minute,
      now,
    ).getTime()
  }
  if (cadence === 'monthly') {
    return previousMonthly(
      prefs.monthly.day,
      prefs.monthly.hour,
      prefs.monthly.minute,
      now,
    ).getTime()
  }
  return previousDaily(prefs.daily.hour, prefs.daily.minute, now).getTime()
}

/** Slots that should have been sent already and have not. */
export function missedSummarySlots(prefs: NotificationPrefs, now: Date): ScheduledAlarm[] {
  const missed: ScheduledAlarm[] = []
  const enabled: SummaryCadence[] = []
  if (prefs.daily.enabled) enabled.push('daily')
  if (prefs.weekly.enabled) enabled.push('weekly')
  if (prefs.monthly.enabled) enabled.push('monthly')
  for (const cadence of enabled) {
    const at = previousSlot(prefs, cadence, now)
    if (at <= now.getTime() && prefs.sent[cadence] !== at) missed.push({ cadence, at })
  }
  return missed
}

function scheduleChanged(
  before: NotificationPrefs,
  after: NotificationPrefs,
  cadence: SummaryCadence,
): boolean {
  if (cadence === 'weekly') {
    return (
      before.weekly.enabled !== after.weekly.enabled ||
      before.weekly.weekday !== after.weekly.weekday ||
      before.weekly.hour !== after.weekly.hour ||
      before.weekly.minute !== after.weekly.minute
    )
  }
  if (cadence === 'monthly') {
    return (
      before.monthly.enabled !== after.monthly.enabled ||
      before.monthly.day !== after.monthly.day ||
      before.monthly.hour !== after.monthly.hour ||
      before.monthly.minute !== after.monthly.minute
    )
  }
  return (
    before.daily.enabled !== after.daily.enabled ||
    before.daily.hour !== after.daily.hour ||
    before.daily.minute !== after.daily.minute
  )
}

/**
 * Changing a schedule marks its previous slot as already sent.
 * Turning a summary on does not immediately ping for the period that already passed.
 */
export function armSchedules(
  before: NotificationPrefs,
  next: NotificationPrefs,
  now: Date,
): NotificationPrefs {
  const after = parseNotificationPrefs(next)
  const sent = { ...after.sent }
  const cadences: SummaryCadence[] = ['daily', 'weekly', 'monthly']
  for (const cadence of cadences) {
    const enabled =
      cadence === 'weekly'
        ? after.weekly.enabled
        : cadence === 'monthly'
          ? after.monthly.enabled
          : after.daily.enabled
    if (!enabled) sent[cadence] = 0
    else if (scheduleChanged(before, after, cadence))
      sent[cadence] = previousSlot(after, cadence, now)
  }
  // Bill reminders turned on or moved to a time already past today start tomorrow,
  // not with a late alert on the next open.
  if (!after.bills.enabled) sent.bills = 0
  else if (
    !before.bills.enabled ||
    before.bills.hour !== after.bills.hour ||
    before.bills.minute !== after.bills.minute
  ) {
    const slot = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      after.bills.hour,
      after.bills.minute,
    ).getTime()
    if (now.getTime() >= slot) sent.bills = slot
  }
  return { ...after, sent }
}

/** Inclusive local days covering a summary window, for Activity's custom range. */
export function filtersCoveringWindow(
  fromIso: string,
  toIso: string,
  now = new Date(),
): ActivityFilters | null {
  const from = new Date(fromIso)
  const to = new Date(toIso)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null
  const start = startOfLocalDay(from)
  let end = startOfLocalDay(to)
  const toIsMidnight =
    to.getHours() === 0 &&
    to.getMinutes() === 0 &&
    to.getSeconds() === 0 &&
    to.getMilliseconds() === 0
  if (toIsMidnight && end.getTime() > start.getTime()) {
    end = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1)
  }
  if (end < start) end = start
  const base = defaultFilters(now)
  return {
    ...base,
    filter: {
      ...base.filter,
      date: {
        preset: 'custom',
        from: formatLocalDay(start),
        to: formatLocalDay(end),
      },
    },
  }
}
