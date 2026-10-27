import type { TxInstrument } from '../db/types'
import type { TxPurpose } from '../types'
import type { MerchantCategoryKey } from './merchantCatalog'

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
  /** Existing local labels remembered for this merchant; rule labels are additive. */
  labelIds?: string[]
  accountId: string | null
  ruleId: string | null
  merchantId?: string | null
  merchantKey?: string | null
  catalogueVersion?: number
  categoryKey?: MerchantCategoryKey | null
  /** A saved local category, including an explicit cleared category. */
  categoryId?: string | null
  kind?: TxPurpose
  /** The catalogue's own type for this merchant, kept after an edit overrides `kind`. */
  suggestedKind?: TxPurpose
  ignored?: boolean
  sourceDirection?: 'debit' | 'credit' | null
  fields?: Partial<
    Record<
      'displayMerchant' | 'category' | 'label' | 'account' | 'kind' | 'ignored',
      EnrichmentEvidence
    >
  >
}

export type EnrichmentEvidence = {
  source: 'catalogue' | 'rule' | 'remembered' | 'edit' | 'raw'
  id: string | null
  confidence: 'high' | 'unknown'
  reason: string
}

/** Presence is significant: null explicitly clears a field instead of falling back. */
export type EnrichmentValues = {
  displayMerchant?: string | null
  categoryId?: string | null
  kind?: TxPurpose
  ignored?: boolean
}

export type MerchantPreference = EnrichmentValues & { key: string; labelIds?: string[] }

export type SmsEnrichmentFacts = {
  family: string | null
  header: string | null
  body: string
  merchant: string | null
  accountLast4: string | null
  direction: 'debit' | 'credit' | null
  instrument: TxInstrument | null
  amountPaise: number | null
  kind?: 'spend' | 'income' | 'transfer' | 'unknown'
}
