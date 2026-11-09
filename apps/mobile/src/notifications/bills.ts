import { loadRecurringData, setCycleMark } from '../db/recurring'
import { formatPaiseAsInr } from '../format'
import {
  addDays,
  dayOf,
  liveSnoozes,
  reminderCopy,
  reminderNotificationId,
  remindersOn,
  seriesCycles,
} from '../recurring'
import { loadSettings } from '../storage'
import { ACTION_TITLES } from './alert'
import { billSlot } from './billAlarm'
import { canPostNotifications, cancelNativeNotification, presentNative } from './native'
import type { NotificationPrefs } from './prefs'
import { loadNotificationPrefs, persist } from './store'

let posting: Promise<void> | null = null

/**
 * Write the marks queued by "Mark paid" in the shade. The native action only queues them,
 * so the ledger is written through this app's own database connection.
 */
export async function applyQueuedBillMarks(): Promise<void> {
  const queued = (await loadNotificationPrefs()).billPaid
  if (queued.length === 0) return
  for (const item of queued) {
    // A series deleted since the alert has nothing to mark.
    await setCycleMark(item.seriesId, item.dueOn, 'paid').catch(() => {})
  }
  // Read again so a mark queued while this ran is kept for the next pass.
  const latest = await loadNotificationPrefs()
  const done = new Set(queued.map((item) => `${item.seriesId}|${item.dueOn}`))
  await persist({
    ...latest,
    billPaid: latest.billPaid.filter((item) => !done.has(`${item.seriesId}|${item.dueOn}`)),
  })
}

async function hideAmounts(prefs: NotificationPrefs): Promise<boolean> {
  if (prefs.bills.hideAmounts != null) return prefs.bills.hideAmounts
  try {
    return (await loadSettings()).biometricLock
  } catch {
    return true
  }
}

async function post(now: Date): Promise<void> {
  const prefs = await loadNotificationPrefs()
  if (!prefs.bills.enabled) return
  const today = dayOf(now)
  const slot = billSlot(prefs, today)
  if (now.getTime() < slot || prefs.sent.bills >= slot) return
  const snoozes = liveSnoozes(prefs.billSnoozes, today)
  const data = await loadRecurringData(addDays(today, -40), addDays(today, 8))
  const reminders = remindersOn(data, today, today, snoozes)
  if (reminders.length > 0 && !(await canPostNotifications())) return
  const hide = await hideAmounts(prefs)
  for (const reminder of reminders) {
    const copy = reminderCopy(reminder, hide, formatPaiseAsInr)
    await presentNative({
      notificationId: reminderNotificationId(reminder.series.id, reminder.cycle.dueOn),
      channel: 'bills',
      title: copy.title,
      body: copy.body,
      titleColorLight: '',
      titleColorDark: '',
      spans: [],
      group: 'finpal-bills',
      openKind: 'series',
      transactionId: reminder.series.id,
      from: reminder.cycle.dueOn,
      to: '',
      actions: (['bill-paid', 'bill-snooze'] as const).map((id) => ({
        id,
        title: ACTION_TITLES[id],
      })),
    })
  }
  // Read again: a shade action may have added a snooze while this ran.
  const latest = await loadNotificationPrefs()
  await persist({
    ...latest,
    billSnoozes: liveSnoozes(latest.billSnoozes, addDays(today, 1)),
    sent: { ...latest.sent, bills: slot },
  })
}

/** Send today's bill reminders once, after their time. Safe to call on every open and wake. */
export function presentBillReminders(now = new Date()): Promise<void> {
  if (posting) return posting
  posting = post(now).finally(() => {
    posting = null
  })
  return posting
}

/** Take down reminders for bills that are now paid or skipped, e.g. after a payment text. */
export async function clearSettledBillReminders(now = new Date()): Promise<void> {
  const today = dayOf(now)
  // As far back as post() reaches, so a snoozed or late-statement reminder is found too.
  const data = await loadRecurringData(addDays(today, -40), addDays(today, 10))
  for (const series of data.series) {
    const cycles = seriesCycles(
      series,
      data.txns,
      data.marks,
      data.links,
      addDays(today, -40),
      addDays(today, 10),
      today,
      data.bills,
    )
    for (const cycle of cycles) {
      if (series.status !== 'active' || cycle.status === 'paid' || cycle.status === 'skipped') {
        await cancelNativeNotification(reminderNotificationId(series.id, cycle.dueOn))
      }
    }
  }
}
