/**
 * UI projection of a visible ledger row (Add / Activity).
 * Full SQLite shape: `TransactionRow` in `src/db/types.ts`.
 * Money is always integer **paise** (1 rupee = 100 paise).
 */
export type TxDirection = 'debit' | 'credit'

export type ManualTransaction = {
  id: string
  /** Amount in paise (non-negative integer). */
  amountPaise: number
  direction: TxDirection
  /** Free-text note (optional remainder after amount/category). */
  note: string
  /** Single category name (e.g. travel). Empty if unset. */
  category: string
  categoryEmoji: string | null
  /** Extra names from the labels catalog. */
  labels: string[]
  /** ISO-8601 */
  createdAt: string
}

export type StartupView = 'entry' | 'activity'
