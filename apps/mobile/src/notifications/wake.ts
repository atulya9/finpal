import { drainIfAllowed } from '../sms/inbox'
import { applyQueuedBillMarks, clearSettledBillReminders, presentBillReminders } from './bills'
import { clearNativeDrain } from './native'
import type { NotificationPrefs, SummaryCadence } from './prefs'
import { presentSummary } from './present'
import { previousDaily, previousMonthly, previousWeekly } from './schedule'
import { loadNotificationPrefs, missedSummaries, syncNotificationAlarms } from './store'

const CADENCES = new Set<SummaryCadence>(['daily', 'weekly', 'monthly'])

let chain: Promise<void> = Promise.resolve()

function isCadence(value: string): value is SummaryCadence {
  return CADENCES.has(value as SummaryCadence)
}

function slotFor(
  prefs: NotificationPrefs,
  cadence: SummaryCadence,
  windowAt: number | undefined,
  now: Date,
): number {
  if (windowAt && windowAt > 0) return windowAt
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

async function wakeOnce(cadence: string, windowAt: number | undefined): Promise<void> {
  await drainIfAllowed(() => {})
  // The queue is empty now. Drop the retry the SMS receiver armed, so it does not wake again.
  await clearNativeDrain()
  if (isCadence(cadence)) {
    const prefs = await loadNotificationPrefs()
    const enabled =
      cadence === 'daily'
        ? prefs.daily.enabled
        : cadence === 'weekly'
          ? prefs.weekly.enabled
          : prefs.monthly.enabled
    const slot = slotFor(prefs, cadence, windowAt, new Date())
    if (enabled && prefs.sent[cadence] !== slot) await presentSummary(cadence, slot)
  }
  // After the drain, so a bill paid by a text that just arrived is not reminded.
  await applyQueuedBillMarks().catch(() => {})
  await clearSettledBillReminders().catch(() => {})
  if (cadence === 'bills') await presentBillReminders().catch(() => {})
  await syncNotificationAlarms(await loadNotificationPrefs())
}

/** Drain queued texts, post a summary when this wake is one, then arm the next alarm. */
export function runNotificationWake(cadence: string, windowAt?: number): Promise<void> {
  const run = chain.then(
    () => wakeOnce(cadence, windowAt),
    () => wakeOnce(cadence, windowAt),
  )
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/** Send the latest summary whose alarm did not run, and today's bill reminders, once. */
export async function catchUpMissedSummaries(now = new Date()): Promise<void> {
  const missed = await missedSummaries(now)
  for (const slot of missed) {
    if (slot.cadence !== 'bills') await presentSummary(slot.cadence, slot.at)
  }
  await applyQueuedBillMarks().catch(() => {})
  await clearSettledBillReminders(now).catch(() => {})
  await presentBillReminders(now).catch(() => {})
}
