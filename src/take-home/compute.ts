import { computeTax } from '@/tax-engine'
import type { TakeHomeBreakdown, TakeHomeInput } from './types'

/** Statutory PF wage ceiling (₹/month) — reference only; users set PF amounts freely. */
export const PF_WAGE_CEILING = 15_000
/** Default employee / employer PF rate on basic. */
export const PF_RATE = 0.12
/** ESI wage ceiling (₹/month). */
export const ESI_WAGE_CEILING = 21_000
export const ESI_EMPLOYEE_RATE = 0.0075
export const ESI_EMPLOYER_RATE = 0.0325

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

/**
 * Monthly cash from CTC after non-cash employer costs.
 * CTC ≈ cash from CTC + employer PF + employer NPS + employer ESI (when applicable).
 */
function solveMonthlyGrossFromCtc(input: {
  monthlyCtc: number
  employerPfMonthly: number
  employerNpsMonthly: number
  esiEnabled: boolean
}): { monthlyGrossFromCtc: number; notes: string[] } {
  const notes: string[] = []
  const fixed =
    clampNonNeg(input.employerPfMonthly) + clampNonNeg(input.employerNpsMonthly)
  const monthlyCtc = clampNonNeg(input.monthlyCtc)

  if (monthlyCtc <= 0) {
    return { monthlyGrossFromCtc: 0, notes }
  }

  let gross = Math.max(0, monthlyCtc - fixed)

  if (input.esiEnabled && gross > 0 && gross <= ESI_WAGE_CEILING) {
    const adjusted = Math.max(0, (monthlyCtc - fixed) / (1 + ESI_EMPLOYER_RATE))
    if (adjusted > 0 && adjusted <= ESI_WAGE_CEILING) {
      gross = adjusted
      notes.push('ESI applied (monthly gross wages within ₹21,000 ceiling).')
    } else {
      notes.push('ESI not applied — monthly gross exceeds ₹21,000 wage ceiling.')
    }
  } else if (input.esiEnabled && gross > ESI_WAGE_CEILING) {
    notes.push('ESI not applied — monthly gross exceeds ₹21,000 wage ceiling.')
  }

  if (fixed > monthlyCtc) {
    notes.push('Non-cash CTC components exceed monthly CTC; cash from CTC is treated as zero.')
  }

  return { monthlyGrossFromCtc: roundRupee(gross), notes }
}

/**
 * Compute monthly take-home from annual CTC and structure amounts.
 * Tax is always estimated under the new regime.
 */
