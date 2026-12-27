import { describe, expect, it } from 'vitest'
import { computeTax } from './compute'

/**
 * Golden tests for the income-tax engine pinned to published official figures
 * (Union Budget 2025–26 Annex to Part B, PIB/CBDT FAQs, Finance Act rate
 * schedules) and statute-derived worked examples for Tax Year 2026–27 (AY 2027–28).
 *
 * Budget 2026 left individual slabs, §87A (now s.156) rebate, standard
 * deduction, and surcharge structure unchanged from Finance Act 2025.
 * Each test cites its source in a comment.
 */

describe('Golden — New tax regime slabs & §87A (now s.156) rebate', () => {
  // Source: Union Budget 2025–26 Speech (Annex to Part B) & PIB FAQs on New Tax Regime
  // (§115BAC, now s.202; §87A, now s.156). Tax on ₹12,00,000 taxable income:
  // 0–4L @ 0% = 0; 4–8L @ 5% = 20,000; 8–12L @ 10% = 40,000 → ₹60,000;
  // full §87A rebate of ₹60,000 brings total tax to ₹0.
  it('resident with ₹12,00,000 taxable income pays ₹0 after ₹60,000 §87A rebate', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_200_000,
      applyStandardDeduction: false,
    })
    expect(r.ordinaryTaxableIncome).toBe(1_200_000)
    expect(r.taxOnOrdinaryIncome).toBe(60_000)
    expect(r.rebate87A).toBe(60_000)
    expect(r.taxAfterRebate).toBe(0)
    expect(r.cess).toBe(0)
    expect(r.totalTax).toBe(0)
  })

  // Source: Union Budget 2025–26 PIB FAQs on New Tax Regime — salaried taxpayer
  // earning ₹12,75,000 receives ₹75,000 standard deduction → ₹12,00,000 taxable → ₹0 tax.
  it('salaried resident with ₹12,75,000 gross salary pays ₹0 (₹75,000 SD + §87A rebate)', () => {
    const r = computeTax({
      regime: 'new',
      salaryIncome: 1_275_000,
    })
    expect(r.standardDeductionApplied).toBe(75_000)
    expect(r.ordinaryTaxableIncome).toBe(1_200_000)
    expect(r.rebate87A).toBe(60_000)
    expect(r.totalTax).toBe(0)
  })

  // Source: Union Budget 2025–26 Speech (Annex to Part B) slab-rate table
  // for ₹16L, ₹20L, ₹24L, and ₹50L taxable income under §115BAC (now s.202),
  // plus 4% Health & Education Cess per Finance Act First Schedule.
  it.each([
    // ₹16L: 20k + 40k + 60k = 1,20,000; cess 4% = 4,800 → 1,24,800
    { income: 1_600_000, slabTax: 120_000, cess: 4_800, total: 124_800 },
    // ₹20L: 1,20,000 + 80,000 = 2,00,000; cess 4% = 8,000 → 2,08,000
    { income: 2_000_000, slabTax: 200_000, cess: 8_000, total: 208_000 },
    // ₹24L: 2,00,000 + 1,00,000 = 3,00,000; cess 4% = 12,000 → 3,12,000
    { income: 2_400_000, slabTax: 300_000, cess: 12_000, total: 312_000 },
    // ₹50L: 3,00,000 + 26L × 30% (7,80,000) = 10,80,000; surcharge 0; cess 43,200 → 11,23,200
    { income: 5_000_000, slabTax: 1_080_000, cess: 43_200, total: 1_123_200 },
  ])('new regime slab benchmark at ₹$income taxable income', ({ income, slabTax, cess, total }) => {
    const r = computeTax({
      regime: 'new',
      otherIncome: income,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(slabTax)
    expect(r.rebate87A).toBe(0)
    expect(r.surcharge).toBe(0)
    expect(r.cess).toBe(cess)
    expect(r.totalTax).toBe(total)
  })

  // Source: Finance Act 2025 / Income-tax Act, 2025 s.156 (formerly §87A) —
  // rebate is available only to resident individuals; non-residents pay full slab tax.
  it('non-resident at ₹12,00,000 gets no §87A rebate and pays ₹62,400 (incl. cess)', () => {
    const r = computeTax({
      regime: 'new',
      residentialStatus: 'nonResident',
      otherIncome: 1_200_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(60_000)
    expect(r.rebate87A).toBe(0)
    expect(r.cess).toBe(2_400)
    expect(r.totalTax).toBe(62_400)
  })

  // Source: Finance Act 2025 / PIB & CBDT FAQs on §87A (now s.156) under the new regime —
  // §87A rebate applies only to tax on normal slab income, never to special-rate capital gains
  // (§111A, now s.196; §112A, now s.198). At ₹10L ordinary + ₹2L §111A STCG (total ₹12L):
  // ordinary tax ₹40,000 is rebated in full, while 20% STCG tax ₹40,000 remains payable (+ 4% cess ₹1,600).
  it('excludes special-rate capital gains tax from new-regime §87A rebate at ₹12,00,000 total income', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_000_000,
      otherCapitalGains: 200_000,
      applyStandardDeduction: false,
    })
    expect(r.taxableIncome).toBe(1_200_000)
    expect(r.taxOnOrdinaryIncome).toBe(40_000)
    expect(r.taxOnCapitalGains).toBe(40_000)
    expect(r.rebate87A).toBe(40_000)
    expect(r.taxAfterRebate).toBe(40_000)
    expect(r.cess).toBe(1_600)
    expect(r.totalTax).toBe(41_600)
  })
})

