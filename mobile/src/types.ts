import type { AccountType, TxKind } from './db/types'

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
  /** Single category name (e.g. travel). Empty if unset. */
  category: string
  categoryEmoji: string | null
  /** Extra names from the labels catalog. */
  labels: string[]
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
  /** ISO-8601 */
  createdAt: string
}

export type StartupView = 'entry' | 'activity'
