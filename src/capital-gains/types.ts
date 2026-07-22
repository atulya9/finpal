/**
 * Asset class for simplified CG MVP (FY 2026–27 post–Budget 2024 rates).
 * - listedEquityStt: equity shares / equity-oriented MFs with STT (111A / 112A)
 * - other: other capital assets at simplified special rates (no 112A exemption)
 */
export type CapitalAssetClass = 'listedEquityStt' | 'other'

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
}

export interface CapitalGainsInput {
  lines: CapitalGainLine[]
  /**
   * Other equity LTCG (112A) already realised this year outside the lines above.
   * Counts toward the annual ₹1.25 lakh exemption.
   */
  otherEquityLtcgThisYear: number
  /** Health & education cess rate (default 4%). */
  cessRate?: number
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
}

export interface CapitalGainsBreakdown {
  financialYear: string
  assessmentYear: string
  lines: CapitalGainLineResult[]
  equityStcg: number
  equityLtcg: number
  otherStcg: number
  otherLtcg: number
  /** 112A exemption available this year. */
  ltcg112AExemption: number
  /** Equity LTCG after applying annual exemption (incl. otherEquityLtcgThisYear). */
  equityLtcgTaxable: number
  /** Exemption actually used against equity LTCG pool. */
  equityLtcgExemptionUsed: number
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
