// Relative imports: also loaded from vite.config (no `@/*` alias).
import { formatInr } from '../lib/format'
import { compareRegimes, computeTax } from '../tax-engine/compute'
import type { TaxResult } from '../tax-engine/types'
import { SALARY_LEVELS, type SalaryLevel } from './levels'

export const ILLUSTRATIVE_OLD_DEDUCTIONS = {
  section80C: 150_000,
  section80DSelf: 25_000,
  section80Ccd1b: 50_000,
  total: 225_000,
} as const

export type SalaryFaq = {
  question: string
  answer: string
}

export type SalaryBreakdown = {
  level: SalaryLevel
  newRegime: TaxResult
  oldRegimeNoDeductions: TaxResult
  oldRegimeCommonDeductions: TaxResult
  /** Minimum extra deductions beyond standard deduction for old regime tax <= new regime tax. */
  breakEvenExtraDeductions: number
  effectiveRateNewPercent: number
  effectiveRateOldNoDedPercent: number
  marginalRateNewPercent: number
  marginalRateOldPercent: number
  /** Approximate monthly pay after new-regime income tax only (before PF, PT, ESI). */
  monthlyPostTaxNewApprox: number
  bandInsights: string[]
  faqs: SalaryFaq[]
}

export function marginalReliefAmount(result: TaxResult): number {
  return Math.max(0, result.taxBeforeRebate - result.rebate87A - result.taxAfterRebate)
}

/**
 * Exact minimum extra old-regime deductions (beyond ₹50k standard deduction) needed so
 * old-regime total tax <= new-regime total tax.
 */
export function computeBreakEvenExtraDeductions(
  salaryIncome: number,
  newRegimeTotalTax: number,
): number {
  const noDedOld = computeTax({ regime: 'old', salaryIncome })
  if (noDedOld.totalTax <= newRegimeTotalTax) return 0

  let lo = 0
  let hi = salaryIncome
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    const oldTax = computeTax({
      regime: 'old',
      salaryIncome,
      section80Other: mid,
    }).totalTax
    if (oldTax <= newRegimeTotalTax) {
      hi = mid
    } else {
      lo = mid + 1
    }
  }
  return lo
}

function highestActiveSlabPercent(result: TaxResult): number {
  let highest = 0
  for (const row of result.slabBreakdown) {
    if (row.taxableInSlab > 0) {
      highest = Math.round(row.rate * 100)
    }
  }
  return highest
}

