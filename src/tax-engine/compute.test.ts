import { describe, expect, it } from 'vitest'
import { compareRegimes, computeTax } from './compute'

/**
 * Expected totals include 4% health & education cess unless noted.
 * Benchmarks align with ClearTax-style FY 2025-26 / FY 2026-27 examples.
 */

describe('FY 2026-27 new regime — taxable income already net of SD', () => {
  it('₹12 lakh taxable → zero tax via 87A rebate', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_200_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(60_000)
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
    expect(r.taxOnOrdinaryIncome).toBe(75_000)
    expect(r.rebate87A).toBe(0)
    expect(r.totalTax).toBe(78_000)
  })

  it('₹15 lakh taxable → ₹1,09,200 total', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_500_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(105_000)
    expect(r.totalTax).toBe(109_200)
  })

  it('₹20 lakh taxable → ₹2,08,000 total', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 2_000_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(200_000)
    expect(r.totalTax).toBe(208_000)
  })

  it('₹25 lakh taxable → ₹3,43,200 total', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 2_500_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(330_000)
    expect(r.totalTax).toBe(343_200)
  })

  it('applies 87A marginal relief just above ₹12 lakh', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_210_000,
      applyStandardDeduction: false,
    })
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
    expect(r.ordinaryTaxableIncome).toBe(1_200_000)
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
    expect(r.taxOnOrdinaryIncome).toBe(72_500)
    expect(r.totalTax).toBe(75_400)
  })

  it('₹5 lakh taxable → zero via 87A (old)', () => {
    const r = computeTax({
      regime: 'old',
      otherIncome: 500_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(12_500)
    expect(r.rebate87A).toBe(12_500)
    expect(r.totalTax).toBe(0)
  })

  it('applies old-regime standard deduction of ₹50,000', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 1_000_000,
    })
    expect(r.standardDeductionApplied).toBe(50_000)
    expect(r.ordinaryTaxableIncome).toBe(950_000)
  })

  it('applies Chapter VI-A deductions only in old regime', () => {
    const old = computeTax({
      regime: 'old',
      salaryIncome: 1_500_000,
      section80C: 150_000,
    })
    const neu = computeTax({
      regime: 'new',
      salaryIncome: 1_500_000,
      section80C: 150_000,
    })
    expect(old.chapterViaApplied).toBe(150_000)
    expect(neu.chapterViaApplied).toBe(0)
    expect(old.ordinaryTaxableIncome).toBe(1_500_000 - 50_000 - 150_000)
    expect(neu.ordinaryTaxableIncome).toBe(1_500_000 - 75_000)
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
    expect(young.taxOnOrdinaryIncome).toBe(2_500)
    expect(senior.taxOnOrdinaryIncome).toBe(0)
    expect(senior.totalTax).toBe(0)
  })
})

describe('RNOR and residency', () => {
  it('grants 87A to RNOR under new regime', () => {
    const r = computeTax({
      regime: 'new',
      residentialStatus: 'rnor',
      otherIncome: 1_000_000,
      applyStandardDeduction: false,
    })
    expect(r.rebate87A).toBeGreaterThan(0)
    expect(r.totalTax).toBe(0)
  })

  it('denies 87A to non-residents', () => {
    const r = computeTax({
      regime: 'new',
      residentialStatus: 'nonResident',
      otherIncome: 1_000_000,
      applyStandardDeduction: false,
    })
    expect(r.rebate87A).toBe(0)
    expect(r.taxOnOrdinaryIncome).toBe(40_000)
    expect(r.totalTax).toBe(41_600)
  })
})

