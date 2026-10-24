import type { FinancialYearRules } from '../types'

/**
 * Indian individual income-tax rules for Tax Year / FY 2026-27 (AY 2027-28).
 *
 * Budget 2026 left slabs, rebates, standard deduction and surcharge unchanged
 * from the structure introduced in Budget 2025 (used for FY 2025-26).
 *
 * Primary references:
 * - Income Tax Department portal (slabs, 87A, surcharge, cess)
 * - ClearTax FY 2025-26 / FY 2026-27 slab guide (confirms no Budget 2026 change)
 */
export const FY_2026_27: FinancialYearRules = {
  financialYear: '2026-27',
  assessmentYear: '2027-28',
  cessRate: 0.04,
  standardDeduction: {
    old: 50_000,
    new: 75_000,
  },
  rebate: {
    old: { maxAmount: 12_500, maxIncome: 500_000 },
    new: { maxAmount: 60_000, maxIncome: 1_200_000 },
  },
  // Ordered low → high; highest matching `above` threshold applies.
  surcharge: {
    old: [
      { above: 5_000_000, rate: 0.1 },
      { above: 10_000_000, rate: 0.15 },
      { above: 20_000_000, rate: 0.25 },
      { above: 50_000_000, rate: 0.37 },
    ],
    new: [
      { above: 5_000_000, rate: 0.1 },
      { above: 10_000_000, rate: 0.15 },
      { above: 20_000_000, rate: 0.25 },
      // New regime caps surcharge at 25% (no 37% slab).
      { above: 50_000_000, rate: 0.25 },
    ],
  },
  slabs: {
    old: {
      below60: [
        { from: 0, to: 250_000, rate: 0 },
        { from: 250_000, to: 500_000, rate: 0.05 },
        { from: 500_000, to: 1_000_000, rate: 0.2 },
        { from: 1_000_000, rate: 0.3 },
      ],
      senior: [
        { from: 0, to: 300_000, rate: 0 },
        { from: 300_000, to: 500_000, rate: 0.05 },
        { from: 500_000, to: 1_000_000, rate: 0.2 },
        { from: 1_000_000, rate: 0.3 },
      ],
      superSenior: [
        { from: 0, to: 500_000, rate: 0 },
        { from: 500_000, to: 1_000_000, rate: 0.2 },
        { from: 1_000_000, rate: 0.3 },
      ],
    },
    new: [
      { from: 0, to: 400_000, rate: 0 },
      { from: 400_000, to: 800_000, rate: 0.05 },
      { from: 800_000, to: 1_200_000, rate: 0.1 },
      { from: 1_200_000, to: 1_600_000, rate: 0.15 },
      { from: 1_600_000, to: 2_000_000, rate: 0.2 },
      { from: 2_000_000, to: 2_400_000, rate: 0.25 },
      { from: 2_400_000, rate: 0.3 },
    ],
  },
  ltcg112A: {
    rate: 0.125,
    exemption: 125_000,
  },
  // Simplified: STCG u/s 111A often 20%; other LTCG often 12.5% — use 20% as conservative default for mixed "other CG".
  otherCapitalGainsRate: 0.2,
  // Surcharge on §111A / §112A / §112 tax stops at 15% even in the 25% / 37% bands.
  capitalGainsSurchargeCap: 0.15,
  sources: [
    'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
    'https://cleartax.in/s/income-tax-slabs',
  ],
}

export const SUPPORTED_FINANCIAL_YEARS = ['2026-27'] as const
export type SupportedFinancialYear = (typeof SUPPORTED_FINANCIAL_YEARS)[number]

export function getRules(financialYear: string = '2026-27'): FinancialYearRules {
  if (financialYear === '2026-27') return FY_2026_27
  throw new Error(
    `Unsupported financial year "${financialYear}". Supported: ${SUPPORTED_FINANCIAL_YEARS.join(', ')}`,
  )
}
