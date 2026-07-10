import { describe, expect, it } from 'vitest'
import { compareRegimes, computeTax } from './compute'

/**
 * Expected totals include 4% health & education cess unless noted.
 * Benchmarks align with ClearTax FY 2025-26 / FY 2026-27 published examples
 * (Budget 2026 made no slab changes).
 */

describe('FY 2026-27 new regime — taxable income already net of SD', () => {
  // Pass income as otherIncome with applyStandardDeduction false so amounts
  // match published "taxable income" tables.

  it('₹12 lakh taxable → zero tax via 87A rebate', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_200_000,
      applyStandardDeduction: false,
    })
    expect(r.taxBeforeRebate).toBe(60_000)
    expect(r.rebate87A).toBe(60_000)
    expect(r.totalTax).toBe(0)
  })

  it('₹8 lakh taxable → zero tax via 87A', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 800_000,
      applyStandardDeduction: false,
    })
    expect(r.totalTax).toBe(0)
  })

  it('₹13 lakh taxable → ₹78,000 total (incl. cess)', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_300_000,
      applyStandardDeduction: false,
    })
    // 20k + 40k + 15k = 75k; +4% cess = 78,000
    expect(r.taxBeforeRebate).toBe(75_000)
    expect(r.rebate87A).toBe(0)
    expect(r.totalTax).toBe(78_000)
  })

  it('₹15 lakh taxable → ₹1,09,200 total', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_500_000,
      applyStandardDeduction: false,
    })
    // 20 + 40 + 45 = 105k; +4% = 109,200
    expect(r.taxBeforeRebate).toBe(105_000)
    expect(r.totalTax).toBe(109_200)
  })

  it('₹20 lakh taxable → ₹2,08,000 total', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 2_000_000,
      applyStandardDeduction: false,
    })
    // 20+40+60+80 = 200k; +4% = 208,000
    expect(r.taxBeforeRebate).toBe(200_000)
    expect(r.totalTax).toBe(208_000)
  })

  it('₹25 lakh taxable → ₹3,43,200 total', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 2_500_000,
      applyStandardDeduction: false,
    })
    // 20+40+60+80+100 + 30k on 1L = 330k; +4% = 343,200
    expect(r.taxBeforeRebate).toBe(330_000)
    expect(r.totalTax).toBe(343_200)
  })

  it('applies 87A marginal relief just above ₹12 lakh', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_210_000,
      applyStandardDeduction: false,
    })
    // Normal tax 61,500; excess income 10,000 → tax capped at 10,000 + 4% cess
    expect(r.taxAfterRebate).toBe(10_000)
    expect(r.totalTax).toBe(10_400)
  })
})

describe('FY 2026-27 new regime — salary with standard deduction', () => {
  it('salary ₹12.75 lakh → zero tax (SD 75k + 87A)', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_275_000,
    })
    expect(r.standardDeductionApplied).toBe(75_000)
    expect(r.taxableIncome).toBe(1_200_000)
    expect(r.totalTax).toBe(0)
  })
})

describe('FY 2026-27 old regime', () => {
  it('₹8 lakh taxable (below 60) → ₹75,400 total', () => {
    const r = computeTax({
      regime: 'old',
      otherIncome: 800_000,
      applyStandardDeduction: false,
    })
    // 2.5L@5%=12,500; 3L@20%=60,000; total 72,500 + 4% = 75,400
    expect(r.taxBeforeRebate).toBe(72_500)
    expect(r.totalTax).toBe(75_400)
  })

  it('₹5 lakh taxable → zero via 87A (old)', () => {
    const r = computeTax({
      regime: 'old',
      otherIncome: 500_000,
      applyStandardDeduction: false,
    })
    expect(r.taxBeforeRebate).toBe(12_500)
    expect(r.rebate87A).toBe(12_500)
    expect(r.totalTax).toBe(0)
  })

  it('applies old-regime standard deduction of ₹50,000', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 1_000_000,
    })
    expect(r.standardDeductionApplied).toBe(50_000)
    expect(r.taxableIncome).toBe(950_000)
  })

  it('applies Chapter VI-A deductions only in old regime', () => {
    const old = computeTax({
      regime: 'old',
      salaryIncome: 1_500_000,
      deductions: 150_000,
    })
    const neu = computeTax({
      regime: 'new',
      salaryIncome: 1_500_000,
      deductions: 150_000,
    })
    expect(old.deductionsApplied).toBe(150_000)
    expect(neu.deductionsApplied).toBe(0)
    expect(old.taxableIncome).toBe(1_500_000 - 50_000 - 150_000)
    expect(neu.taxableIncome).toBe(1_500_000 - 75_000)
  })

  it('senior citizen higher basic exemption under old regime', () => {
    const young = computeTax({
      regime: 'old',
      ageCategory: 'below60',
      otherIncome: 300_000,
      applyStandardDeduction: false,
    })
    const senior = computeTax({
      regime: 'old',
      ageCategory: 'senior',
      otherIncome: 300_000,
      applyStandardDeduction: false,
    })
    // Young: 50k @ 5% = 2,500 tax before rebate; income ≤5L so full rebate → 0
    // Senior: fully within nil slab → 0
    expect(young.taxBeforeRebate).toBe(2_500)
    expect(senior.taxBeforeRebate).toBe(0)
    expect(senior.totalTax).toBe(0)
  })
})

describe('compareRegimes', () => {
  it('recommends new regime when no large deductions', () => {
    const c = compareRegimes({
      salaryIncome: 1_500_000,
    })
    expect(c.recommended).toBe('new')
    expect(c.new.totalTax).toBeLessThan(c.old.totalTax)
    expect(c.savings).toBe(c.old.totalTax - c.new.totalTax)
  })
})

describe('edge cases', () => {
  it('handles zero income', () => {
    const r = computeTax({ regime: 'new', salaryIncome: 0 })
    expect(r.totalTax).toBe(0)
    expect(r.taxableIncome).toBe(0)
  })

  it('ignores negative inputs', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: -100,
      otherIncome: -50,
      deductions: -10,
    })
    expect(r.grossTotalIncome).toBe(0)
    expect(r.totalTax).toBe(0)
  })

  it('non-residents do not get 87A', () => {
    const r = computeTax({
      regime: 'new',
      residentialStatus: 'nonResident',
      otherIncome: 1_000_000,
      applyStandardDeduction: false,
    })
    // 20k + 20k = 40k tax; no rebate; +4% = 41,600
    expect(r.rebate87A).toBe(0)
    expect(r.taxBeforeRebate).toBe(40_000)
    expect(r.totalTax).toBe(41_600)
  })

  it('tags FY and AY correctly', () => {
    const r = computeTax({ regime: 'new', salaryIncome: 0 })
    expect(r.financialYear).toBe('2026-27')
    expect(r.assessmentYear).toBe('2027-28')
  })
})
