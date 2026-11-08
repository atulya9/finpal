import { isDay } from '../recurring/schedule'
import type { BillSnooze } from '../recurring/reminders'

export type SummaryCadence = 'daily' | 'weekly' | 'monthly'

/** A sent slot is tracked for each summary and for bill reminders. */
export type AlarmSlot = SummaryCadence | 'bills'

export type NotificationPrefs = {
  /** Alert when a live bank text creates a new transaction. */
  perTransaction: boolean
  daily: { enabled: boolean; hour: number; minute: number }
  /** `weekday` is 0 Sunday through 6 Saturday, matching `Date.getDay`. */
  weekly: { enabled: boolean; weekday: number; hour: number; minute: number }
  /** `day` is 1–28 so every month has it. */
  monthly: { enabled: boolean; day: number; hour: number; minute: number }
  /** Recurring bill reminders, sent once a day at this time on days something is due. */
  bills: {
    enabled: boolean
    hour: number
    minute: number
    /** Null follows App lock: amounts are hidden while the lock is on. */
    hideAmounts: boolean | null
  }
  /** "Remind me tomorrow" from the shade. Written by the native action too. */
  billSnoozes: BillSnooze[]
  /** "Mark paid" from the shade, queued natively until JavaScript writes the mark. */
  billPaid: { seriesId: string; dueOn: string }[]
  /**
   * Timestamp of the slot already posted for that cadence (bills: that day's reminder time).
   * 0 means none. Used so a missed alarm is sent once, not on every open.
   */
  sent: Record<AlarmSlot, number>
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  perTransaction: false,
  daily: { enabled: false, hour: 21, minute: 0 },
  weekly: { enabled: false, weekday: 0, hour: 20, minute: 0 },
  monthly: { enabled: false, day: 1, hour: 9, minute: 0 },
  bills: { enabled: false, hour: 9, minute: 0, hideAmounts: null },
  billSnoozes: [],
  billPaid: [],
  sent: { daily: 0, weekly: 0, monthly: 0, bills: 0 },
}

export const WEEKDAYS = [
  { day: 0, short: 'Su', label: 'Sunday' },
  { day: 1, short: 'Mo', label: 'Monday' },
  { day: 2, short: 'Tu', label: 'Tuesday' },
  { day: 3, short: 'We', label: 'Wednesday' },
  { day: 4, short: 'Th', label: 'Thursday' },
  { day: 5, short: 'Fr', label: 'Friday' },
  { day: 6, short: 'Sa', label: 'Saturday' },
] as const

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback
  if (value < min || value > max) return fallback
  return value
}

function parseSnoozes(value: unknown): BillSnooze[] {
  if (!Array.isArray(value)) return []
  const out: BillSnooze[] = []
  for (const item of value.slice(-50)) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (
      typeof row.seriesId === 'string' &&
      row.seriesId &&
      typeof row.dueOn === 'string' &&
      isDay(row.dueOn) &&
      typeof row.until === 'string' &&
      isDay(row.until)
    ) {
      out.push({ seriesId: row.seriesId, dueOn: row.dueOn, until: row.until })
    }
  }
  return out
}

function parseBillPaid(value: unknown): { seriesId: string; dueOn: string }[] {
  if (!Array.isArray(value)) return []
  const out: { seriesId: string; dueOn: string }[] = []
  for (const item of value.slice(-50)) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (
      typeof row.seriesId === 'string' &&
      row.seriesId &&
      typeof row.dueOn === 'string' &&
      isDay(row.dueOn)
    ) {
      out.push({ seriesId: row.seriesId, dueOn: row.dueOn })
    }
  }
  return out
}

function sentAt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return 0
  return value
}

export function parseNotificationPrefs(raw: unknown): NotificationPrefs {
  const base = DEFAULT_NOTIFICATION_PREFS
  if (!raw || typeof raw !== 'object') {
    return {
      ...base,
      bills: { ...base.bills },
      billSnoozes: [],
      billPaid: [],
      sent: { ...base.sent },
    }
  }
  const row = raw as Partial<NotificationPrefs>
  const daily = row.daily
  const weekly = row.weekly
  const monthly = row.monthly
  const sent = row.sent
  const bills = row.bills
  return {
    perTransaction: row.perTransaction === true,
    daily: {
      enabled: daily?.enabled === true,
      hour: clampInt(daily?.hour, 0, 23, base.daily.hour),
      minute: clampInt(daily?.minute, 0, 59, base.daily.minute),
    },
    weekly: {
      enabled: weekly?.enabled === true,
      weekday: clampInt(weekly?.weekday, 0, 6, base.weekly.weekday),
      hour: clampInt(weekly?.hour, 0, 23, base.weekly.hour),
      minute: clampInt(weekly?.minute, 0, 59, base.weekly.minute),
    },
    monthly: {
      enabled: monthly?.enabled === true,
      day: clampInt(monthly?.day, 1, 28, base.monthly.day),
      hour: clampInt(monthly?.hour, 0, 23, base.monthly.hour),
      minute: clampInt(monthly?.minute, 0, 59, base.monthly.minute),
    },
    bills: {
      enabled: bills?.enabled === true,
      hour: clampInt(bills?.hour, 0, 23, base.bills.hour),
      minute: clampInt(bills?.minute, 0, 59, base.bills.minute),
      hideAmounts: typeof bills?.hideAmounts === 'boolean' ? bills.hideAmounts : null,
    },
    billSnoozes: parseSnoozes(row.billSnoozes),
    billPaid: parseBillPaid(row.billPaid),
    sent: {
      daily: sentAt(sent?.daily),
      weekly: sentAt(sent?.weekly),
      monthly: sentAt(sent?.monthly),
      bills: sentAt(sent?.bills),
    },
  }
}

export function formatClock(hour: number, minute: number): string {
  const h = ((hour % 24) + 24) % 24
  const shown = h % 12 || 12
  const suffix = h < 12 ? 'am' : 'pm'
  return `${shown}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function weekdayLabel(weekday: number): string {
  return WEEKDAYS.find((item) => item.day === weekday)?.label ?? 'Sunday'
}

/** Short value for the Customize row. */
export function notificationPrefsLabel(prefs: NotificationPrefs): string {
  const parts: string[] = []
  if (prefs.perTransaction) parts.push('Each transaction')
  if (prefs.daily.enabled) parts.push('Daily')
  if (prefs.weekly.enabled) parts.push('Weekly')
  if (prefs.monthly.enabled) parts.push('Monthly')
  if (prefs.bills.enabled) parts.push('Bills')
  if (parts.length === 1) return parts[0] ?? 'Off'
  return parts.length > 1 ? `${parts.length} on` : 'Off'
}
