import type { TxDirection, TxKind } from '../db/types'
import { formatPaiseAsInr, NO_ACCOUNT_LABEL } from '../format'
import { darkColors, lightColors } from '../theme'
import { purposeOf } from '../txnKind'
import type { SummaryCadence } from './prefs'

export type NotifyAction = 'ignore' | 'confirm' | 'ignore-all' | 'bill-paid' | 'bill-snooze'

/** Summaries open Activity. They do not change the ledger from the shade. */
export function summaryActions(_cadence: SummaryCadence): NotifyAction[] {
  return []
}

export const ACTION_TITLES: Record<NotifyAction, string> = {
  ignore: 'Mark as ignored',
  confirm: 'Confirm',
  'ignore-all': 'Ignore all',
  'bill-paid': 'Mark paid',
  'bill-snooze': 'Remind me tomorrow',
}

/**
 * Title and amount colors. Light and dark match Activity's accents so the
 * text stays readable on a light or dark shade. Summaries keep the system color.
 */
export function notificationTextColors(
  row: { kind: TxKind; direction: TxDirection } | 'summary',
): { light: string; dark: string } | null {
  if (row === 'summary') return null
  const purpose = purposeOf(row)
  if (purpose === 'income') return { light: lightColors.credit, dark: darkColors.credit }
  if (purpose === 'transfer') return { light: lightColors.text, dark: darkColors.text }
  return { light: lightColors.debit, dark: darkColors.debit }
}

/** Android notification ids. Summaries stay below the per-transaction range. */
export const SUMMARY_NOTIFICATION_IDS = {
  daily: 71001,
  weekly: 71002,
  monthly: 71003,
} as const

export function transactionNotificationId(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(i)) | 0
  }
  const positive = hash === -2147483648 ? 0 : Math.abs(hash)
  return 80_000 + (positive % 1_000_000)
}

export type RegisteredTxn = {
  id: string
  amountPaise: number
  kind: TxKind
  direction: TxDirection
  note: string
  merchant: string | null
  confirmed: boolean
  ignored: boolean
  /** Activity caption: last 4, custom name, or from → to on a transfer. */
  accountLabel?: string
  /** The sides behind `accountLabel`, so the shade can draw each bank mark beside its caption. */
  accounts?: AlertAccount[]
}

/** One side of the account caption. `iconKey` is `accounts.icon_key`. */
export type AlertAccount = { iconKey: string | null; label: string }

/**
 * The account sides a card shows, in caption order. A transfer shows from → to, with an
 * unset side as "No account" so the direction stays readable; anything else shows only
 * its own account, never the counterparty.
 */
export function alertAccounts(
  kind: TxKind,
  from: { iconKey: string | null; label: string | null },
  to: { iconKey: string | null; label: string | null },
): AlertAccount[] {
  if (kind === 'transfer') {
    if (!from.label && !to.label) return []
    const unset = { iconKey: null, label: NO_ACCOUNT_LABEL }
    return [from, to].map((side) =>
      side.label ? { iconKey: side.iconKey, label: side.label } : unset,
    )
  }
  return from.label ? [{ iconKey: from.iconKey, label: from.label }] : []
}

/**
 * A per-transaction alert is only for a live text that created this row.
 * Manual entries, inbox reloads, and a second text merged into a transfer do not alert.
 */
export function shouldNotifyRegistration(input: {
  source: string | undefined
  booked: boolean
  originRef: string | null
  messageId: string
  ignored: boolean
}): boolean {
  return (
    input.source === 'live' &&
    input.booked &&
    input.messageId.length > 0 &&
    input.originRef === input.messageId &&
    !input.ignored
  )
}

/** Same sign as an Activity amount. Transfers have none. */
function signedAmount(row: RegisteredTxn): string {
  const amount = formatPaiseAsInr(row.amountPaise)
  const purpose = purposeOf(row)
  if (purpose === 'income') return `+${amount}`
  if (purpose === 'spend') return `−${amount}`
  return amount
}

/** The line under the amount, before the account. A review says so, then the name. */
function leadFor(row: RegisteredTxn): string {
  const name = row.note.trim() || row.merchant?.trim() || ''
  const parts: string[] = []
  if (!row.confirmed) parts.push('Needs Review')
  if (name) parts.push(name)
  else if (row.confirmed) {
    const purpose = purposeOf(row)
    parts.push(purpose === 'income' ? 'Income' : purpose === 'transfer' ? 'Transfer' : 'Expense')
  }
  return parts.join(' · ')
}

/** The line under the amount. A review says so, then the name, then the account. */
function descriptionFor(row: RegisteredTxn): string {
  const account = row.accountLabel?.trim() ?? ''
  return [leadFor(row), account].filter(Boolean).join(' · ')
}

/**
 * The same line split for the shade: `lead`, then each account side with its mark.
 * Empty `accounts` means the line is plain text.
 */
export function alertLine(row: RegisteredTxn): { lead: string; accounts: AlertAccount[] } {
  const accounts = (row.accounts ?? [])
    .map((side) => ({ iconKey: side.iconKey, label: side.label.trim() }))
    .filter((side) => side.label.length > 0)
  return { lead: leadFor(row), accounts }
}

export function transactionAlert(
  row: RegisteredTxn,
): { title: string; body: string; actions: NotifyAction[] } | null {
  if (row.ignored || !row.id) return null
  return {
    title: signedAmount(row),
    body: descriptionFor(row),
    actions: row.confirmed ? ['ignore'] : ['confirm', 'ignore'],
  }
}

export type NotificationDestination =
  | { kind: 'transaction'; id: string }
  | { kind: 'range'; from: string; to: string }
  | { kind: 'series'; id: string }

export function parseNotificationOpen(raw: unknown): NotificationDestination | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  if (
    row.openKind === 'transaction' &&
    typeof row.transactionId === 'string' &&
    row.transactionId
  ) {
    return { kind: 'transaction', id: row.transactionId }
  }
  if (row.openKind === 'series' && typeof row.transactionId === 'string' && row.transactionId) {
    return { kind: 'series', id: row.transactionId }
  }
  if (
    row.openKind === 'range' &&
    typeof row.from === 'string' &&
    row.from &&
    typeof row.to === 'string' &&
    row.to
  ) {
    return { kind: 'range', from: row.from, to: row.to }
  }
  return null
}
