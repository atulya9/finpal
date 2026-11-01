import { isAccountType } from '../db/accountFields'
import { getDb } from '../db/client'
import type { TxDirection, TxKind } from '../db/types'
import { formatAccountRoute, formatTxnAccount } from '../format'
import {
  ACTION_TITLES,
  alertAccounts,
  alertLine,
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
    account_name: string | null
    account_institution: string | null
    account_last4: string | null
    account_icon_key: string | null
    account_type: string | null
    counterparty_name: string | null
    counterparty_institution: string | null
    counterparty_last4: string | null
    counterparty_icon_key: string | null
    counterparty_type: string | null
  }>(
    `SELECT t.id, t.amount_paise, t.direction, t.kind, t.note, t.merchant, t.confirmed_at, t.ignored_at,
       a.name AS account_name, a.institution AS account_institution,
       COALESCE(a.last4, t.account_last4) AS account_last4,
       a.icon_key AS account_icon_key, a.type AS account_type,
       c.name AS counterparty_name, c.institution AS counterparty_institution, c.last4 AS counterparty_last4,
       c.icon_key AS counterparty_icon_key, c.type AS counterparty_type
     FROM transactions t
     LEFT JOIN accounts a ON a.id = t.account_id
     LEFT JOIN accounts c ON c.id = t.counterparty_account_id
     WHERE t.origin = 'sms' AND t.origin_ref = ?`,
    messageId,
  )
  if (!row) return null
  const direction = row.direction === 'credit' ? 'credit' : 'debit'
  const kind = parseKind(row.kind, direction)
  const from = accountCaption(
    row.account_name,
    row.account_institution,
    row.account_last4,
    row.account_icon_key,
    row.account_type,
  )
  const to = accountCaption(
    row.counterparty_name,
    row.counterparty_institution,
    row.counterparty_last4,
    row.counterparty_icon_key,
    row.counterparty_type,
  )
  const accountLabel = kind === 'transfer' ? formatAccountRoute(from, to) : from
  const accounts = alertAccounts(
    kind,
    { iconKey: row.account_icon_key, label: from },
    { iconKey: row.counterparty_icon_key, label: to },
  )
  return {
    id: row.id,
    amountPaise: row.amount_paise,
    kind,
    direction,
    note: row.note ?? '',
    merchant: row.merchant,
    confirmed: row.confirmed_at != null,
    ignored: row.ignored_at != null,
    accountLabel: accountLabel ?? undefined,
    accounts,
  }
}

function accountCaption(
  name: string | null,
  institution: string | null,
  last4: string | null,
  iconKey: string | null,
  type: string | null,
): string | null {
  if (!name && !last4 && !iconKey) return null
  return formatTxnAccount(
    {
      name: name ?? '',
      institution,
      last4,
      iconKey,
      type: type && isAccountType(type) ? type : null,
    },
    { fallback: 'bank' },
  )
}

/** True when a card was posted. */
export async function presentTransaction(
  row: RegisteredTxn,
  notificationKey = row.id,
): Promise<boolean> {
  const alert = transactionAlert(row)
  if (!alert) return false
  const line = alertLine(row)
  await presentNative({
    notificationId: transactionNotificationId(notificationKey),
    channel: 'transaction',
    title: alert.title,
    body: alert.body,
    bodyLead: line.lead,
    accounts: line.accounts,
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
  return true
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
