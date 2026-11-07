/**
 * Pure Indian tax calculation engine.
 * Keep UI frameworks out of this package — unit-test these functions thoroughly.
 */

export { computeTax, compareRegimes, isResidentFor87A } from './compute'
export {
  computeHraExemption,
  computeSalaryExemptions,
  computeChapterVia,
  computeSection80Ccd2,
  section80Ccd2CapRate,
  DEDUCTION_LIMITS,
} from './deductions'
export type { HraInput as TaxEngineHraInput, HraResult } from './deductions'
export {
  taxFromSlabs,
  computeSurcharge,
  surchargeRateForIncome,
  taxLtcg112A,
  taxOtherCapitalGains,
  computeRebate87A,
  apply87AMarginalRelief,
} from './math'
export { FY_2026_27, getRules, SUPPORTED_FINANCIAL_YEARS } from './fy2026-27/rules'
export type { SupportedFinancialYear } from './fy2026-27/rules'
export type {
  AgeCategory,
  EmployerKind,
  FinancialYearRules,
  HraFields,
  RegimeComparison,
  ResidentialStatus,
  SlabTaxBreakdown,
  TaxInput,
  TaxRegime,
  TaxResult,
  TaxSlab,
} from './types'
