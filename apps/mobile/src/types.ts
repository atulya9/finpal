import type { AccountType, TxInstrument, TxKind } from './db/types'
import type { SmsEnrichment } from './sms/smsRule'

export type TransactionEnrichment = {
  merchantId: string | null
  merchantKey: string | null
  merchantName: string | null
  remembered: boolean
  sourceDirection?: TxDirection | null
  fields: SmsEnrichment['fields']
}

/**
 * UI projection of a visible ledger row (Add / Activity).
 * Full SQLite shape: `TransactionRow` in `src/db/types.ts`.
 * Money is always integer **paise** (1 rupee = 100 paise).
 */
export type TxDirection = 'debit' | 'credit'
export type { TxKind }
export type TxPurpose = Exclude<TxKind, 'unknown'>

export type ManualTransaction = {
  id: string
  /** Amount in paise (non-negative integer). */
  amountPaise: number
  direction: TxDirection
  /** Why the money moved. Unknown rows fall back to direction. */
  kind: TxKind
  /** Free-text note (optional remainder after amount/category). */
  note: string
  /** Counterparty as the bank printed it, when the note shows another name. */
  merchant?: string | null
  /** How the bank moved the money, when the row was captured from a message. */
  instrument?: TxInstrument | null
  enrichment?: TransactionEnrichment
  /** Single category name (e.g. travel). Empty if unset. */
  category: string
  /** Catalog id for `category`. Null when unset. */
  categoryId: string | null
  categoryEmoji: string | null
  /** Extra names from the labels catalog. */
  labels: string[]
  /** Catalog ids of `labels`, in order. A name not saved to the catalog yet has no id here. */
  labelIds: string[]
  /** Ledger account this txn was paid from / into. */
  accountId: string | null
  accountName: string
  accountInstitution: string | null
  accountIconKey: string | null
  accountLast4: string | null
  accountType: AccountType | null
  /** Other side of a transfer. */
  counterpartyAccountId: string | null
  counterpartyAccountName: string
  counterpartyAccountInstitution: string | null
  counterpartyAccountIconKey: string | null
  counterpartyAccountLast4: string | null
  counterpartyAccountType: AccountType | null
  /** Soft-hidden from totals; still listed when the filter allows it. */
  ignored: boolean
  /**
   * False when an SMS is stored for review and has not been booked.
   * Missing means confirmed, so hand-built fixtures still count.
   */
  confirmed?: boolean
  /** Bank texts linked to this row, oldest first. Empty when it was added by hand. */
  smsTexts: { sender: string; body: string }[]
  /**
   * Stable reference that survives an SMS reload: `sms:<message id>` for SMS rows,
   * `tx:<id>` for manual ones. Missing on hand-built fixtures.
   */
  originRef?: string
  /** ISO-8601 */
  createdAt: string
}

export type StartupView = 'entry' | 'activity'
