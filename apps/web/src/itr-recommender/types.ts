/** Indian ITR forms applicable to individuals (simplified scope). */
export type ItrForm = 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4'

export type ItrResidency = 'resident' | 'rnor' | 'nonResident'

export interface ItrProfileInput {
  /** Gross salary / pension for the year. */
  salaryIncome?: number
  /** Interest, dividends, family pension, etc. (simplified other sources). */
  otherIncome?: number
  /**
   * Net income/(loss) from house property included in total income estimate.
   * Count of properties is separate for form eligibility.
   */
  housePropertyIncome?: number
  /** Number of house properties (self-occupied + let-out). */
  housePropertyCount?: number
  /** Business / profession net (profit or loss; regular books or presumptive). */
  businessIncome?: number
  /** Whether business income is under Section 44AD / 44ADA / 44AE (presumptive). */
  usesPresumptiveTaxation?: boolean
  /** Long-term capital gains u/s 112A (listed equity/units with STT). */
  ltcg112A?: number
  /** Any other capital gains (STCG, other LTCG, etc.). */
  otherCapitalGains?: number
  /** Agricultural income above ₹5,000. */
  agriculturalIncomeAbove5k?: boolean
  residency?: ItrResidency
  isCompanyDirector?: boolean
  heldUnlistedEquityShares?: boolean
  hasForeignAssetsOrIncome?: boolean
  hasBroughtForwardLoss?: boolean
  hasEsopTaxDeferred?: boolean
  /**
   * Optional override for total income. If omitted, estimated from income heads
   * (conservative for the ₹50 lakh ITR-1/4 ceiling).
   */
  totalIncomeOverride?: number
}

export interface ItrDisqualification {
  code: string
  message: string
  /** Forms this rule blocks. */
  blocks: ItrForm[]
}

export interface ItrRecommendation {
  /** Primary form the taxpayer should consider. */
  recommended: ItrForm
  /** Human-readable form name. */
  formLabel: string
  /** Short why this form. */
  summary: string
  /** Detailed reasons supporting the choice. */
  reasons: string[]
  /** Rules that ruled out simpler forms. */
  disqualifications: ItrDisqualification[]
  /** Forms still potentially usable (recommended first). */
  eligibleForms: ItrForm[]
  /** Estimated total income used for the ₹50L check. */
  estimatedTotalIncome: number
  /** Disclaimer / caveats. */
  notes: string[]
}
