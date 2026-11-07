/** Tax regime under Indian income tax. New regime (115BAC) is default. */
export type TaxRegime = 'old' | 'new'

/**
 * Employer type for §80CCD(2) cap.
 * Government (Central/State) is 14% of basic+DA under both regimes.
 * Private / other defaults to 10% old / 14% new.
 */
export type EmployerKind = 'private' | 'government'

/** Age category — affects old-regime basic exemption only. */
export type AgeCategory = 'below60' | 'senior' | 'superSenior'

/**
 * Residential status.
 * RNOR is treated as resident for §87A (resident under s.6).
 */
export type ResidentialStatus = 'resident' | 'rnor' | 'nonResident'

export interface TaxSlab {
  from: number
  to?: number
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
  /** LTCG u/s 112A rate and annual exemption. */
  ltcg112A: { rate: number; exemption: number }
  /** Simplified rate for other capital gains (STCG 111A / other LTCG). */
  otherCapitalGainsRate: number
  /**
   * Highest surcharge rate on tax from special-rate capital gains
   * (§111A, §112A, §112), even when total income is in a higher band.
   */
  capitalGainsSurchargeCap: number
  sources: string[]
}

export interface HraFields {
  hraReceived?: number
  rentPaid?: number
  basicAndDa?: number
  isMetro?: boolean
}

export interface TaxInput {
  financialYear?: string
  regime: TaxRegime
  ageCategory?: AgeCategory
  residentialStatus?: ResidentialStatus
  salaryIncome?: number
  /** Interest, freelancing, etc. (ordinary rates). */
  otherIncome?: number
  /** Net house property (loss as negative). No 30% / interest / SOP cap applied. */
  housePropertyIncome?: number
  /** Business / profession net (loss as negative). Simplified / presumptive total. */
  businessIncome?: number
  /** LTCG u/s 112A (listed equity with STT). */
  ltcg112A?: number
  /** Other capital gains (STCG u/s 111A / other LTCG) — simplified special rate. */
  otherCapitalGains?: number
  /**
   * Short-term gains on non-equity assets (property, unlisted shares, debt MFs
   * bought after 1 Apr 2023). Ordinary income at slab rates, not a special rate.
   */
  slabCapitalGains?: number
  /** @deprecated Extra Chapter VI-A lumped into section80Other. */
  deductions?: number
  hra?: HraFields
  ltaExemption?: number
  professionalTax?: number
  otherSalaryExemptions?: number
  section80C?: number
  section80Ccd1b?: number
  /** Employer NPS contribution u/s 80CCD(2) — allowed under both regimes. */
  section80Ccd2?: number
  /**
   * Basic + DA for the §80CCD(2) cap (not gross salary, not HRA Rule 2A salary).
   * Do not pass `hra.basicAndDa` — that compact field can include turnover commission.
   */
  salaryFor80Ccd2?: number
  /** Default `'private'`. Government employers get 14% even under the old regime. */
  employerKind?: EmployerKind
  section80DSelf?: number
  section80DParents?: number
  section80DParentsSenior?: boolean
  section80E?: number
  section80G?: number
  section80Tta?: number
  section80Ttb?: number
  section80Other?: number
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
  /** Salary + ordinary other + HP + business + slab-rate STCG (before exemptions). */
  grossOrdinaryIncome: number
  /** Capital gains heads (special rates). */
  capitalGainsIncome: number
  /** @deprecated Prefer grossOrdinaryIncome + capitalGainsIncome. */
  grossTotalIncome: number
  salaryExemptionsApplied: number
  hraExemption: number
  standardDeductionApplied: number
  chapterViaApplied: number
  /** 80CCD(2) amount applied (both regimes). */
  section80Ccd2Applied: number
  /** @deprecated Alias of chapterViaApplied + section80Ccd2Applied for older UI. */
  deductionsApplied: number
  /** Income taxed under progressive slabs. */
  ordinaryTaxableIncome: number
  taxableIncome: number
  taxOnOrdinaryIncome: number
  taxOnCapitalGains: number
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
  /**
   * Preferable regime, or `'either'` when both regimes produce the same total tax.
   */
  recommended: TaxRegime | 'either'
  /** Absolute difference in total tax; 0 when regimes tie. */
  savings: number
  /** True when old and new total tax are equal. */
  isTie: boolean
}