describe('capital gains special rates', () => {
  it('taxes LTCG 112A at 12.5% above ₹1.25 lakh, not slabs', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 0,
      ltcg112A: 225_000,
      applyStandardDeduction: false,
    })
    // Taxable CG = 1L → 12,500; no slab tax
    expect(r.taxOnOrdinaryIncome).toBe(0)
    expect(r.taxOnCapitalGains).toBe(12_500)
    expect(r.totalTax).toBe(roundWithCess(12_500))
  })

  it('does not fold capital gains into ordinary slab income', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 500_000,
      ltcg112A: 500_000,
      applyStandardDeduction: true,
    })
    expect(r.ordinaryTaxableIncome).toBe(500_000 - 75_000)
    expect(r.capitalGainsIncome).toBe(500_000)
    expect(r.taxOnCapitalGains).toBe(Math.round((500_000 - 125_000) * 0.125))
  })

  it('taxes other capital gains at simplified 20%', () => {
    const r = computeTax({
      regime: 'new',
      otherCapitalGains: 100_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnCapitalGains).toBe(20_000)
    expect(r.totalTax).toBe(roundWithCess(20_000))
  })
})

describe('80CCD(2) employer NPS', () => {
  it('applies under both old and new regimes using basic+DA', () => {
    const base = {
      salaryIncome: 1_000_000,
      salaryFor80Ccd2: 1_000_000,
      section80Ccd2: 100_000,
      applyStandardDeduction: true,
    }
    const old = computeTax({ ...base, regime: 'old' })
    const neu = computeTax({ ...base, regime: 'new' })
    expect(old.section80Ccd2Applied).toBe(100_000) // 10% of 10L basic+DA
    expect(neu.section80Ccd2Applied).toBe(100_000) // within 14% of 10L
    expect(old.ordinaryTaxableIncome).toBe(1_000_000 - 50_000 - 100_000)
    expect(neu.ordinaryTaxableIncome).toBe(1_000_000 - 75_000 - 100_000)
  })

  it('caps new-regime 80CCD(2) at 14% of basic+DA, not 10% of gross', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_000_000,
      salaryFor80Ccd2: 600_000,
      section80Ccd2: 200_000,
    })
    expect(r.section80Ccd2Applied).toBe(84_000) // 14% of 6L
  })

  it('caps old-regime private 80CCD(2) at 10% of basic+DA', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 1_000_000,
      salaryFor80Ccd2: 600_000,
      section80Ccd2: 200_000,
    })
    expect(r.section80Ccd2Applied).toBe(60_000) // 10% of 6L
  })

  it('uses 14% of basic+DA for government employers under the old regime', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 1_000_000,
      salaryFor80Ccd2: 600_000,
      section80Ccd2: 200_000,
      employerKind: 'government',
    })
    expect(r.section80Ccd2Applied).toBe(84_000)
  })

  it('does not use hra.basicAndDa (may include commission) as the 80CCD(2) base', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_500_000,
      hra: { basicAndDa: 700_000 }, // e.g. 6L basic+DA + 1L commission
      salaryFor80Ccd2: 600_000,
      section80Ccd2: 200_000,
    })
    expect(r.section80Ccd2Applied).toBe(84_000) // 14% of 6L, not 98k of 7L
  })

  it('ignores HRA salary when salaryFor80Ccd2 is omitted', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_500_000,
      hra: { basicAndDa: 500_000 },
      section80Ccd2: 100_000,
    })
    expect(r.section80Ccd2Applied).toBe(0)
  })

  it('applies no 80CCD(2) when basic+DA is missing', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_000_000,
      section80Ccd2: 80_000,
    })
    expect(r.section80Ccd2Applied).toBe(0)
    expect(r.notes.some((n) => n.includes('basic + DA'))).toBe(true)
  })
})

