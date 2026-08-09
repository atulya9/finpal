import { describe, expect, it } from 'vitest'
import {
  ADVANCE_TAX_THRESHOLD,
  computeAdvanceTax,
  cumulativePaidByDueDate,
} from './compute'
import type { AdvanceTaxInput } from './types'

const base = (over: Partial<AdvanceTaxInput> = {}): AdvanceTaxInput => ({
  estimatedTotalTax: 200_000,
  tdsTcsCredit: 0,
  otherTaxCredit: 0,
  paidByJune: 0,
  paidBySeptember: 0,
  paidByDecember: 0,
  paidByMarch: 0,
  financialYear: '2026-27',
  ...over,
})

describe('cumulativePaidByDueDate', () => {
  it('forces non-decreasing totals so early excess carries forward', () => {
    expect(cumulativePaidByDueDate([50_000, 0, 0, 0])).toEqual([
      50_000, 50_000, 50_000, 50_000,
    ])
  })

  it('does not reduce an earlier total when a later field is lower', () => {
    expect(cumulativePaidByDueDate([50_000, 30_000, 80_000, 0])).toEqual([
      50_000, 50_000, 80_000, 80_000,
    ])
  })
})

describe('computeAdvanceTax', () => {
  it('does not require advance tax when net liability is below ₹10,000', () => {
    const r = computeAdvanceTax(
      base({ estimatedTotalTax: ADVANCE_TAX_THRESHOLD - 1, tdsTcsCredit: 0 }),
    )
    expect(r.advanceTaxRequired).toBe(false)
    expect(r.advanceTaxBase).toBe(0)
    expect(r.instalments.every((i) => i.instalmentRequired === 0)).toBe(true)
    expect(r.interest234C).toBe(0)
    expect(r.interest234B).toBe(0)
  })

  it('requires advance tax when net liability is exactly ₹10,000', () => {
    const r = computeAdvanceTax(
      base({ estimatedTotalTax: ADVANCE_TAX_THRESHOLD, tdsTcsCredit: 0 }),
    )
    expect(r.advanceTaxRequired).toBe(true)
    expect(r.advanceTaxBase).toBe(10_000)
    expect(r.instalments[0].instalmentRequired).toBe(1_500)
    expect(r.instalments[3].cumulativeRequired).toBe(10_000)
  })

  it('schedules 15/45/75/100 cumulative percents', () => {
    const r = computeAdvanceTax(base({ estimatedTotalTax: 100_000 }))
    expect(r.advanceTaxBase).toBe(100_000)
    expect(r.instalments.map((i) => i.cumulativePercent)).toEqual([15, 45, 75, 100])
    expect(r.instalments[0].instalmentRequired).toBe(15_000)
    expect(r.instalments[1].instalmentRequired).toBe(30_000)
    expect(r.instalments[2].instalmentRequired).toBe(30_000)
    expect(r.instalments[3].instalmentRequired).toBe(25_000)
  })

  it('subtracts TDS from advance tax base', () => {
    const r = computeAdvanceTax(
      base({ estimatedTotalTax: 200_000, tdsTcsCredit: 50_000 }),
    )
    expect(r.netTaxLiability).toBe(150_000)
    expect(r.instalments[0].cumulativeRequired).toBe(22_500)
  })

  it('tracks remaining after exact first instalment', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByJune: 15_000,
      }),
    )
    expect(r.instalments[0].remaining).toBe(0)
    expect(r.instalments[0].cumulativeShortfall).toBe(0)
    expect(r.totalPaid).toBe(15_000)
    expect(r.totalRemaining).toBe(85_000)
  })

  it('carries excess early payment to succeeding instalments only', () => {
    // 1L tax: 15k / 30k / 30k / 25k. Only enter 50k by June (later fields 0 → still 50k cumulative).
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByJune: 50_000,
      }),
    )
    expect(r.instalments[0].remaining).toBe(0)
    expect(r.instalments[1].remaining).toBe(0)
    expect(r.instalments[2].remaining).toBe(25_000)
    expect(r.instalments[3].remaining).toBe(25_000)
    expect(r.instalments.map((i) => i.cumulativePaid)).toEqual([
      50_000, 50_000, 50_000, 50_000,
    ])
    expect(r.totalRemaining).toBe(50_000)
  })

  it('does not use a later payment to clear an earlier due-date shortfall for 234C', () => {
    // Nothing by June; 50k only recorded by September → June shortfall still exists for interest
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidBySeptember: 50_000,
      }),
    )
    expect(r.instalments[0].cumulativePaid).toBe(0)
    expect(r.instalments[0].cumulativeShortfall).toBe(15_000)
    expect(r.instalments[0].remaining).toBe(15_000)
    expect(r.instalments[1].cumulativePaid).toBe(50_000)
    expect(r.instalments[1].remaining).toBe(0)
    expect(r.interest234C).toBeGreaterThan(0)
  })

  it('covers full year when cumulative paid by June equals tax', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByJune: 100_000,
      }),
    )
    expect(r.instalments.every((i) => i.remaining === 0)).toBe(true)
    expect(r.totalRemaining).toBe(0)
    expect(r.interest234C).toBe(0)
    expect(r.interest234B).toBe(0)
  })

  it('estimates 234C when instalments are missed', () => {
    const r = computeAdvanceTax(base({ estimatedTotalTax: 100_000 }))
    expect(r.interest234C).toBeGreaterThan(0)
  })

  it('eases first instalment 234C when at least 12% paid by June', () => {
    const unpaid = computeAdvanceTax(base({ estimatedTotalTax: 100_000 }))
    const paid12 = computeAdvanceTax(
      base({ estimatedTotalTax: 100_000, paidByJune: 12_000 }),
    )
    expect(paid12.instalments[0].shortfallFor234C).toBe(0)
    expect(paid12.instalments[0].easePercentApplied).toBe(12)
    expect(paid12.instalments[0].interest234C).toBe(0)
    expect(paid12.interest234C).toBeLessThan(unpaid.interest234C)
  })

  it('eases September 234C when at least 36% paid (even if below 45%)', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByJune: 15_000,
        paidBySeptember: 36_000,
        paidByDecember: 75_000,
        paidByMarch: 100_000,
      }),
    )
    expect(r.instalments[0].interest234C).toBe(0)
    expect(r.instalments[1].cumulativeShortfall).toBe(9_000) // vs 45k
    expect(r.instalments[1].shortfallFor234C).toBe(0)
    expect(r.instalments[1].easePercentApplied).toBe(36)
    expect(r.instalments[1].interest234C).toBe(0)
    expect(r.instalments[2].interest234C).toBe(0)
    expect(r.instalments[3].interest234C).toBe(0)
    expect(r.interest234C).toBe(0)
  })

  it('charges September 234C on shortfall vs 45% when paid is below 36%', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByJune: 15_000,
        paidBySeptember: 35_000,
        paidByDecember: 75_000,
        paidByMarch: 100_000,
      }),
    )
    expect(r.instalments[1].easePercentApplied).toBeNull()
    expect(r.instalments[1].shortfallFor234C).toBe(10_000) // 45k − 35k
    expect(r.instalments[1].interestMonths234C).toBe(3)
    expect(r.instalments[1].interest234C).toBe(300)
    expect(r.interest234C).toBe(300)
  })

  it('matches ITD-style Sep harbour: 36%+ paid, below 45%, no second-instalment 234C', () => {
    // Tax ₹45,500; 36% = ₹16,380; 45% = ₹20,475. Paid ₹19,000 by 15 Sep.
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 45_500,
        paidByJune: 6_825, // 15%
        paidBySeptember: 19_000,
        paidByDecember: 34_125, // 75%
        paidByMarch: 45_500,
      }),
    )
    expect(r.instalments[1].cumulativeRequired).toBe(20_475)
    expect(r.instalments[1].cumulativePaid).toBe(19_000)
    expect(r.instalments[1].shortfallFor234C).toBe(0)
    expect(r.instalments[1].easePercentApplied).toBe(36)
    expect(r.instalments[1].interest234C).toBe(0)
  })

  it('estimates 234B when less than 90% paid by year end', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByMarch: 50_000,
      }),
    )
    expect(r.interest234B).toBeGreaterThan(0)
  })

  it('no 234B when 90%+ paid by year end', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByMarch: 90_000,
      }),
    )
    expect(r.interest234B).toBe(0)
  })

  it('shows per-instalment 234C for missed Q1 with full Q2 catch-up', () => {
    // 1L tax: 0 by Jun, then on track from Sep (45k / 75k / 100k cumulative).
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidBySeptember: 45_000,
        paidByDecember: 75_000,
        paidByMarch: 100_000,
      }),
    )
    expect(r.instalments[0].shortfallFor234C).toBe(15_000)
    expect(r.instalments[0].interestMonths234C).toBe(3)
    expect(r.instalments[0].interest234C).toBe(450) // 15000 * 1% * 3
    expect(r.instalments[1].shortfallFor234C).toBe(0)
    expect(r.instalments[1].interest234C).toBe(0)
    expect(r.instalments[2].interest234C).toBe(0)
    expect(r.instalments[3].interest234C).toBe(0)
    expect(r.interest234C).toBe(450)
    expect(r.interest234B).toBe(0)
    expect(r.totalInterest).toBe(450)
  })

  it('exposes 234B detail when under 90%', () => {
    const r = computeAdvanceTax(
      base({
        estimatedTotalTax: 100_000,
        paidByMarch: 50_000,
      }),
    )
    expect(r.interest234BDetail.waived).toBe(false)
    expect(r.interest234BDetail.unpaidAmount).toBe(50_000)
    expect(r.interest234BDetail.interest).toBe(r.interest234B)
    expect(r.totalInterest).toBe(r.interest234C + r.interest234B)
  })
})
