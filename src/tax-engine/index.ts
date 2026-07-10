/**
 * Pure Indian tax calculation engine.
 * Keep UI frameworks out of this package — unit-test these functions thoroughly.
 */

export { computeTax, compareRegimes } from './compute'
export {
  computeHraExemption,
  computeSalaryExemptions,
  computeChapterVia,
  DEDUCTION_LIMITS,
} from './deductions'
export { FY_2026_27, getRules, SUPPORTED_FINANCIAL_YEARS } from './fy2026-27/rules'
export type { SupportedFinancialYear } from './fy2026-27/rules'
export type {
  AgeCategory,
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
