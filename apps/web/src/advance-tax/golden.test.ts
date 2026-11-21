import { describe, expect, it } from 'vitest'
import { computeAdvanceTax } from './compute'

/**
 * Golden tests for the advance-tax engine — statute-derived worked examples for
 * §208 (now s.404), non-company quarterly instalment percentages (15/45/75/100%),
 * §234B (now s.424), and §234C (now s.425).
 *
 * Engine simplifications pinned here:
 * - §234B uses a fixed 3-month planning sketch (statutory §234B runs from 1 Apr
 *   of the following year until payment/assessment).
 * - Shortfalls are rounded to the nearest rupee (Rule 119A ₹100 truncation is not applied).
 */

describe('Golden — Advance tax instalments & §234B / §234C (now s.424 / s.425)', () => {
  // Source: Statute-derived worked example under §208 (now s.404) & §234C (now s.425) —
  // Non-presumptive taxpayer with ₹2,50,000 total tax and ₹50,000 TDS credit has
  // net liability ₹2,00,000 split as 15% / 45% / 75% / 100% cumulative by
  // 15 Jun / 15 Sep / 15 Dec / 15 Mar.
  it('computes 15/45/75/100 instalment schedule after deducting TDS credit', () => {
    const r = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 250_000,
      tdsTcsCredit: 50_000,
      otherTaxCredit: 0,
      paidByJune: 0,
      paidBySeptember: 0,
      paidByDecember: 0,
      paidByMarch: 0,
    })
    expect(r.advanceTaxRequired).toBe(true)
    expect(r.netTaxLiability).toBe(200_000)
    expect(r.instalments.map((i) => i.cumulativeRequired)).toEqual([
      30_000, 90_000, 150_000, 200_000,
    ])
    expect(r.instalments.map((i) => i.instalmentRequired)).toEqual([30_000, 60_000, 60_000, 50_000])
  })

  // Source: Statute-derived worked example under §234C (now s.425) —
  // Net tax due ₹2,00,000; cumulative paid: Jun ₹10,000, Sep ₹70,000, Dec ₹1,40,000, Mar ₹2,00,000.
  // - Jun (15% = ₹30,000; paid ₹10,000 < 12%): shortfall ₹20,000 × 1% × 3 = ₹600
  // - Sep (45% = ₹90,000; paid ₹70,000 < 36%): shortfall ₹20,000 × 1% × 3 = ₹600
  // - Dec (75% = ₹1,50,000; paid ₹1,40,000): shortfall ₹10,000 × 1% × 3 = ₹300
  // - Mar (100% = ₹2,00,000; paid ₹2,00,000): shortfall ₹0 → ₹0
  // Total §234C = ₹1,500; §234B = ₹0 (100% paid by 31 Mar).
  it('computes §234C deferment interest across Q1–Q3 shortfalls with zero §234B when paid by March', () => {
    const r = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 200_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 10_000,
      paidBySeptember: 70_000,
      paidByDecember: 140_000,
      paidByMarch: 200_000,
    })
    expect(r.instalments.map((i) => i.shortfallFor234C)).toEqual([20_000, 20_000, 10_000, 0])
    expect(r.instalments.map((i) => i.interest234C)).toEqual([600, 600, 300, 0])
    expect(r.interest234C).toBe(1_500)
    expect(r.interest234B).toBe(0)
    expect(r.interest234BDetail.waived).toBe(true)
    expect(r.totalInterest).toBe(1_500)
  })

  // Source: Statute-derived §234C (now s.425) calculation + regression pin for the engine's
  // 3-month §234B (now s.424) planning sketch (statutory §234B runs from 1 Apr to payment date).
  // Net tax ₹1,00,000; cumulative paid: Jun ₹10,000, Sep ₹30,000, Dec ₹70,000, Mar ₹85,000.
  // §234C:
  // - Jun: (15,000 − 10,000) × 1% × 3 = ₹150
  // - Sep: (45,000 − 30,000) × 1% × 3 = ₹450
  // - Dec: (75,000 − 70,000) × 1% × 3 = ₹150
  // - Mar: (1,00,000 − 85,000) × 1% × 1 = ₹150 → total §234C = ₹900
  // §234B sketch: paid ₹85,000 < 90% (₹90,000) → unpaid ₹15,000 × 1% × 3 months = ₹450.
  it('computes §234C across all 4 quarters and pins the 3-month §234B sketch when year-end < 90%', () => {
    const r = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 100_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 10_000,
      paidBySeptember: 30_000,
      paidByDecember: 70_000,
      paidByMarch: 85_000,
    })
    expect(r.instalments.map((i) => i.interest234C)).toEqual([150, 450, 150, 150])
    expect(r.interest234C).toBe(900)
    expect(r.interest234BDetail.waived).toBe(false)
    expect(r.interest234BDetail.unpaidAmount).toBe(15_000)
    expect(r.interest234B).toBe(450)
    expect(r.totalInterest).toBe(1_350)
  })

  // Source: Proviso to §234C(1)(a) (now s.425) & §234B(1) (now s.424) —
  // No §234C if cumulative paid ≥ 12% by 15 Jun and ≥ 36% by 15 Sep;
  // No §234B if total advance tax paid by 31 Mar ≥ 90% of assessed tax.
  it('applies 12% June and 36% September §234C safe harbours and 90% §234B threshold', () => {
    const r = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 100_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 12_000,
      paidBySeptember: 36_000,
      paidByDecember: 75_000,
      paidByMarch: 90_000,
    })
    expect(r.instalments[0].easePercentApplied).toBe(12)
    expect(r.instalments[0].interest234C).toBe(0)
    expect(r.instalments[1].easePercentApplied).toBe(36)
    expect(r.instalments[1].interest234C).toBe(0)
    expect(r.instalments[2].interest234C).toBe(0)
    // March has no safe harbour: ₹10,000 × 1% × 1 month = ₹100
    expect(r.instalments[3].interest234C).toBe(100)
    expect(r.interest234C).toBe(100)
    // ₹90,000 meets the 90% threshold so §234B is waived
    expect(r.interest234B).toBe(0)
    expect(r.interest234BDetail.waived).toBe(true)
  })

  // Source: §234C(1)(a) (now s.425) — once cumulative payment drops below the 12% June or 36%
  // September safe harbour, shortfall is measured against the full 15% / 45% target (not 12% / 36%).
  // Multiples of ₹100 are used here so Rule 119A ₹100 truncation (not modelled by the engine)
  // does not affect the expected interest figures.
  it('measures June (<12%) and September (<36%) §234C shortfalls against full 15% and 45% targets', () => {
    const juneMiss = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 100_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 11_900,
      paidBySeptember: 45_000,
      paidByDecember: 75_000,
      paidByMarch: 100_000,
    })
    // Shortfall = 15,000 − 11,900 = ₹3,100 → 3,100 × 1% × 3 = ₹93
    expect(juneMiss.instalments[0].shortfallFor234C).toBe(3_100)
    expect(juneMiss.instalments[0].interest234C).toBe(93)
    expect(juneMiss.interest234C).toBe(93)
    expect(juneMiss.interest234B).toBe(0)

    const sepMiss = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 100_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 15_000,
      paidBySeptember: 35_900,
      paidByDecember: 75_000,
      paidByMarch: 100_000,
    })
    // Shortfall = 45,000 − 35,900 = ₹9,100 → 9,100 × 1% × 3 = ₹273
    expect(sepMiss.instalments[1].shortfallFor234C).toBe(9_100)
    expect(sepMiss.instalments[1].interest234C).toBe(273)
    expect(sepMiss.interest234C).toBe(273)
    expect(sepMiss.interest234B).toBe(0)
  })

  // Source: §208 (now s.404) — advance tax is not payable when net tax liability is below ₹10,000.
  it('waives advance tax and §234B/§234C interest below the ₹10,000 §208 threshold', () => {
    const r = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 19_999,
      tdsTcsCredit: 10_000,
      otherTaxCredit: 0,
      paidByJune: 0,
      paidBySeptember: 0,
      paidByDecember: 0,
      paidByMarch: 0,
    })
    expect(r.netTaxLiability).toBe(9_999)
    expect(r.advanceTaxRequired).toBe(false)
    expect(r.interest234C).toBe(0)
    expect(r.interest234B).toBe(0)
  })
})
