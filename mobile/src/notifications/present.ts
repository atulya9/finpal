import { getDb } from '../db/client'
import type { TxDirection, TxKind } from '../db/types'
import {
  ACTION_TITLES,
  SUMMARY_NOTIFICATION_IDS,
  notificationTextColors,
  summaryActions,
  transactionAlert,
  transactionNotificationId,
  type RegisteredTxn,
} from './alert'
import { canPostNotifications, presentNative } from './native'
import type { SummaryCadence } from './prefs'
import { summaryWindow } from './schedule'
import { summarizeWindow, summaryNotification, type SummaryTxn } from './summary'
import { loadNotificationPrefs, markSummarySent } from './store'

const posting = new Set<string>()

const TX_KINDS: readonly TxKind[] = ['spend', 'income', 'transfer', 'unknown']

function parseKind(value: string, direction: TxDirection): TxKind {
  if (value === 'invest') return 'transfer'
  if ((TX_KINDS as readonly string[]).includes(value)) return value as TxKind
  return direction === 'credit' ? 'income' : 'spend'
}

export async function findRegisteredSms(messageId: string): Promise<RegisteredTxn | null> {
  const db = await getDb()
  const row = await db.getFirstAsync<{
    id: string
    amount_paise: number
    direction: TxDirection
    kind: string
    note: string | null
    merchant: string | null
    confirmed_at: string | null
    ignored_at: string | null
  }>(
    `SELECT id, amount_paise, direction, kind, note, merchant, confirmed_at, ignored_at
     FROM transactions
     WHERE origin = 'sms' AND origin_ref = ?`,
    messageId,
  )
  if (!row) return null
  const direction = row.direction === 'credit' ? 'credit' : 'debit'
  return {
    id: row.id,
    amountPaise: row.amount_paise,
    kind: parseKind(row.kind, direction),
    direction,
    note: row.note ?? '',
    merchant: row.merchant,
    confirmed: row.confirmed_at != null,
    ignored: row.ignored_at != null,
  }
}

export async function presentTransaction(row: RegisteredTxn): Promise<void> {
  const alert = transactionAlert(row)
  if (!alert) return
  await presentNative({
    notificationId: transactionNotificationId(row.id),
    channel: 'transaction',
    title: alert.title,
    body: alert.body,
    titleColorLight: notificationTextColors(row)?.light ?? '',
    titleColorDark: notificationTextColors(row)?.dark ?? '',
    spans: [],
    group: 'finpal-txn',
    openKind: 'transaction',
    transactionId: row.id,
    from: '',
    to: '',
    actions: alert.actions.map((id) => ({ id, title: ACTION_TITLES[id] })),
  })
}

async function loadSummaryRows(from: Date, to: Date): Promise<SummaryTxn[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<{
    amount_paise: number
    direction: string
    kind: string
    ignored_at: string | null
    confirmed_at: string | null
    received_at: string
  }>(
    `SELECT amount_paise, direction, kind, ignored_at, confirmed_at, received_at
     FROM transactions
     WHERE origin = 'sms' AND received_at >= ? AND received_at < ?`,
    from.toISOString(),
    to.toISOString(),
  )
  return rows.map((row) => {
    const direction = row.direction === 'credit' ? 'credit' : 'debit'
    return {
      origin: 'sms' as const,
      amountPaise: row.amount_paise,
      kind: parseKind(row.kind, direction),
      direction,
      ignored: row.ignored_at != null,
      confirmed: row.confirmed_at != null,
      receivedAt: row.received_at,
    }
  })
}

/** Post one summary for the slot at `slot`. Skips an empty period and a slot already sent. */
export async function presentSummary(cadence: SummaryCadence, slot: number): Promise<void> {
  const at = new Date(slot)
  if (Number.isNaN(at.getTime())) return
  const key = `${cadence}:${slot}`
  if (posting.has(key)) return
  posting.add(key)
  try {
    await postSummary(cadence, slot, at)
  } finally {
    posting.delete(key)
  }
}

async function postSummary(cadence: SummaryCadence, slot: number, at: Date): Promise<void> {
  const prefs = await loadNotificationPrefs()
  if (prefs.sent[cadence] === slot) return
  const window = summaryWindow(cadence, at)
  if (window.from.getTime() >= window.to.getTime()) return
  const totals = summarizeWindow(await loadSummaryRows(window.from, window.to), window)
  if (!totals) {
    await markSummarySent(cadence, slot)
    return
  }
  if (!(await canPostNotifications())) return
  const copy = summaryNotification(cadence, window, totals)
  const actions = summaryActions(cadence).map((id) => ({ id, title: ACTION_TITLES[id] }))
  await presentNative({
    notificationId: SUMMARY_NOTIFICATION_IDS[cadence],
    channel: 'summary',
    title: copy.title,
    body: copy.body,
    titleColorLight: '',
    titleColorDark: '',
    spans: copy.spans.map((span) => ({
      text: span.text,
      colorLight: span.light,
      colorDark: span.dark,
    })),
    group: '',
    openKind: 'range',
    transactionId: '',
    from: window.from.toISOString(),
    to: window.to.toISOString(),
    actions,
  })
  await markSummarySent(cadence, slot)
}