function buildBandInsights(params: {
  level: SalaryLevel
  newRegime: TaxResult
  oldRegimeNoDed: TaxResult
  oldRegimeCommonDed: TaxResult
  breakEven: number
}): string[] {
  const { level, newRegime, oldRegimeNoDed, oldRegimeCommonDed, breakEven } = params
  const salary = level.salaryRupees

  if (salary <= 550_000) {
    return [
      `At ${formatInr(salary)} gross salary, both regimes yield ${formatInr(0)} tax for resident individuals below age 60. The new regime applies the ₹75,000 standard deduction and §87A (now s.156) rebate; the old regime applies the ₹50,000 standard deduction and its ₹5,00,000 taxable-income rebate.`,
      'You do not need any extra §80C (now s.123) or HRA deductions to owe zero income tax at this pay level.',
    ]
  }

  if (salary <= 1_275_000) {
    const secondParagraph =
      oldRegimeCommonDed.totalTax === 0
        ? `By contrast, the old regime with no extra deductions taxes ${formatInr(oldRegimeNoDed.ordinaryTaxableIncome)} at ${formatInr(oldRegimeNoDed.totalTax)}. Claiming ₹2,25,000 in §80C / §80D / NPS deductions already reduces old-regime tax to ${formatInr(0)} — matching the new regime’s zero tax starts at ${formatInr(breakEven)} in extra old-regime deductions beyond the ₹50,000 standard deduction.`
        : `By contrast, the old regime with no extra deductions taxes ${formatInr(oldRegimeNoDed.ordinaryTaxableIncome)} at ${formatInr(oldRegimeNoDed.totalTax)}. Even with ₹2,25,000 in §80C / §80D / NPS deductions, old-regime tax stays ${formatInr(oldRegimeCommonDed.totalTax)} — matching the new regime requires ${formatInr(breakEven)} in extra old-regime deductions beyond the ₹50,000 standard deduction.`
    return [
      `At ${formatInr(salary)} gross salary, the new tax regime (§115BAC, now s.202) cuts taxable income to ${formatInr(newRegime.ordinaryTaxableIncome)} after the ₹75,000 standard deduction — staying within the ₹12,00,000 §87A (now s.156) limit for ${formatInr(0)} total tax.`,
      secondParagraph,
    ]
  }

  const hasMarginalRelief =
    newRegime.rebate87A === 0 && newRegime.taxAfterRebate < newRegime.taxBeforeRebate
  if (hasMarginalRelief) {
    return [
      `At ${formatInr(salary)} gross salary, taxable income under the new regime reaches ${formatInr(newRegime.ordinaryTaxableIncome)} — just ${formatInr(newRegime.ordinaryTaxableIncome - 1_200_000)} above the ₹12,00,000 §87A (now s.156) limit. Marginal relief caps pre-cess tax at that excess (${formatInr(newRegime.taxAfterRebate)}), keeping total tax at ${formatInr(newRegime.totalTax)}.`,
      `Even with ₹2,25,000 of common Chapter VIII deductions (§80C + §80D + §80CCD(1B)), old-regime tax is ${formatInr(oldRegimeCommonDed.totalTax)}. You would need at least ${formatInr(breakEven)} of extra old-regime deductions (beyond the ₹50,000 standard deduction, such as large HRA plus §80C and home-loan interest) to beat the new regime.`,
    ]
  }

  if (salary <= 2_400_000) {
    const commonSavesOld = oldRegimeCommonDed.totalTax < newRegime.totalTax
    return [
      `At ${formatInr(salary)} gross salary, new-regime taxable income (${formatInr(newRegime.ordinaryTaxableIncome)}) puts your top rupee in the ${highestActiveSlabPercent(newRegime)}% slab, with total tax of ${formatInr(newRegime.totalTax)} (${((newRegime.totalTax / salary) * 100).toFixed(1)}% effective rate).`,
      `Without extra deductions, the old regime costs ${formatInr(oldRegimeNoDed.totalTax)}. With ₹2,25,000 of illustrative deductions (§80C, §80D, §80CCD(1B)), old-regime tax is ${formatInr(oldRegimeCommonDed.totalTax)} — ${commonSavesOld ? 'already below' : 'still above'} the new regime. The exact break-even threshold is ${formatInr(breakEven)} in old-regime exemptions and deductions (for example HRA + §80C + §24(b) home-loan interest).`,
    ]
  }

  if (salary <= 5_000_000) {
    return [
      `At ${formatInr(salary)} gross salary, income above ₹24,75,000 sits in the top 30% slab under the new regime, yielding ${formatInr(newRegime.totalTax)} total tax (${((newRegime.totalTax / salary) * 100).toFixed(1)}% effective rate) with no surcharge.`,
      `Because both regimes charge 30% at the margin (above ₹10 lakh old / ₹24 lakh new), beating the new regime requires ${formatInr(breakEven)} in old-regime exemptions and deductions beyond the ₹50,000 standard deduction — ₹2,25,000 of Chapter VIII deductions alone leaves old-regime tax at ${formatInr(oldRegimeCommonDed.totalTax)}.`,
    ]
  }

  return [
    `At ${formatInr(salary)} gross salary, income crosses the ₹50,00,000 surcharge threshold, adding ${formatInr(newRegime.surcharge)} surcharge under the new regime (with threshold marginal relief where applicable) for a total tax of ${formatInr(newRegime.totalTax)}.`,
    `Because old-regime deductions also reduce surchargeable income (and can drop taxable income closer to or below ₹50,00,000), the exact break-even deduction threshold at ${level.label} is ${formatInr(breakEven)}. Without extra deductions, the old regime costs ${formatInr(oldRegimeNoDed.totalTax)}; with ₹2,25,000 in Chapter VIII deductions it is ${formatInr(oldRegimeCommonDed.totalTax)}. Note that employer NPS under §80CCD(2) (now s.124(1)) is available under both regimes and can lower new-regime tax further.`,
  ]
}

