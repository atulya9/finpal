import { loadRecurringData } from '../db/recurring'
import { addDays, dayOf, liveSnoozes, nextReminderDay, splitDay, type Day } from '../recurring'
import type { NotificationPrefs } from './prefs'
import type { ScheduledAlarm } from './schedule'

/** The reminder time on a local day, as epoch ms. */
export function billSlot(prefs: NotificationPrefs, day: Day): number {
  const { year, month, date } = splitDay(day)
  return new Date(year, month, date, prefs.bills.hour, prefs.bills.minute, 0, 0).getTime()
}

/** Days ahead the next alarm looks. A later reminder is armed by a later open or wake. */
const HORIZON = 62

/**
 * The next reminder time with something to send, or null. Today counts while its time is
 * still ahead and it has not been sent. Paid bills found by then are dropped at send time.
 */
export async function nextBillAlarm(
  prefs: NotificationPrefs,
  now = new Date(),
): Promise<ScheduledAlarm | null> {
  if (!prefs.bills.enabled) return null
  const today = dayOf(now)
  const todayOpen =
    billSlot(prefs, today) > now.getTime() && prefs.sent.bills !== billSlot(prefs, today)
  const from = todayOpen ? today : addDays(today, 1)
  const data = await loadRecurringData(today, addDays(today, HORIZON))
  const next = nextReminderDay(data, from, today, liveSnoozes(prefs.billSnoozes, today), HORIZON)
  return next ? { cadence: 'bills', at: billSlot(prefs, next) } : null
}