describe('Golden — New regime §87A (now s.156) marginal relief', () => {
  // Source: Union Budget 2025–26 PIB / CBDT FAQs on Marginal Relief under §87A
  // (now s.156) for incomes marginally exceeding ₹12,00,000:
  // - ₹12,10,000: slab tax ₹61,500 → capped at excess ₹10,000 (+ 4% cess ₹400 = ₹10,400)
  // - ₹12,50,000: slab tax ₹67,500 → capped at excess ₹50,000 (+ 4% cess ₹2,000 = ₹52,000)
  // - ₹12,70,000: slab tax ₹70,500 → capped at excess ₹70,000 (+ 4% cess ₹2,800 = ₹72,800)
  // - ₹12,75,000: slab tax ₹71,250 < excess ₹75,000 → marginal relief phases out (+ cess ₹2,850 = ₹74,100)
  it.each([
    { income: 1_210_000, slabTax: 61_500, afterRelief: 10_000, cess: 400, total: 10_400 },
    { income: 1_250_000, slabTax: 67_500, afterRelief: 50_000, cess: 2_000, total: 52_000 },
    { income: 1_270_000, slabTax: 70_500, afterRelief: 70_000, cess: 2_800, total: 72_800 },
    { income: 1_275_000, slabTax: 71_250, afterRelief: 71_250, cess: 2_850, total: 74_100 },
  ])(
    'marginal relief at ₹$income taxable income (before cess: ₹$afterRelief)',
    ({ income, slabTax, afterRelief, cess, total }) => {
      const r = computeTax({
        regime: 'new',
        otherIncome: income,
        applyStandardDeduction: false,
      })
      expect(r.taxOnOrdinaryIncome).toBe(slabTax)
      expect(r.taxAfterRebate).toBe(afterRelief)
      expect(r.cess).toBe(cess)
      expect(r.totalTax).toBe(total)
    },
  )
})