function buildSalaryFaqs(params: {
  level: SalaryLevel
  newRegime: TaxResult
  oldRegimeNoDed: TaxResult
  breakEven: number
  monthlyPostTax: number
}): SalaryFaq[] {
  const { level, newRegime, oldRegimeNoDed, breakEven, monthlyPostTax } = params
  const salary = level.salaryRupees

  return [
    {
      question: `How much income tax do I pay on ${level.label} salary in tax year 2026–27?`,
      answer: `Under the default new tax regime (§115BAC, now s.202) with only the ₹75,000 standard deduction, estimated tax on ${formatInr(salary)} is ${formatInr(newRegime.totalTax)} (${((newRegime.totalTax / salary) * 100).toFixed(1)}% effective rate). Under the old regime with no extra deductions, it is ${formatInr(oldRegimeNoDed.totalTax)}.`,
    },
    {
      question: `Which regime is better for ${level.label} salary?`,
      answer:
        breakEven === 0
          ? `Both regimes produce ${formatInr(0)} tax at ${level.label} for a resident individual below age 60.`
          : `The new regime is lower unless your eligible extra old-regime deductions and exemptions (beyond the ₹50,000 standard deduction — such as HRA under §10(13A), now Sch. III (11), §80C now s.123, §80D now s.126, and home-loan interest) total at least ${formatInr(breakEven)}.`,
    },
    {
      question: `What is the monthly post-tax pay on ${level.label} before PF and professional tax?`,
      answer: `Subtracting ${formatInr(newRegime.totalTax)} annual new-regime tax from ${formatInr(salary)} leaves roughly ${formatInr(monthlyPostTax)} per month before employee EPF, professional tax, or employer NPS deductions.`,
    },
    {
      question: `Can employer NPS under §80CCD(2) (now s.124(1)) reduce tax on ${level.label}?`,
      answer:
        'Yes. Employer NPS contributions up to 14% of basic plus DA are deductible even under the new regime, unlike §80C or HRA. Model your exact basic salary in Finpal’s income tax calculator.',
    },
  ]
}

export function computeSalaryBreakdown(level: SalaryLevel): SalaryBreakdown {
  const comparison = compareRegimes({ salaryIncome: level.salaryRupees })
  const newRegime = comparison.new
  const oldRegimeNoDeductions = comparison.old
  const oldRegimeCommonDeductions = computeTax({
    regime: 'old',
    salaryIncome: level.salaryRupees,
    section80C: ILLUSTRATIVE_OLD_DEDUCTIONS.section80C,
    section80DSelf: ILLUSTRATIVE_OLD_DEDUCTIONS.section80DSelf,
    section80Ccd1b: ILLUSTRATIVE_OLD_DEDUCTIONS.section80Ccd1b,
  })
  const breakEvenExtraDeductions = computeBreakEvenExtraDeductions(
    level.salaryRupees,
    newRegime.totalTax,
  )

  const effectiveRateNewPercent = Number(
    ((newRegime.totalTax / level.salaryRupees) * 100).toFixed(2),
  )
  const effectiveRateOldNoDedPercent = Number(
    ((oldRegimeNoDeductions.totalTax / level.salaryRupees) * 100).toFixed(2),
  )
  const marginalRateNewPercent = highestActiveSlabPercent(newRegime)
  const marginalRateOldPercent = highestActiveSlabPercent(oldRegimeNoDeductions)
  const monthlyPostTaxNewApprox = Math.round((level.salaryRupees - newRegime.totalTax) / 12)

  return {
    level,
    newRegime,
    oldRegimeNoDeductions,
    oldRegimeCommonDeductions,
    breakEvenExtraDeductions,
    effectiveRateNewPercent,
    effectiveRateOldNoDedPercent,
    marginalRateNewPercent,
    marginalRateOldPercent,
    monthlyPostTaxNewApprox,
    bandInsights: buildBandInsights({
      level,
      newRegime,
      oldRegimeNoDed: oldRegimeNoDeductions,
      oldRegimeCommonDed: oldRegimeCommonDeductions,
      breakEven: breakEvenExtraDeductions,
    }),
    faqs: buildSalaryFaqs({
      level,
      newRegime,
      oldRegimeNoDed: oldRegimeNoDeductions,
      breakEven: breakEvenExtraDeductions,
      monthlyPostTax: monthlyPostTaxNewApprox,
    }),
  }
}

export function buildRegimeBreakEvenCsv(): string {
  const headers = [
    'Salary_Label',
    'Gross_Salary_INR',
    'New_Regime_Tax_INR',
    'Old_Regime_No_Extra_Deductions_INR',
    'Old_Regime_With_225k_Deductions_INR',
    'Break_Even_Extra_Deductions_INR',
    'New_Regime_Effective_Rate_Pct',
  ]
  const rows = SALARY_LEVELS.map((level) => {
    const b = computeSalaryBreakdown(level)
    return [
      level.label,
      String(level.salaryRupees),
      String(b.newRegime.totalTax),
      String(b.oldRegimeNoDeductions.totalTax),
      String(b.oldRegimeCommonDeductions.totalTax),
      String(b.breakEvenExtraDeductions),
      b.effectiveRateNewPercent.toFixed(2),
    ]
  })
  return [headers, ...rows].map((r) => r.join(',')).join('\n') + '\n'
}
