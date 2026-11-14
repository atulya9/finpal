import type { AgeBand, ParentsAgeBand } from '../taxConcepts'
import type { TaxYear } from '../taxYear'

/**
 * What the app sends to finpal.site (#119 §7). Plain data, before compression and
 * encryption. Money is integer paise. Data minimisation: no SMS bodies, no UPI or bank
 * references, no account numbers or last-4 digits, no balances, no free-text notes on rows.
 */

export type HandoffRegimeIntent = 'new' | 'old' | 'undecided'

export type HandoffProfile = {
  ageBand: AgeBand
  parentsAgeBand: ParentsAgeBand
  /** HRA 50% vs 40%. Null when the person has not answered. */
  metro: boolean | null
  regimeIntent: HandoffRegimeIntent
}

/** `totals`: concept totals only. `transactions`: also the rows behind them. */
export type HandoffInclude = 'totals' | 'transactions'

export type HandoffConcept = {
  /** A concept id such as `deduction.investments`. A string: a newer app may know more ids. */
  id: string
  /** A saved filter is linked. */
  mapped: boolean
  /** Matched rows plus the manual amount. */
  totalPaise: number
  manualPaise: number
  manualNote?: string
  /** How many ledger rows make up the matched part, in either mode. */
  transactionCount: number
  /** Those rows, when the export includes transactions; empty for totals only. */
  transactionIds: string[]
}

export type HandoffTransaction = {
  id: string
  /** Local day, `YYYY-MM-DD`. */
  date: string
  amountPaise: number
  direction: 'debit' | 'credit'
  kind: 'spend' | 'income' | 'transfer'
  merchant?: string
  /** Category name, not id. */
  category?: string
  /** Label names. */
  labels?: string[]
  /** Account display name only. */
  account?: string
}

export type HandoffMonthlySpend = {
  /** `YYYY-MM`. */
  month: string
  spendPaise: number
}

export type HandoffV1 = {
  v: 1
  /** ISO-8601. */
  createdAt: string
  app: { version: string; schemaVersion: number }
  taxYear: TaxYear
  include: HandoffInclude
  profile: HandoffProfile
  concepts: HandoffConcept[]
  /** Only rows that concepts reference. Empty for totals only. */
  transactions: HandoffTransaction[]
  /** Spending per month of the tax year, for FIRE. */
  monthlySpend?: HandoffMonthlySpend[]
}

/** The newest payload this build reads and writes. */
export type HandoffPayload = HandoffV1
