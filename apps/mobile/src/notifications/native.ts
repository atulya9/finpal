import { requireOptionalNativeModule } from 'expo'
import type { NotifyAction } from './alert'
import type { NotificationDestination } from './alert'
import { parseNotificationOpen } from './alert'
import type { ScheduledAlarm } from './schedule'

export type PresentRequest = {
  notificationId: number
  channel: 'transaction' | 'summary' | 'bills'
  title: string
  body: string
  /**
   * Transactions only: `body` split so the shade draws a bank mark beside each
   * account caption. Without `accounts`, `body` is shown as is.
   */
  bodyLead?: string
  accounts?: { iconKey: string | null; label: string }[]
  /** `#RRGGBB` for the whole title. Empty leaves it the normal text color. */
  titleColorLight: string
  titleColorDark: string
  /** Substrings of `body` that take an accent. */
  spans: { text: string; colorLight: string; colorDark: string }[]
  group: string
  /** `series`: `transactionId` is the series id and `from` its due day. */
  openKind: 'transaction' | 'range' | 'series'
  transactionId: string
  from: string
  to: string
  actions: { id: NotifyAction; title: string }[]
}

type FinpalNotifyNative = {
  readPrefs: () => Promise<string | null>
  writePrefs: (json: string) => Promise<void>
  syncSchedule: (json: string) => Promise<void>
  present: (json: string) => Promise<void>
  cancel: (id: number) => Promise<void>
  takeOpen: () => Promise<unknown>
  setUiReady: (ready: boolean) => Promise<void>
  canNotify: () => Promise<boolean>
  canExactAlarm: () => Promise<boolean>
  openExactAlarmSettings: () => Promise<void>
  openNotificationSettings: () => Promise<void>
  clearDrain: () => Promise<void>
  addListener: (
    event: 'onSummaryDue' | 'onOpen' | 'onLedger',
    listener: (body: { cadence?: string; windowAt?: number }) => void,
  ) => { remove: () => void }
}

const native = requireOptionalNativeModule<FinpalNotifyNative>('FinpalSms')

export function notificationsSupported(): boolean {
  return native?.syncSchedule != null && native.present != null
}

export async function readNativePrefs(): Promise<string | null> {
  if (!native?.readPrefs) return null
  return native.readPrefs()
}

export async function writeNativePrefs(json: string): Promise<void> {
  if (!native?.writePrefs) return
  await native.writePrefs(json)
}

export async function syncNativeSchedule(alarms: ScheduledAlarm[]): Promise<void> {
  if (!native?.syncSchedule) return
  await native.syncSchedule(JSON.stringify(alarms))
}

export async function presentNative(request: PresentRequest): Promise<void> {
  if (!native?.present) return
  await native.present(JSON.stringify(request))
}

export async function cancelNativeNotification(id: number): Promise<void> {
  if (!native?.cancel) return
  await native.cancel(id)
}

export async function takeNativeOpen(): Promise<NotificationDestination | null> {
  if (!native?.takeOpen) return null
  return parseNotificationOpen(await native.takeOpen())
}

export async function setNotifyUiReady(ready: boolean): Promise<void> {
  if (!native?.setUiReady) return
  await native.setUiReady(ready)
}

export async function canPostNotifications(): Promise<boolean> {
  if (!native?.canNotify) return false
  return native.canNotify()
}

export async function canScheduleExactAlarms(): Promise<boolean> {
  if (!native?.canExactAlarm) return true
  return native.canExactAlarm()
}

export async function openExactAlarmSettings(): Promise<void> {
  await native?.openExactAlarmSettings()
}

export async function openNotificationSettings(): Promise<void> {
  await native?.openNotificationSettings()
}

export async function clearNativeDrain(): Promise<void> {
  if (!native?.clearDrain) return
  await native.clearDrain()
}

export function subscribeSummaryDue(
  listener: (cadence: string, windowAt: number | undefined) => void,
): { remove: () => void } | null {
  if (!native?.addListener) return null
  return native.addListener('onSummaryDue', (body) => {
    if (typeof body?.cadence === 'string') listener(body.cadence, body.windowAt)
  })
}

export function subscribeNotificationOpen(listener: () => void): { remove: () => void } | null {
  if (!native?.addListener) return null
  return native.addListener('onOpen', () => listener())
}

export function subscribeNotificationLedger(listener: () => void): { remove: () => void } | null {
  if (!native?.addListener) return null
  return native.addListener('onLedger', () => listener())
}