describe('Golden — Old tax regime slabs, age brackets & §87A (now s.156) rebate', () => {
  // Source: Finance Act First Schedule Part III & §87A (now s.156) —
  // Old regime resident below 60 at ₹5,00,000: 2.5L × 5% = ₹12,500; §87A rebate = ₹12,500 → ₹0.
  it('below-60 resident at ₹5,00,000 pays ₹0 via ₹12,500 §87A rebate', () => {
    const r = computeTax({
      regime: 'old',
      ageCategory: 'below60',
      otherIncome: 500_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(12_500)
    expect(r.rebate87A).toBe(12_500)
    expect(r.totalTax).toBe(0)
  })

  // Source: Finance Act First Schedule Part III & §87A (now s.156) —
  // Old regime has NO marginal relief above ₹5,00,000: at ₹5,10,000,
  // slab tax = 12,500 + 10,000 × 20% = ₹14,500; cess 4% = ₹580 → ₹15,080.
  it('below-60 resident at ₹5,10,000 loses §87A rebate with no marginal relief', () => {
    const r = computeTax({
      regime: 'old',
      ageCategory: 'below60',
      otherIncome: 510_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(14_500)
    expect(r.rebate87A).toBe(0)
    expect(r.taxAfterRebate).toBe(14_500)
    expect(r.cess).toBe(580)
    expect(r.totalTax).toBe(15_080)
  })

  // Source: Finance Act First Schedule Part III (statute-derived worked examples) —
  // Old regime basic exemption limits at ₹10,00,000 taxable income:
  // - Below 60 (₹2.5L exempt): 12,500 + 1,00,000 = ₹1,12,500 (+ 4% cess ₹4,500 = ₹1,17,000)
  // - Senior 60–79 (₹3L exempt): 10,000 + 1,00,000 = ₹1,10,000 (+ 4% cess ₹4,400 = ₹1,14,400)
  // - Super senior 80+ (₹5L exempt): 0 + 1,00,000 = ₹1,00,000 (+ 4% cess ₹4,000 = ₹1,04,000)
  it.each([
    { ageCategory: 'below60' as const, slabTax: 112_500, cess: 4_500, total: 117_000 },
    { ageCategory: 'senior' as const, slabTax: 110_000, cess: 4_400, total: 114_400 },
    { ageCategory: 'superSenior' as const, slabTax: 100_000, cess: 4_000, total: 104_000 },
  ])(
    'old regime ₹10,00,000 taxable income for $ageCategory',
    ({ ageCategory, slabTax, cess, total }) => {
      const r = computeTax({
        regime: 'old',
        ageCategory,
        otherIncome: 1_000_000,
        applyStandardDeduction: false,
      })
      expect(r.taxOnOrdinaryIncome).toBe(slabTax)
      expect(r.cess).toBe(cess)
      expect(r.totalTax).toBe(total)
    },
  )
})

describe('Golden — Surcharge with marginal relief', () => {
  // Source: Finance Act First Schedule Part III, Paragraph A (statute-derived marginal relief
  // illustration at ₹50L → ₹51L, old regime).
  // Tax at ₹50L = ₹13,12,500 (surcharge ₹0).
  // Tax at ₹51L = ₹13,42,500; 10% surcharge without relief = ₹1,34,250 → ₹14,76,750.
  // Max payable with marginal relief = ₹13,12,500 + ₹1,00,000 = ₹14,12,500.
  // Marginal relief = ₹64,250 → surcharge after relief = ₹70,000.
  // Cess @ 4% on ₹14,12,500 = ₹56,500 → total tax = ₹14,69,000.
  it('old regime ₹51,00,000 — 10% surcharge with marginal relief above ₹50 lakh', () => {
    const r = computeTax({
      regime: 'old',
      otherIncome: 5_100_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(1_342_500)
    expect(r.surcharge).toBe(70_000)
    expect(r.taxAfterRebate + r.surcharge).toBe(1_412_500)
    expect(r.cess).toBe(56_500)
    expect(r.totalTax).toBe(1_469_000)
  })

  // Source: Finance Act 2025 First Schedule Part III (statute-derived marginal relief
  // at ₹50L, ₹1 Cr, and ₹2 Cr thresholds under §115BAC, now s.202):
  // - ₹51L (0% → 10%): tax ₹11,10,000; threshold ₹10,80,000 + ₹1L = ₹11,80,000 → surcharge ₹70,000; cess ₹47,200 → ₹12,27,200
  // - ₹1.01 Cr (10% → 15%): tax ₹26,10,000; threshold ₹28,38,000 + ₹1L = ₹29,38,000 → surcharge ₹3,28,000; cess ₹1,17,520 → ₹30,55,520
  // - ₹2.01 Cr (15% → 25%): tax ₹56,10,000; threshold ₹64,17,000 + ₹1L = ₹65,17,000 → surcharge ₹9,07,000; cess ₹2,60,680 → ₹67,77,680
  it.each([
    { income: 5_100_000, tax: 1_110_000, surcharge: 70_000, cess: 47_200, total: 1_227_200 },
    { income: 10_100_000, tax: 2_610_000, surcharge: 328_000, cess: 117_520, total: 3_055_520 },
    { income: 20_100_000, tax: 5_610_000, surcharge: 907_000, cess: 260_680, total: 6_777_680 },
  ])(
    'new regime ₹$income — surcharge with marginal relief',
    ({ income, tax, surcharge, cess, total }) => {
      const r = computeTax({
        regime: 'new',
        otherIncome: income,
        applyStandardDeduction: false,
      })
      expect(r.taxOnOrdinaryIncome).toBe(tax)
      expect(r.surcharge).toBe(surcharge)
      expect(r.cess).toBe(cess)
      expect(r.totalTax).toBe(total)
    },
  )

  // Source: Finance Act First Schedule Part III (statute-derived marginal relief at ₹1 Cr → ₹1.01 Cr, old regime).
  // Tax at ₹1 Cr = ₹28,12,500; 10% surcharge = ₹2,81,250 → ₹30,93,750.
  // Tax at ₹1.01 Cr = ₹28,42,500; 15% surcharge without relief = ₹4,26,375 → ₹32,68,875.
  // Max payable = ₹30,93,750 + ₹1,00,000 = ₹31,93,750 → surcharge after relief = ₹3,51,250.
  // Cess @ 4% on ₹31,93,750 = ₹1,27,750 → total tax = ₹33,21,500.
  it('old regime ₹1,01,00,000 — 15% surcharge with marginal relief above ₹1 crore', () => {
    const r = computeTax({
      regime: 'old',
      otherIncome: 10_100_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(2_842_500)
    expect(r.surcharge).toBe(351_250)
    expect(r.taxAfterRebate + r.surcharge).toBe(3_193_750)
    expect(r.cess).toBe(127_750)
    expect(r.totalTax).toBe(3_321_500)
  })

  // Source: Finance Act First Schedule Part III (statute-derived marginal relief at ₹2 Cr → ₹2.01 Cr, old regime).
  // Tax at ₹2 Cr = ₹58,12,500; 15% surcharge = ₹8,71,875 → ₹66,84,375.
  // Tax at ₹2.01 Cr = ₹58,42,500; 25% surcharge without relief = ₹14,60,625 → ₹73,03,125.
  // Max payable = ₹66,84,375 + ₹1,00,000 = ₹67,84,375 → surcharge after relief = ₹9,41,875.
  // Cess @ 4% on ₹67,84,375 = ₹2,71,375 → total tax = ₹70,55,750.
  it('old regime ₹2,01,00,000 — 25% surcharge with marginal relief above ₹2 crore', () => {
    const r = computeTax({
      regime: 'old',
      otherIncome: 20_100_000,
      applyStandardDeduction: false,
    })
    expect(r.taxOnOrdinaryIncome).toBe(5_842_500)
    expect(r.surcharge).toBe(941_875)
    expect(r.taxAfterRebate + r.surcharge).toBe(6_784_375)
    expect(r.cess).toBe(271_375)
    expect(r.totalTax).toBe(7_055_750)
  })

  // Source: Finance Act 2023 / First Schedule Part III — Old regime applies 37% surcharge
  // above ₹5 crore (with marginal relief), whereas new regime (§115BAC, now s.202) caps
  // surcharge at 25% even above ₹5 crore.
  it('₹5,01,00,000 — old regime applies 37% with marginal relief; new regime caps at 25%', () => {
    const oldRes = computeTax({
      regime: 'old',
      otherIncome: 50_100_000,
      applyStandardDeduction: false,
    })
    // Tax at ₹5 Cr = ₹1,48,12,500; 25% surcharge = ₹37,03,125 → ₹1,85,15,625.
    // Tax at ₹5.01 Cr = ₹1,48,42,500; max payable = ₹1,86,15,625 → surcharge = ₹37,73,125.
    expect(oldRes.taxOnOrdinaryIncome).toBe(14_842_500)
    expect(oldRes.surcharge).toBe(3_773_125)
    expect(oldRes.cess).toBe(744_625)
    expect(oldRes.totalTax).toBe(19_360_250)

    const newRes = computeTax({
      regime: 'new',
      otherIncome: 50_100_000,
      applyStandardDeduction: false,
    })
    // Tax at ₹5.01 Cr = ₹3,00,000 + ₹4,77,00,000 × 30% = ₹1,46,10,000.
    // Surcharge capped at 25% = ₹36,52,500; cess 4% on ₹1,82,62,500 = ₹7,30,500 → ₹1,89,93,000.
    expect(newRes.taxOnOrdinaryIncome).toBe(14_610_000)
    expect(newRes.surcharge).toBe(3_652_500)
    expect(newRes.cess).toBe(730_500)
    expect(newRes.totalTax).toBe(18_993_000)
  })

  // Source: Finance Act 2022 / First Schedule Part III — surcharge on special-rate capital gains
  // (§112A, now s.198) is capped at 15% even when total income exceeds ₹2 crore.
  it('caps surcharge on §112A (now s.198) LTCG at 15% when ordinary income > ₹2 crore (total ₹3 crore)', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 25_000_000,
      ltcg112A: 5_000_000,
      applyStandardDeduction: false,
    })
    // Ordinary tax on ₹2.5 Cr = 3,00,000 + 2,26,00,000 × 30% = ₹70,80,000 (surcharge @ 25% = ₹17,70,000)
    // LTCG tax = (50,00,000 - 1,25,000) × 12.5% = ₹6,09,375 (surcharge capped @ 15% = ₹91,406.25)
    // Combined surcharge = round(17,70,000 + 91,406.25) = ₹18,61,406
    // Cess = round((76,89,375 + 18,61,406) × 4%) = ₹3,82,031 → totalTax = ₹99,32,812
    expect(r.taxOnOrdinaryIncome).toBe(7_080_000)
    expect(r.taxOnCapitalGains).toBe(609_375)
    expect(r.surcharge).toBe(1_861_406)
    expect(r.cess).toBe(382_031)
    expect(r.totalTax).toBe(9_932_812)
  })

  // Source: Finance Act 2022 / First Schedule Part III — bands above 15% are tested excluding
  // special-rate capital gains, so when ordinary income is ≤ ₹2 Cr (₹1.8 Cr) and §112A LTCG (₹50L)
  // pushes total income past ₹2 Cr (₹2.3 Cr), surcharge stays at 15% on both heads.
  it('keeps surcharge at 15% on both heads when only §112A LTCG pushes total income above ₹2 crore', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 18_000_000,
      ltcg112A: 5_000_000,
      applyStandardDeduction: false,
    })
    // Ordinary tax on ₹1.8 Cr = 3,00,000 + 1,56,00,000 × 30% = ₹49,80,000 (15% surcharge = ₹7,47,000)
    // LTCG tax = ₹6,09,375 (15% surcharge = ₹91,406.25) → combined surcharge = ₹8,38,406
    // Cess = round((55,89,375 + 8,38,406) × 4%) = ₹2,57,111 → totalTax = ₹66,84,892
    expect(r.taxOnOrdinaryIncome).toBe(4_980_000)
    expect(r.taxOnCapitalGains).toBe(609_375)
    expect(r.surcharge).toBe(838_406)
    expect(r.cess).toBe(257_111)
    expect(r.totalTax).toBe(6_684_892)
  })
})

describe('Golden — Chapter VI-A (now Chapter VIII) §80C, §80D & §80CCD(2) caps', () => {
  // Source: Statutory caps under §80C (now s.123: ₹1,50,000), §80CCD(1B) (now s.124(3): ₹50,000),
  // and §80D (now s.126: ₹25,000 self < 60 + ₹50,000 senior parents ≥ 60 = ₹75,000).
  it('caps §80C, §80CCD(1B), and §80D (self < 60 + senior parents) in old regime', () => {
    const r = computeTax({
      regime: 'old',
      ageCategory: 'below60',
      salaryIncome: 1_200_000,
      section80C: 170_000,
      section80Ccd1b: 60_000,
      section80DSelf: 28_000,
      section80DParents: 55_000,
      section80DParentsSenior: true,
    })
    // SD ₹50,000 + Chapter VI-A (1,50,000 + 50,000 + 25,000 + 50,000 = ₹2,75,000)
    // Taxable = 12,00,000 - 3,25,000 = ₹8,75,000
    // Old slab tax = 12,500 + 3,75,000 × 20% = ₹87,500; cess 4% = ₹3,500 → ₹91,000
    expect(r.standardDeductionApplied).toBe(50_000)
    expect(r.chapterViaApplied).toBe(275_000)
    expect(r.ordinaryTaxableIncome).toBe(875_000)
    expect(r.taxOnOrdinaryIncome).toBe(87_500)
    expect(r.cess).toBe(3_500)
    expect(r.totalTax).toBe(91_000)
  })

  // Source: Statutory caps under §80D (now s.126) — below-60 taxpayer with non-senior parents
  // gets ₹25,000 (self) + ₹25,000 (parents) = ₹50,000 maximum deduction.
  it('caps §80D at ₹50,000 (₹25,000 + ₹25,000) when both self and parents are below 60', () => {
    const r = computeTax({
      regime: 'old',
      ageCategory: 'below60',
      otherIncome: 1_000_000,
      section80DSelf: 30_000,
      section80DParents: 35_000,
      section80DParentsSenior: false,
      applyStandardDeduction: false,
    })
    expect(r.chapterViaApplied).toBe(50_000)
    expect(r.ordinaryTaxableIncome).toBe(950_000)
    // Old slab tax on ₹9.5L = 12,500 + 4,50,000 × 20% = ₹1,02,500; cess ₹4,100 → ₹1,06,600
    expect(r.taxOnOrdinaryIncome).toBe(102_500)
    expect(r.cess).toBe(4_100)
    expect(r.totalTax).toBe(106_600)
  })

  // Source: Statutory caps under §80D (now s.126) —
  // senior citizen (≥ 60) paying for self and senior parents gets ₹50,000 + ₹50,000 = ₹1,00,000 max.
  it('allows combined ₹1,00,000 §80D cap for senior citizen with senior parents', () => {
    const r = computeTax({
      regime: 'old',
      ageCategory: 'senior',
      otherIncome: 1_000_000,
      section80DSelf: 65_000,
      section80DParents: 65_000,
      section80DParentsSenior: true,
      applyStandardDeduction: false,
    })
    expect(r.chapterViaApplied).toBe(100_000)
    expect(r.ordinaryTaxableIncome).toBe(900_000)
    // Senior old regime on ₹9L: 0–3L (0) + 3–5L (10,000) + 5–9L (80,000) = ₹90,000; cess ₹3,600 → ₹93,600
    expect(r.taxOnOrdinaryIncome).toBe(90_000)
    expect(r.totalTax).toBe(93_600)
  })

  // Source: §115BAC(2) (now s.202) — Chapter VI-A deductions such as §80C (now s.123) and
  // §80D (now s.126) are disallowed under the new tax regime.
  it('disallows §80C and §80D deductions under the new tax regime', () => {
    const r = computeTax({
      regime: 'new',
      otherIncome: 1_500_000,
      section80C: 150_000,
      section80DSelf: 25_000,
      section80DParents: 50_000,
      section80DParentsSenior: true,
      applyStandardDeduction: false,
    })
    expect(r.chapterViaApplied).toBe(0)
    expect(r.ordinaryTaxableIncome).toBe(1_500_000)
    expect(r.taxOnOrdinaryIncome).toBe(105_000)
    expect(r.totalTax).toBe(109_200)
  })

  // Source: Finance (No. 2) Act, 2024 amendment to §80CCD(2) (now s.124(1)/(2)) —
  // Employer NPS deduction is capped at 14% of basic + DA in the new regime (and for
  // government employers in either regime), and 10% for private employers in the old regime.
  it('enforces §80CCD(2) (now s.124(1)) 14% new-regime / government and 10% old-regime private caps', () => {
    const newPrivate = computeTax({
      regime: 'new',
      salaryIncome: 2_000_000,
      section80Ccd2: 150_000,
      salaryFor80Ccd2: 1_000_000,
      employerKind: 'private',
    })
    // Taxable = 20L − 75k SD − 1.4L = ₹17,85,000; tax = 1,20,000 + 1,85,000 × 20% = ₹1,57,000; + 4% cess = ₹1,63,280
    expect(newPrivate.section80Ccd2Applied).toBe(140_000)
    expect(newPrivate.ordinaryTaxableIncome).toBe(1_785_000)
    expect(newPrivate.totalTax).toBe(163_280)

    const oldPrivate = computeTax({
      regime: 'old',
      salaryIncome: 2_000_000,
      section80Ccd2: 150_000,
      salaryFor80Ccd2: 1_000_000,
      employerKind: 'private',
    })
    // Taxable = 20L − 50k SD − 1.0L = ₹18,50,000; tax = 1,12,500 + 8,50,000 × 30% = ₹3,67,500; + 4% cess = ₹3,82,200
    expect(oldPrivate.section80Ccd2Applied).toBe(100_000)
    expect(oldPrivate.ordinaryTaxableIncome).toBe(1_850_000)
    expect(oldPrivate.totalTax).toBe(382_200)

    const oldGovt = computeTax({
      regime: 'old',
      salaryIncome: 2_000_000,
      section80Ccd2: 150_000,
      salaryFor80Ccd2: 1_000_000,
      employerKind: 'government',
    })
    // Taxable = 20L − 50k SD − 1.4L = ₹18,10,000; tax = 1,12,500 + 8,10,000 × 30% = ₹3,55,500; + 4% cess = ₹3,69,720
    expect(oldGovt.section80Ccd2Applied).toBe(140_000)
    expect(oldGovt.ordinaryTaxableIncome).toBe(1_810_000)
    expect(oldGovt.totalTax).toBe(369_720)
  })
})
