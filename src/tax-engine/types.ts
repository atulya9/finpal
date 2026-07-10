/** Tax regime under Indian income tax. New regime (115BAC) is default. */
export type TaxRegime = 'old' | 'new'

/** Age category — affects old-regime basic exemption only. */
export type AgeCategory = 'below60' | 'senior' | 'superSenior'

/** Residential status for rebate eligibility (87A is resident-only). */
export type ResidentialStatus = 'resident' | 'nonResident'

export interface TaxSlab {
  /** Inclusive lower bound of the slab (₹). */
  from: number
  /** Exclusive upper bound; omit for open-ended top slab. */
  to?: number
  /** Marginal rate as a fraction (e.g. 0.05 for 5%). */
  rate: number
}

export interface RebateConfig {
  maxAmount: number
  maxIncome: number
}

export interface SurchargeBracket {
  above: number
  rate: number
}

export interface FinancialYearRules {
  financialYear: string
  assessmentYear: string
  cessRate: number
  standardDeduction: {
    old: number
    new: number
  }
  rebate: {
    old: RebateConfig
    new: RebateConfig
  }
  surcharge: {
    old: SurchargeBracket[]
    new: SurchargeBracket[]
  }
  slabs: {
    old: Record<AgeCategory, TaxSlab[]>
    new: TaxSlab[]
  }
  sources: string[]
}

/** HRA inputs for Section 10(13A). */
export interface HraFields {
  hraReceived?: number
  rentPaid?: number
  basicAndDa?: number
  isMetro?: boolean
}

/** User inputs for a salary-centric tax estimate. */
export interface TaxInput {
  financialYear?: string
  regime: TaxRegime
  ageCategory?: AgeCategory
  residentialStatus?: ResidentialStatus
  /** Gross salary / pension (before exemptions & standard deduction). */
  salaryIncome?: number
  /** Other taxable income (interest, freelancing, etc.). */
  otherIncome?: number
  /**
   * @deprecated Prefer structured exemption + section 80 fields.
   * Extra Chapter VI-A amount merged into deductions when set.
   */
  deductions?: number
  /** HRA components for old-regime exemption. */
  hra?: HraFields
  ltaExemption?: number
  professionalTax?: number
  otherSalaryExemptions?: number
  /** Chapter VI-A */
  section80C?: number
  section80Ccd1b?: number
  section80DSelf?: number
  section80DParents?: number
  section80DParentsSenior?: boolean
  section80E?: number
  section80G?: number
  section80Tta?: number
  section80Ttb?: number
  section80Other?: number
  /**
   * When true (default if salaryIncome > 0), apply regime-specific standard
   * deduction against salary income (after exemptions).
   */
  applyStandardDeduction?: boolean
}

export interface SlabTaxBreakdown {
  from: number
  to: number | null
  rate: number
  taxableInSlab: number
  taxInSlab: number
}

export interface TaxResult {
  financialYear: string
  assessmentYear: string
  regime: TaxRegime
  ageCategory: AgeCategory
  residentialStatus: ResidentialStatus
  /** Gross salary + other income (before exemptions). */
  grossTotalIncome: number
  salaryExemptionsApplied: number
  hraExemption: number
  standardDeductionApplied: number
  /** Chapter VI-A total (capped). */
  chapterViaApplied: number
  /** @deprecated Alias of chapterViaApplied for older UI. */
  deductionsApplied: number
  taxableIncome: number
  taxBeforeRebate: number
  rebate87A: number
  taxAfterRebate: number
  surcharge: number
  cess: number
  totalTax: number
  slabBreakdown: SlabTaxBreakdown[]
  notes: string[]
}

export interface RegimeComparison {
  financialYear: string
  old: TaxResult
  new: TaxResult
  recommended: TaxRegime
  savings: number
}
