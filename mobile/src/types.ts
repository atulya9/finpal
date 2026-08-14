/**
 * Manual tracker row (v0).
 * Money is always integer **paise** (1 rupee = 100 paise).
 */
export type TxDirection = 'debit' | 'credit'

export type ManualTransaction = {
  id: string
  /** Amount in paise (non-negative integer). */
  amountPaise: number
  direction: TxDirection
  /** Free-text note (optional remainder after amount/labels). */
  note: string
  /** One or more labels (e.g. travel, shopping). */
  labels: string[]
  /** ISO-8601 */
  createdAt: string
}

/** Seed labels shown until the user builds their own recents. */
export const DEFAULT_LABELS = [
  'shopping',
  'groceries',
  'travel',
  'food',
  'bills',
  'other',
] as const

export type StartupView = 'entry' | 'activity'