export function computeTakeHome(input: TakeHomeInput): TakeHomeBreakdown {
  const notes: string[] = []
  const annualCtc = clampNonNeg(input.annualCtc)
  const monthlyCtc = annualCtc / 12

  if (annualCtc <= 0) {
    return emptyBreakdown(notes)
  }

  const employerPfMonthly = roundRupee(clampNonNeg(input.employerPfMonthly))
  const employerNpsMonthly = roundRupee(clampNonNeg(input.employerNpsMonthly))
  const otherIncomeMonthly = roundRupee(clampNonNeg(input.otherIncomeMonthly))
  const employeePfMonthly = roundRupee(clampNonNeg(input.employeePfMonthly))

  const { monthlyGrossFromCtc, notes: structureNotes } = solveMonthlyGrossFromCtc({
    monthlyCtc,
    employerPfMonthly,
    employerNpsMonthly,
    esiEnabled: input.esiEnabled,
  })
  notes.push(...structureNotes)

  let monthlyBasic = roundRupee(clampNonNeg(input.monthlyBasic))
  if (monthlyBasic > monthlyGrossFromCtc && monthlyGrossFromCtc > 0) {
    monthlyBasic = monthlyGrossFromCtc
    notes.push('Basic was capped to fit cash from CTC.')
  }

  const monthlyOtherAllowance = Math.max(0, monthlyGrossFromCtc - monthlyBasic)
  const monthlyGross = monthlyGrossFromCtc + otherIncomeMonthly

  // ESI on CTC cash wages (common); other income not treated as ESI wages here.
  const esiApplies =
    input.esiEnabled && monthlyGrossFromCtc > 0 && monthlyGrossFromCtc <= ESI_WAGE_CEILING
  const employeeEsiMonthly = esiApplies
    ? roundRupee(ESI_EMPLOYEE_RATE * monthlyGrossFromCtc)
    : 0
  const employerEsiMonthly = esiApplies
    ? roundRupee(ESI_EMPLOYER_RATE * monthlyGrossFromCtc)
    : 0

  const professionalTaxAnnual = roundRupee(
    Math.min(2_500, clampNonNeg(input.professionalTaxAnnual)),
  )
  const professionalTaxMonthly = roundRupee(professionalTaxAnnual / 12)

  const annualGross = roundRupee(monthlyGross * 12)
  const annualSalary = roundRupee(monthlyGrossFromCtc * 12)
  const employerNpsAnnual =
    input.employerNpsAnnual ?? roundRupee(employerNpsMonthly * 12)

  // Take-home always estimates TDS under the new regime (default under 115BAC).
  const tax = computeTax({
    regime: 'new',
    ageCategory: input.ageCategory,
    residentialStatus: 'resident',
    // Only CTC cash is salary. Other income is not eligible for the standard deduction.
    salaryIncome: annualSalary,
    otherIncome: roundRupee(otherIncomeMonthly * 12),
    applyStandardDeduction: input.applyStandardDeduction,
    professionalTax: 0,
    section80Ccd2: employerNpsAnnual,
    salaryFor80Ccd2: roundRupee(monthlyBasic * 12),
    employerKind: 'private',
  })

  const annualIncomeTax = tax.totalTax
  const monthlyTds = roundRupee(annualIncomeTax / 12)

  const monthlyTakeHome = roundRupee(
    monthlyGross -
      employeePfMonthly -
      employeeEsiMonthly -
      professionalTaxMonthly -
      monthlyTds,
  )

  notes.push(
    'Monthly TDS is annual estimated tax ÷ 12 (payroll may true-up during the year).',
  )
  if (employerNpsMonthly > 0) {
    notes.push(
      'Employer NPS is treated as non-cash CTC and as Section 80CCD(2) for tax.',
    )
  }
  if (otherIncomeMonthly > 0) {
    notes.push('Other income is included in cash earnings and taxed at slab rates, without the salary standard deduction.')
  }
  notes.push(
    'Only the new tax regime is supported for TDS. Use the income tax calculator for old regime.',
  )

  return {
    annualCtc: roundRupee(annualCtc),
    monthlyCtc: roundRupee(monthlyCtc),
    monthlyGrossFromCtc,
    otherIncomeMonthly,
    monthlyGross,
    annualGross,
    monthlyBasic,
    monthlyOtherAllowance,
    employeePfMonthly,
    employerPfMonthly,
    employerNpsMonthly,
    employeeEsiMonthly,
    employerEsiMonthly,
    professionalTaxMonthly,
    professionalTaxAnnual,
    annualIncomeTax,
    monthlyTds,
    monthlyTakeHome: Math.max(0, monthlyTakeHome),
    annualTakeHome: Math.max(0, monthlyTakeHome * 12),
    notes,
  }
}

function emptyBreakdown(notes: string[]): TakeHomeBreakdown {
  return {
    annualCtc: 0,
    monthlyCtc: 0,
    monthlyGrossFromCtc: 0,
    otherIncomeMonthly: 0,
    monthlyGross: 0,
    annualGross: 0,
    monthlyBasic: 0,
    monthlyOtherAllowance: 0,
    employeePfMonthly: 0,
    employerPfMonthly: 0,
    employerNpsMonthly: 0,
    employeeEsiMonthly: 0,
    employerEsiMonthly: 0,
    professionalTaxMonthly: 0,
    professionalTaxAnnual: 0,
    annualIncomeTax: 0,
    monthlyTds: 0,
    monthlyTakeHome: 0,
    annualTakeHome: 0,
    notes,
  }
}
