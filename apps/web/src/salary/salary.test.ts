import { describe, expect, it } from 'vitest'
import {
  buildRegimeBreakEvenCsv,
  computeSalaryBreakdown,
  marginalReliefAmount,
} from '@/salary/compute'
import { SALARY_LEVELS } from '@/salary/levels'
import { getAllSalaryEntries, getSalaryByPath, getSalaryBySlug } from '@/salary/registry'
import { computeTax } from '@/tax-engine'

describe('salary registry (#181)', () => {
  it('registers all 26 curated salary levels with unique slugs, titles, and descriptions', () => {
    const entries = getAllSalaryEntries()
    expect(entries).toHaveLength(26)
    expect(SALARY_LEVELS).toHaveLength(26)
    expect(new Set(entries.map((e) => e.level.slug)).size).toBe(26)
    expect(new Set(entries.map((e) => e.level.path)).size).toBe(26)
    expect(new Set(entries.map((e) => e.seoTitle)).size).toBe(26)
    expect(new Set(entries.map((e) => e.seoDescription)).size).toBe(26)

    expect(getSalaryBySlug('15-lakh')?.level.salaryRupees).toBe(1_500_000)
    expect(getSalaryByPath('/salary/1-crore/')?.level.salaryRupees).toBe(10_000_000)
    expect(getSalaryBySlug('12-75-lakh')?.level.salaryRupees).toBe(1_275_000)
  })
})

describe('salary tax computations and break-even invariants', () => {
  it('verifies key tax cliffs (₹12.75L zero tax, ₹13L marginal relief, ₹60L & ₹1Cr surcharge)', () => {
    const at1275 = getSalaryBySlug('12-75-lakh')!
    expect(at1275.newRegime.totalTax).toBe(0)

    const at13 = getSalaryBySlug('13-lakh')!
    expect(at13.newRegime.ordinaryTaxableIncome).toBe(1_225_000)
    expect(at13.newRegime.taxAfterRebate).toBe(25_000)
    expect(at13.newRegime.totalTax).toBe(26_000)
    expect(marginalReliefAmount(at13.newRegime)).toBe(38_750)

    const at60 = getSalaryBySlug('60-lakh')!
    expect(at60.newRegime.surcharge).toBeGreaterThan(0)
    expect(at60.oldRegimeNoDeductions.surcharge).toBeGreaterThan(0)

    const at1Cr = getSalaryBySlug('1-crore')!
    expect(at1Cr.newRegime.surcharge).toBeGreaterThan(0)
    expect(at1Cr.newRegime.totalTax).toBeGreaterThan(2_500_000)
  })

  it('writes non-contradictory copy when illustrative ₹2.25L deductions already zero out tax', () => {
    for (const slug of ['6-lakh', '7-lakh']) {
      const entry = getSalaryBySlug(slug)!
      expect(entry.oldRegimeCommonDeductions.totalTax).toBe(0)
      const prose = entry.bandInsights.join(' ')
      expect(prose).not.toContain('stays ₹0')
      expect(prose).toContain('already reduces old-regime tax to ₹0')
      expect(prose).toContain('beyond the ₹50,000 standard deduction')
    }
  })

  it('satisfies the exact break-even extra deduction invariant for all 26 levels', () => {
    for (const level of SALARY_LEVELS) {
      const b = computeSalaryBreakdown(level)
      const atBreakEven = computeTax({
        regime: 'old',
        salaryIncome: level.salaryRupees,
        section80Other: b.breakEvenExtraDeductions,
      }).totalTax
      expect(atBreakEven, level.slug).toBeLessThanOrEqual(b.newRegime.totalTax)

      if (b.breakEvenExtraDeductions > 0) {
        const justBelow = computeTax({
          regime: 'old',
          salaryIncome: level.salaryRupees,
          section80Other: b.breakEvenExtraDeductions - 1,
        }).totalTax
        expect(justBelow, level.slug).toBeGreaterThan(b.newRegime.totalTax)
      }
    }
  })

  it('builds a valid regime break-even CSV with 26 salary rows', () => {
    const csv = buildRegimeBreakEvenCsv()
    const lines = csv.trim().split('\n')
    expect(lines).toHaveLength(27)
    expect(lines[0]).toContain('Salary_Label,Gross_Salary_INR')
    expect(csv).toContain('₹15 lakh,1500000')
    expect(csv).toContain('₹1 crore,10000000')
  })
})
