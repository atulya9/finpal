import type { TxInstrument } from '../db/types'

/**
 * A condition on an already-read SMS. Amount is only a filter.
 * The parser remains the only writer of the rupee amount.
 */
export type SmsRuleWhen = {
  senderPrefixes?: string[]
  /** Any fragment may match. Matching is on whole words, or on the VPA handle. */
  merchantContains?: string[]
  /** Normalized merchant words are exactly this name. Legal suffixes are ignored. */
  merchantIs?: string
  accountLast4?: string
  direction?: 'debit' | 'credit'
  instrument?: TxInstrument
  amountMinPaise?: number
  amountMaxPaise?: number
  /** Amount is strictly below this. */
  amountLessThanPaise?: number
  /** Amount is strictly above this. */
  amountGreaterThanPaise?: number
  amountIsPaise?: number
  bodyContains?: string
  bodyIs?: string
}

export type SmsRuleThen =
  | {
      action: 'label'
      /** Name shown on the row. The bank's text stays in `merchant`. */
      merchant?: string
      category?: string
      /** Extra tag from the labels catalog. */
      label?: string
      /** Saved account this row should use. */
      accountId?: string
    }
  | { action: 'ignore' }
  | { action: 'transfer' }
  | { action: 'review' }

export type SmsRule = {
  id: string
  when: SmsRuleWhen
  then: SmsRuleThen
  source: 'user' | 'shipped'
}

/** What enrichment is allowed to change. The amount is absent on purpose. */
export type SmsEnrichment = {
  action: 'keep' | 'ignore' | 'review' | 'transfer'
  /** Null keeps the merchant the bank printed. */
  displayMerchant: string | null
  categoryName: string | null
  labelName: string | null
  accountId: string | null
  ruleId: string | null
}

export type SmsEnrichmentFacts = {
  family: string | null
  header: string | null
  body: string
  merchant: string | null
  accountLast4: string | null
  direction: 'debit' | 'credit' | null
  instrument: TxInstrument | null
  amountPaise: number | null
}
