import { describe, expect, it } from 'vitest'
import { computeTax } from '@/tax-engine'
import { computeTakeHome, ESI_WAGE_CEILING, PF_RATE } from './compute'
import type { TakeHomeInput } from './types'

const base = (over: Partial<TakeHomeInput> = {}): TakeHomeInput => {
  const annualCtc = over.annualCtc ?? 1_200_000
  const monthlyBasic = over.monthlyBasic ?? Math.round((annualCtc / 12) * 0.5)
  const employeePfMonthly = over.employeePfMonthly ?? Math.round(PF_RATE * monthlyBasic)
  return {
    annualCtc,
    monthlyBasic,
    employeePfMonthly,
    employerPfMonthly: over.employerPfMonthly ?? employeePfMonthly,
    employerNpsMonthly: over.employerNpsMonthly ?? 0,
    otherIncomeMonthly: over.otherIncomeMonthly ?? 0,
    professionalTaxAnnual: over.professionalTaxAnnual ?? 2_400,
    esiEnabled: over.esiEnabled ?? true,
    ageCategory: over.ageCategory ?? 'below60',
    applyStandardDeduction: over.applyStandardDeduction ?? true,
    employerNpsAnnual: over.employerNpsAnnual ?? 0,
    ...over,
  }
}

describe('computeTakeHome', () => {
  it('returns zero take-home for zero CTC', () => {
    const r = computeTakeHome(base({ annualCtc: 0, monthlyBasic: 0 }))
    expect(r.monthlyTakeHome).toBe(0)
    expect(r.monthlyGross).toBe(0)
  })

  it('uses basic as absolute monthly amount (50% of CTC monthly)', () => {
    const r = computeTakeHome(base({ esiEnabled: false, professionalTaxAnnual: 0 }))
    expect(r.monthlyBasic).toBe(50_000)
    expect(r.monthlyBasic * 12).toBe(600_000)
  })

  it('monthly gross from CTC is CTC minus non-cash employer costs', () => {
    const r = computeTakeHome(
      base({
        esiEnabled: false,
        employerNpsMonthly: 0,
        otherIncomeMonthly: 0,
      }),
    )
    expect(r.monthlyGrossFromCtc + r.employerPfMonthly).toBe(r.monthlyCtc)
  })

  it('adds other income to cash and taxable base', () => {
    const without = computeTakeHome(
      base({
        otherIncomeMonthly: 0,
        esiEnabled: false,
        professionalTaxAnnual: 0,
      }),
    )
    const withIncome = computeTakeHome(
      base({
        otherIncomeMonthly: 10_000,
        esiEnabled: false,
        professionalTaxAnnual: 0,
      }),
    )
    expect(withIncome.monthlyGross).toBe(without.monthlyGross + 10_000)
    expect(withIncome.otherIncomeMonthly).toBe(10_000)
  })

  it('taxes other income outside salary, so the standard deduction stays on CTC cash', () => {
    // ₹60k salary cash + ₹15L other income: the ₹75k standard deduction
    // must shrink to the ₹60k of salary, not shelter interest or side income.
    const r = computeTakeHome(
      base({
        annualCtc: 60_000,
        monthlyBasic: 5_000,
        employeePfMonthly: 0,
        employerPfMonthly: 0,
        otherIncomeMonthly: 125_000,
        esiEnabled: false,
        professionalTaxAnnual: 0,
      }),
    )
    const expected = computeTax({
      regime: 'new',
      residentialStatus: 'resident',
      salaryIncome: 60_000,
      otherIncome: 1_500_000,
      salaryFor80Ccd2: 60_000,
    })
    expect(expected.standardDeductionApplied).toBe(60_000)
    expect(r.annualIncomeTax).toBe(expected.totalTax)
  })

  it('allows new-regime 80CCD(2) up to 14% of basic, not 10% of cash gross', () => {
    // High basic share: 14% of basic (₹2.52L) exceeds 10% of cash gross (~₹1.93L).
    const common = {
      annualCtc: 2_400_000,
      monthlyBasic: 150_000,
      employeePfMonthly: 18_000,
      employerPfMonthly: 18_000,
      employerNpsMonthly: 21_000,
      esiEnabled: false as const,
      professionalTaxAnnual: 0,
    }
    const full14 = computeTakeHome(base({ ...common, employerNpsAnnual: 252_000 }))
    const clippedToOld10PctOfCash = computeTakeHome(
      base({ ...common, employerNpsAnnual: 193_000 }),
    )
    expect(full14.annualIncomeTax).toBeLessThan(clippedToOld10PctOfCash.annualIncomeTax)
    expect(full14.annualIncomeTax).toBeGreaterThan(0)
  })

  it('subtracts employer NPS from cash gross from CTC', () => {
    const without = computeTakeHome(
      base({
        employerNpsMonthly: 0,
        employerNpsAnnual: 0,
        esiEnabled: false,
        professionalTaxAnnual: 0,
      }),
    )
    const withNps = computeTakeHome(
      base({
        employerNpsMonthly: 5_000,
        employerNpsAnnual: 60_000,
        esiEnabled: false,
        professionalTaxAnnual: 0,
      }),
    )
    expect(withNps.monthlyGrossFromCtc).toBe(without.monthlyGrossFromCtc - 5_000)
    expect(withNps.employerNpsMonthly).toBe(5_000)
  })

  it('uses explicit employee PF amount', () => {
    const r = computeTakeHome(
      base({
        employeePfMonthly: 1_800,
        employerPfMonthly: 1_800,
        professionalTaxAnnual: 0,
        esiEnabled: false,
      }),
    )
    expect(r.employeePfMonthly).toBe(1_800)
  })

  it('splits professional tax evenly across months', () => {
    const r = computeTakeHome(base({ professionalTaxAnnual: 2_400, esiEnabled: false }))
    expect(r.professionalTaxMonthly).toBe(200)
    expect(r.professionalTaxAnnual).toBe(2_400)
  })

  it('applies ESI only when CTC gross within ceiling', () => {
    const low = computeTakeHome(
      base({
        annualCtc: 180_000,
        monthlyBasic: 7_500,
        employeePfMonthly: 900,
        employerPfMonthly: 900,
        professionalTaxAnnual: 0,
        employerNpsMonthly: 0,
      }),
    )
    if (low.monthlyGrossFromCtc <= ESI_WAGE_CEILING && low.monthlyGrossFromCtc > 0) {
      expect(low.employeeEsiMonthly).toBeGreaterThan(0)
    }
    const high = computeTakeHome(base({ annualCtc: 1_500_000 }))
    expect(high.monthlyGrossFromCtc).toBeGreaterThan(ESI_WAGE_CEILING)
    expect(high.employeeEsiMonthly).toBe(0)
  })

  it('monthly take-home is less than monthly gross', () => {
    const r = computeTakeHome(base())
    expect(r.monthlyTakeHome).toBeLessThan(r.monthlyGross)
  })

  it('higher CTC yields higher or equal take-home', () => {
    const a = computeTakeHome(
      base({
        annualCtc: 800_000,
        monthlyBasic: 33_333,
        employeePfMonthly: 4_000,
        employerPfMonthly: 4_000,
      }),
    )
    const b = computeTakeHome(
      base({
        annualCtc: 1_500_000,
        monthlyBasic: 62_500,
        employeePfMonthly: 7_500,
        employerPfMonthly: 7_500,
      }),
    )
    expect(b.monthlyTakeHome).toBeGreaterThan(a.monthlyTakeHome)
  })
})