describe('surcharge', () => {
  it('applies 10% surcharge when total income exceeds ₹50 lakh (new regime)', () => {
    // Ordinary taxable ~60L
    const r = computeTax({
      regime: 'new',
      otherIncome: 6_000_000,
      applyStandardDeduction: false,
    })
    expect(r.taxableIncome).toBe(6_000_000)
    expect(r.surcharge).toBeGreaterThan(0)
    // tax before surcharge should be significant
    expect(r.taxAfterRebate).toBeGreaterThan(1_000_000)
  })

  it('caps surcharge on capital-gains tax at 15% in the 25% band (old regime)', () => {
    // ₹2.5 Cr ordinary + ₹1 Cr §112A LTCG → total ₹3.5 Cr, 25% band.
    const r = computeTax({
      regime: 'old',
      otherIncome: 25_000_000,
      ltcg112A: 10_000_000,
      applyStandardDeduction: false,
    })
    const cgTax = Math.round((10_000_000 - 125_000) * 0.125)
    expect(r.taxOnCapitalGains).toBe(cgTax)
    expect(r.surcharge).toBe(
      Math.round(r.taxOnOrdinaryIncome * 0.25 + cgTax * 0.15),
    )
    expect(r.notes.some((n) => n.includes('capped at 15%'))).toBe(true)
  })

  it('caps surcharge on capital-gains tax at 15% above ₹5 Cr (new regime)', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 40_000_000,
      otherCapitalGains: 20_000_000,
      applyStandardDeduction: false,
    })
    const cgTax = Math.round(20_000_000 * 0.2)
    expect(r.surcharge).toBe(
      Math.round(r.taxOnOrdinaryIncome * 0.25 + cgTax * 0.15),
    )
  })

  it('uses 15% when only capital gains push total income past ₹2 Cr', () => {
    // ₹1.5 Cr ordinary + ₹1 Cr §112A: the 25% band is tested without CG,
    // so ordinary tax stays at 15% too.
    const r = computeTax({
      regime: 'old',
      otherIncome: 15_000_000,
      ltcg112A: 10_000_000,
      applyStandardDeduction: false,
    })
    expect(r.surcharge).toBe(Math.round(r.taxAfterRebate * 0.15))
    expect(r.notes.some((n) => n.includes('other tax at 15%'))).toBe(true)
  })

  it('uses the band for income excluding capital gains above ₹5 Cr (old regime)', () => {
    // ₹4 Cr ordinary + ₹2 Cr §112A: 25% on ordinary tax (not 37%), 15% on CG tax.
    const r = computeTax({
      regime: 'old',
      otherIncome: 40_000_000,
      ltcg112A: 20_000_000,
      applyStandardDeduction: false,
    })
    expect(r.surcharge).toBe(
      Math.round(r.taxOnOrdinaryIncome * 0.25 + r.taxOnCapitalGains * 0.15),
    )
  })

  it('leaves surcharge unchanged when the band is at or below 15%', () => {
    // Total ₹1.5 Cr → 15% band; the cap does not bite.
    const r = computeTax({
      regime: 'old',
      otherIncome: 10_000_000,
      ltcg112A: 5_000_000,
      applyStandardDeduction: false,
    })
    expect(r.surcharge).toBe(Math.round(r.taxAfterRebate * 0.15))
    expect(r.notes.some((n) => n.includes('capped at'))).toBe(false)
  })
})

