/** Financial year label, e.g. "2026-27". */
export type FinancialYearId = '2026-27'

export interface AdvanceTaxInput {
  /** Estimated total income tax for the year (incl. cess), before TDS credit. */
  estimatedTotalTax: number
  /** TDS / TCS already deducted or expected for the year. */
  tdsTcsCredit: number
  /** Other tax already paid (self-assessment earlier, etc.) treated as credit. */
  otherTaxCredit: number
  /**
   * Total advance tax paid on or before each due date (cumulative preferred).
   * Engine enforces non-decreasing totals so early excess covers later dates.
   */
  paidByJune: number
  paidBySeptember: number
  paidByDecember: number
  paidByMarch: number
  financialYear: FinancialYearId
}

export interface InstalmentRow {
  id: 'june' | 'september' | 'december' | 'march'
  /** Due date label, e.g. "15 Jun 2026". */
  dueDateLabel: string
  /** Cumulative % of net advance tax required by this date. */
  cumulativePercent: number
  /** Cumulative amount that should be paid by this date. */
  cumulativeRequired: number
  /** This instalment’s incremental amount (after prior cumulative). */
  instalmentRequired: number
  /**
   * Amount attributed to this window after normalising cumulative paid-by-date
   * (increase vs previous due date).
   */
  paid: number
  /**
   * Still due for this instalment after applying cumulative paid by this date
   * (early excess reduces this for succeeding instalments).
   */
  remaining: number
  /** Cumulative paid on or before this due date. */
  cumulativePaid: number
  /** Shortfall vs cumulative required on this due date (max 0). */
  cumulativeShortfall: number
  /** Shortfall used for §234C after 12% / 36% harbour (if any). */
  shortfallFor234C: number
  /** Months of simple interest applied for §234C on this due date. */
  interestMonths234C: number
  /** §234C interest for this due date: shortfall × 1% × months. */
  interest234C: number
  /**
   * Harbour percent that waived §234C despite a target shortfall
   * (12 for June, 36 for September). Null when no harbour applied.
   */
  easePercentApplied: number | null
}

/** Line-level §234B sketch. */
export interface Interest234BDetail {
  /** 90% of net tax liability. */
  ninetyPercentThreshold: number
  /** Total advance tax paid by 15 Mar. */
  totalPaid: number
  /** Amount on which 234B is computed (unpaid tax if paid &lt; 90%). */
  unpaidAmount: number
  /** Assumed months from 1 Apr of AY (simplified). */
  months: number
  /** Interest amount. */
  interest: number
  /** True when paid ≥ 90% so no 234B. */
  waived: boolean
}

export interface AdvanceTaxBreakdown {
  financialYear: FinancialYearId
  assessmentYear: string
  estimatedTotalTax: number
  tdsTcsCredit: number
  otherTaxCredit: number
  /** max(0, estimatedTotalTax − credits). */
  netTaxLiability: number
  /** Whether advance tax is required (net liability ≥ ₹10,000, Section 208). */
  advanceTaxRequired: boolean
  /** Same as netTaxLiability when required; else 0 for schedule purposes. */
  advanceTaxBase: number
  instalments: InstalmentRow[]
  totalPaid: number
  totalRemaining: number
  /** Sum of per-instalment §234C. */
  interest234C: number
  /** §234B interest estimate. */
  interest234B: number
  /** interest234C + interest234B. */
  totalInterest: number
  interest234BDetail: Interest234BDetail
  notes: string[]
}
