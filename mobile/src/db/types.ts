export type TxDirection = 'debit' | 'credit'
export type TxKind = 'spend' | 'income' | 'transfer' | 'unknown'
export type TxOrigin = 'manual' | 'sms' | 'notification' | 'share'
export type TxInstrument = 'upi' | 'card' | 'neft' | 'imps' | 'cash' | 'other'
export type TxConfidence = 'high' | 'medium' | 'low'

export type CategoryKind = 'spend' | 'income' | 'either'
export type AccountType = 'cash' | 'bank' | 'credit_card' | 'wallet' | 'other'
/** How a budget window recurs. `none` is a single custom start–end range. */
export type BudgetRepeat = 'none' | 'monthly' | 'yearly'

/** Shipped logo keys. Unknown / custom accounts use `emoji` instead. */
export const ACCOUNT_ICON_KEYS = [
  'cash',
  'hdfc',
  'sbi',
  'icici',
  'axis',
  'gpay',
  'phonepe',
] as const

export type AccountIconKey = (typeof ACCOUNT_ICON_KEYS)[number]

export type TransactionRow = {
  id: string
  amount_paise: number
  direction: TxDirection
  kind: TxKind
  origin: TxOrigin
  origin_ref: string | null
  received_at: string
  created_at: string
  updated_at: string
  account_id: string | null
  counterparty_account_id: string | null
  category_id: string | null
  merchant: string | null
  note: string | null
  instrument: TxInstrument | null
  upi_ref: string | null
  account_last4: string | null
  balance_after_paise: number | null
  confidence: TxConfidence
  confirmed_at: string | null
  ignored_at: string | null
}

export type CategoryRow = {
  id: string
  name: string
  emoji: string | null
  kind: CategoryKind
  sort_order: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

export type LabelRow = {
  id: string
  name: string
  sort_order: number
  created_at: string
  updated_at: string
}

export type AccountRow = {
  id: string
  name: string
  type: AccountType
  institution: string | null
  last4: string | null
  icon_key: string | null
  emoji: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
}

export type BudgetRow = {
  id: string
  category_id: string | null
  amount_paise: number
  repeat: BudgetRepeat
  starts_at: string
  ends_at: string | null
  color: string
  display_order: number | null
  created_at: string
  updated_at: string
}
