import { describe, expect, it } from 'vitest'
import {
  computeSurcharge,
  surchargeRateForIncome,
  taxLtcg112A,
  taxOtherCapitalGains,
} from './math'
import { FY_2026_27 } from './fy2026-27/rules'

describe('surchargeRateForIncome', () => {
  const brackets = FY_2026_27.surcharge.new

  it('is 0 at and below ₹50 lakh', () => {
    expect(surchargeRateForIncome(5_000_000, brackets)).toBe(0)
    expect(surchargeRateForIncome(4_999_999, brackets)).toBe(0)
  })

  it('is 10% just above ₹50 lakh', () => {
    expect(surchargeRateForIncome(5_000_001, brackets)).toBe(0.1)
  })

  it('is 15% above ₹1 crore', () => {
    expect(surchargeRateForIncome(10_000_001, brackets)).toBe(0.15)
  })

  it('caps at 25% for new regime above ₹5 crore', () => {
    expect(surchargeRateForIncome(50_000_001, brackets)).toBe(0.25)
  })

  it('uses 37% above ₹5 crore under old regime', () => {
    expect(surchargeRateForIncome(50_000_001, FY_2026_27.surcharge.old)).toBe(0.37)
  })
})

describe('computeSurcharge marginal relief', () => {
  const brackets = FY_2026_27.surcharge.new

  it('limits surcharge so tax+surcharge does not exceed tax(threshold)+surcharge(threshold)+excess', () => {
    // Fixed tax function: 30% of income for simplicity
    const taxFn = (income: number) => Math.round(income * 0.3)
    const income = 5_100_000 // just above 50L
    const tax = taxFn(income)
    const surcharge = computeSurcharge(tax, income, brackets, taxFn)
    const taxAt50L = taxFn(5_000_000)
    // At exactly 50L, surcharge rate is 0
    const maxPayable = taxAt50L + 0 + (income - 5_000_000)
    expect(tax + surcharge).toBeLessThanOrEqual(maxPayable)
  })
})

describe('capital gains helpers', () => {
  it('applies 112A exemption', () => {
    expect(taxLtcg112A(125_000, 0.125, 125_000)).toBe(0)
    expect(taxLtcg112A(225_000, 0.125, 125_000)).toBe(12_500)
  })

  it('taxes other CG at flat rate', () => {
    expect(taxOtherCapitalGains(100_000, 0.2)).toBe(20_000)
  })
})