describe('slab-rate capital gains', () => {
  it('taxes non-equity STCG at slab rates, not the 20% special rate', () => {
    const base = { regime: 'new' as const, salaryIncome: 2_000_000 }
    const without = computeTax(base)
    const withStcg = computeTax({ ...base, slabCapitalGains: 400_000 })
    // ₹19.25L → ₹23.25L taxable spans the 20% and 25% slabs: 75k×20% + 325k×25%.
    expect(withStcg.ordinaryTaxableIncome).toBe(without.ordinaryTaxableIncome + 400_000)
    expect(withStcg.taxOnOrdinaryIncome - without.taxOnOrdinaryIncome).toBe(96_250)
    expect(withStcg.taxOnCapitalGains).toBe(0)
    expect(withStcg.grossOrdinaryIncome).toBe(2_400_000)
  })

  it('keeps slab-rate STCG eligible for the §87A rebate', () => {
    // ₹10L salary + ₹1L STCG: ₹10.25L taxable, under the ₹12L rebate limit.
    const r = computeTax({ regime: 'new', salaryIncome: 1_000_000, slabCapitalGains: 100_000 })
    expect(r.totalTax).toBe(0)
  })

  it('counts toward the 25% band and does not get the special-rate cap', () => {
    // ₹1.5 Cr other + ₹1 Cr slab STCG = ₹2.5 Cr ordinary → 25% band. If slab
    // STCG were treated as special-rate, ordinary would be ₹1.5 Cr (15% band).
    const r = computeTax({
      regime: 'old',
      otherIncome: 15_000_000,
      slabCapitalGains: 10_000_000,
      otherCapitalGains: 1_000_000,
      applyStandardDeduction: false,
    })
    expect(r.ordinaryTaxableIncome).toBe(25_000_000)
    expect(r.surcharge).toBe(
      Math.round(r.taxOnOrdinaryIncome * 0.25 + r.taxOnCapitalGains * 0.15),
    )
  })
})

describe('house property and business net (including losses)', () => {
  it('reduces old-regime taxable income by a net house-property loss', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 1_000_000,
      housePropertyIncome: -200_000,
    })
    expect(r.ordinaryTaxableIncome).toBe(1_000_000 - 50_000 - 200_000)
    expect(r.grossOrdinaryIncome).toBe(800_000)
    expect(r.notes.some((n) => n.includes('House property loss'))).toBe(true)
  })

  it('applies the same net house-property figure under the new regime', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_000_000,
      housePropertyIncome: -200_000,
    })
    expect(r.ordinaryTaxableIncome).toBe(1_000_000 - 75_000 - 200_000)
    expect(r.grossOrdinaryIncome).toBe(800_000)
  })

  it('leaves positive house-property and business income unchanged', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 1_000_000,
      housePropertyIncome: 100_000,
      businessIncome: 50_000,
      applyStandardDeduction: true,
    })
    expect(r.ordinaryTaxableIncome).toBe(1_000_000 + 100_000 + 50_000 - 50_000)
    expect(r.grossOrdinaryIncome).toBe(1_150_000)
  })

  it('reduces taxable income by a net business loss', () => {
    const r = computeTax({
      regime: 'old',
      salaryIncome: 800_000,
      businessIncome: -100_000,
    })
    expect(r.ordinaryTaxableIncome).toBe(800_000 - 50_000 - 100_000)
    expect(r.notes.some((n) => n.includes('Business/profession loss'))).toBe(true)
  })
})

describe('compareRegimes', () => {
  it('recommends new regime when no large deductions', () => {
    const c = compareRegimes({
      salaryIncome: 1_500_000,
    })
    expect(c.recommended).toBe('new')
    expect(c.isTie).toBe(false)
    expect(c.new.totalTax).toBeLessThan(c.old.totalTax)
    expect(c.savings).toBe(c.old.totalTax - c.new.totalTax)
  })

  it('returns either when both regimes have the same total tax', () => {
    const c = compareRegimes({
      otherIncome: 300_000,
      applyStandardDeduction: false,
    })
    // Both regimes: income within nil/rebate bands → ₹0
    expect(c.old.totalTax).toBe(0)
    expect(c.new.totalTax).toBe(0)
    expect(c.isTie).toBe(true)
    expect(c.recommended).toBe('either')
    expect(c.savings).toBe(0)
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
      section80C: -10,
    })
    expect(r.grossOrdinaryIncome).toBe(0)
    expect(r.totalTax).toBe(0)
  })

  it('tags FY and AY correctly', () => {
    const r = computeTax({ regime: 'new', salaryIncome: 0 })
    expect(r.financialYear).toBe('2026-27')
    expect(r.assessmentYear).toBe('2027-28')
  })
})

function roundWithCess(tax: number): number {
  return tax + Math.round(tax * 0.04)
}
