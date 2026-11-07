/**
 * Capital asset classes aligned with common Indian CG holding-period buckets
 * (post Finance Act 2023 / Budget 2024, for FY 2026–27 transfers).
 */
export type CapitalAssetClass =
  /** Listed equity shares with STT — LTCG if held > 12 months (§111A / §112A). */
  | 'listedEquityStt'
  /** Equity-oriented mutual funds with STT — same 12-month / 111A–112A path. */
  | 'equityOrientedMf'
  /** Unlisted equity shares — LTCG if held > 24 months. */
  | 'unlistedShares'
  /** Land / building — LTCG if held > 24 months. */
  | 'immovableProperty'
  /** Gold, bonds, and other capital assets — LTCG if held > 24 months. */
  | 'goldBondsOther'
  /**
   * Debt / non-equity mutual funds.
   * Units acquired on/after 1 Apr 2023 are taxed as short-term regardless of holding
   * (Finance Act 2023); older units use the 24-month test.
   */
  | 'debtMf'

export type HoldingTerm = 'short' | 'long'

export type TermMode = 'manual' | 'dates'

export interface CapitalGainLine {
  id: string
  /** Optional label (e.g. scrip name). */
  label: string
  assetClass: CapitalAssetClass
  term: HoldingTerm
  saleValue: number
  costOfAcquisition: number
  transferExpenses: number
  termMode?: TermMode
  buyDate?: string
  sellDate?: string
  /**
   * Debt MF only: if true (default), always STCG (units acquired on/after 1 Apr 2023).
   * If false, apply 24-month LTCG test (legacy units).
   */
  debtMfAcquiredOnOrAfterApr2023?: boolean
}

export interface CapitalGainsInput {
  lines: CapitalGainLine[]
  /**
   * Other equity LTCG (112A) already realised this year outside the lines above.
   * Counts toward the annual ₹1.25 lakh exemption (and can absorb losses).
   */
  otherEquityLtcgThisYear: number
  /**
   * Brought-forward short-term capital loss (eligible under §74, up to 8 years).
   * Set off like current-year STCL against any capital gain.
   */
  broughtForwardStcl?: number
  /**
   * Brought-forward long-term capital loss.
   * Set off only against LTCG (like current-year LTCL).
   */
  broughtForwardLtcl?: number
  /** Health & education cess rate (default 4%). */
  cessRate?: number
}

/**
 * Current-year capital loss set-off under §§70 / 74 (simplified):
 * - STCL → any capital gain (STCG then LTCG)
 * - LTCL → LTCG only
 * Unabsorbed amounts are shown as eligible for carry-forward (not auto-scheduled).
 */
export interface CapitalLossSetOff {
  /** Current-year STCL from short-term loss lines. */
  currentYearStcl: number
  /** Current-year LTCL from long-term loss lines. */
  currentYearLtcl: number
  broughtForwardStcl: number
  broughtForwardLtcl: number
  /** Total STCL available (current + brought forward). */
  stclAvailable: number
  /** Total LTCL available (current + brought forward). */
  ltclAvailable: number
  stclUsedAgainstStcg: number
  stclUsedAgainstLtcg: number
  ltclUsedAgainstLtcg: number
  /** Remaining STCL after set-off (carry-forward eligible). */
  stclUnabsorbed: number
  /** Remaining LTCL after set-off (carry-forward eligible). */
  ltclUnabsorbed: number
}

export interface CapitalGainLineResult {
  id: string
  label: string
  assetClass: CapitalAssetClass
  term: HoldingTerm
  saleValue: number
  costOfAcquisition: number
  transferExpenses: number
  /** sale − cost − expenses (can be negative = loss). */
  netGain: number
  /** Bucket used for tax aggregation. */
  bucket: 'equityStcg' | 'equityLtcg' | 'otherStcg' | 'otherLtcg'
  termMode?: TermMode
  buyDate?: string
  sellDate?: string
  /** Holding days when dates were used. */
  holdingDays?: number
  /** True when debt MF is forced short under post–1 Apr 2023 rule. */
  forcedShortTerm?: boolean
  longTermMonthsRequired?: number
  /**
   * Equity/MF LTCG with buy date before 1 Feb 2018 — Cost should be §55(2)(ac) tax COA
   * (user/broker-supplied; tool does not fetch FMV).
   */
  grandfatheringEligible?: boolean
}

export interface CapitalGainsBreakdown {
  financialYear: string
  assessmentYear: string
  lines: CapitalGainLineResult[]
  /** Gross positive gains before loss set-off. */
  grossEquityStcg: number
  grossEquityLtcg: number
  grossOtherStcg: number
  grossOtherLtcg: number
  /** Taxable bases after loss set-off (before §112A exemption on equity LTCG). */
  equityStcg: number
  equityLtcg: number
  otherStcg: number
  otherLtcg: number
  /** 112A exemption available this year. */
  ltcg112AExemption: number
  /** Equity LTCG after set-off and annual exemption (incl. otherEquityLtcgThisYear). */
  equityLtcgTaxable: number
  /** Exemption actually used against equity LTCG pool. */
  equityLtcgExemptionUsed: number
  setOff: CapitalLossSetOff
  taxEquityStcg: number
  taxEquityLtcg: number
  taxOtherStcg: number
  taxOtherLtcg: number
  taxBeforeCess: number
  cess: number
  totalTax: number
  rates: {
    equityStcg: number
    equityLtcg: number
    otherStcg: number
    otherLtcg: number
    cess: number
  }
  notes: string[]
}

/** UI / engine metadata for an asset class. */
export interface AssetClassMeta {
  id: CapitalAssetClass
  /** Short label for table selects. */
  shortLabel: string
  /** Longer label for mobile / notes. */
  label: string
  /** Months of holding required for LTCG (null if always ST). */
  longTermMonths: number | null
  /** Gains go to equity §111A/§112A buckets. */
  isEquity112A: boolean
  description: string
}
