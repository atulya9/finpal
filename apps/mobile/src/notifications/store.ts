import AsyncStorage from '@react-native-async-storage/async-storage'
import { nextBillAlarm } from './billAlarm'
import { parseNotificationPrefs, type AlarmSlot, type NotificationPrefs } from './prefs'
import { readNativePrefs, syncNativeSchedule, writeNativePrefs } from './native'
import { armSchedules, missedSummarySlots, scheduledAlarms } from './schedule'

const STORAGE_KEY = 'finpal.notifications.v1'

export async function loadNotificationPrefs(): Promise<NotificationPrefs> {
  try {
    const native = await readNativePrefs()
    if (native) return parseNotificationPrefs(JSON.parse(native) as unknown)
  } catch {
    // Fall through to AsyncStorage. A bad native blob must not block the screen.
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    return parseNotificationPrefs(raw ? (JSON.parse(raw) as unknown) : null)
  } catch {
    return parseNotificationPrefs(null)
  }
}

export async function persist(prefs: NotificationPrefs): Promise<void> {
  const json = JSON.stringify(prefs)
  await writeNativePrefs(json)
  await AsyncStorage.setItem(STORAGE_KEY, json)
}

export async function syncNotificationAlarms(
  prefs: NotificationPrefs,
  now = new Date(),
): Promise<void> {
  const alarms = scheduledAlarms(prefs, now)
  // Bill reminders need the ledger. A failure leaves summaries armed; the next open retries.
  const bill = await nextBillAlarm(prefs, now).catch(() => null)
  if (bill) alarms.push(bill)
  await syncNativeSchedule(alarms)
}

/** User save. Rearms a schedule that changed so it does not ping for a period already over. */
export async function saveNotificationPrefs(
  previous: NotificationPrefs,
  next: NotificationPrefs,
  now = new Date(),
): Promise<NotificationPrefs> {
  // A screen holds the prefs it loaded. Alarms and shade actions may have written since:
  // keep their sent times, snoozes and queued Mark paid taps, take only the settings.
  const stored = await loadNotificationPrefs()
  const merged = {
    ...next,
    sent: stored.sent,
    billSnoozes: stored.billSnoozes,
    billPaid: stored.billPaid,
  }
  const armed = armSchedules(previous, merged, now)
  await persist(armed)
  await syncNotificationAlarms(armed, now)
  return armed
}

export async function markSummarySent(
  cadence: AlarmSlot,
  slot: number,
): Promise<NotificationPrefs> {
  const prefs = await loadNotificationPrefs()
  if (prefs.sent[cadence] === slot) return prefs
  const next = { ...prefs, sent: { ...prefs.sent, [cadence]: slot } }
  await persist(next)
  return next
}

export async function missedSummaries(now = new Date()) {
  return missedSummarySlots(await loadNotificationPrefs(), now)
}
