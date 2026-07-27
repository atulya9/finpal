import { describe, expect, it } from 'vitest'
import { formatMonthsAsYearsMonths } from '@/lib/format'
import {
  computeLoanEmi,
  computeMonthlyEmi,
  prepaymentByMonth,
  prepaymentWarnings,
} from './compute'

describe('computeMonthlyEmi', () => {
  it('returns 0 for zero principal or tenure', () => {
    expect(computeMonthlyEmi(0, 0.01, 120)).toBe(0)
    expect(computeMonthlyEmi(100_000, 0.01, 0)).toBe(0)
  })

  it('splits principal evenly when rate is zero', () => {
    expect(computeMonthlyEmi(120_000, 0, 12)).toBe(10_000)
  })

  it('matches known EMI for sample home loan', () => {
    const r = 0.085 / 12
    const emi = computeMonthlyEmi(5_000_000, r, 240)
    expect(Math.round(emi)).toBe(43_391)
  })
})

describe('prepaymentByMonth', () => {
  it('maps every-N-months payments with a configurable interval', () => {
    const map = prepaymentByMonth(
      [
        {
          id: 'a',
          label: 'Annual',
          amount: 100_000,
          schedule: 'every',
          everyMonths: 12,
        },
        {
          id: 's',
          label: 'Semi',
          amount: 50_000,
          schedule: 'every',
          everyMonths: 6,
        },
      ],
      24,
    )
    expect(map.get(6)).toBe(50_000)
    expect(map.get(12)).toBe(150_000) // annual + semi
    expect(map.get(18)).toBe(50_000)
    expect(map.get(24)).toBe(150_000)
  })

  it('maps quarterly (every 3 months)', () => {
    const map = prepaymentByMonth(
      [
        {
          id: 'q',
          label: 'Quarterly',
          amount: 25_000,
          schedule: 'every',
          everyMonths: 3,
        },
      ],
      12,
    )
    expect(map.get(3)).toBe(25_000)
    expect(map.get(6)).toBe(25_000)
    expect(map.get(9)).toBe(25_000)
    expect(map.get(12)).toBe(25_000)
    expect(map.get(1)).toBeUndefined()
  })

  it('maps a one-time payment after year+month', () => {
    const map = prepaymentByMonth(
      [
        {
          id: 'o',
          label: 'Bonus',
          amount: 200_000,
          schedule: 'after',
          atYear: 2,
          atMonth: 3,
        },
      ],
      60,
    )
    // year 2 month 3 → month 15
    expect(map.get(15)).toBe(200_000)
    expect(map.get(14)).toBeUndefined()
  })
})

describe('computeLoanEmi', () => {
  it('returns empty schedule without principal or tenure', () => {
    const r = computeLoanEmi({
      principal: 0,
      annualRatePercent: 10,
      tenureMonths: 120,
    })
    expect(r.emi).toBe(0)
    expect(r.monthly).toHaveLength(0)
  })

  it('zero-interest loan: total payment equals principal', () => {
    const r = computeLoanEmi({
      principal: 240_000,
      annualRatePercent: 0,
      tenureMonths: 24,
    })
    expect(r.emi).toBe(10_000)
    expect(r.totalInterest).toBe(0)
    expect(r.totalPayment).toBe(240_000)
    expect(r.monthly).toHaveLength(24)
    expect(r.monthly[23]!.balanceAfter).toBe(0)
  })

  it('amortization clears balance and interest equals total − principal − prepay', () => {
    const r = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 60,
    })
    expect(r.monthly).toHaveLength(60)
    expect(r.monthly[59]!.balanceAfter).toBe(0)
    expect(r.totalPayment).toBe(r.totalInterest + 1_000_000 + r.totalPrepayments)
    const prinSum = r.monthly.reduce(
      (s, m) => s + m.principalComponent + m.prepayment,
      0,
    )
    expect(Math.abs(prinSum - 1_000_000)).toBeLessThan(5)
  })

  it('builds year aggregates', () => {
    const r = computeLoanEmi({
      principal: 500_000,
      annualRatePercent: 9,
      tenureMonths: 36,
    })
    expect(r.yearly).toHaveLength(3)
    const prinYears = r.yearly.reduce(
      (s, y) => s + y.principalPaid + y.prepaymentPaid,
      0,
    )
    expect(Math.abs(prinYears - 500_000)).toBeLessThan(10)
    expect(r.yearly[2]!.balanceAfter).toBe(0)
  })

  it('caps tenure at max months', () => {
    const r = computeLoanEmi({
      principal: 100_000,
      annualRatePercent: 0,
      tenureMonths: 9999,
    })
    expect(r.tenureMonths).toBe(50 * 12)
  })

  it('prepayments reduce interest and may shorten the loan', () => {
    const base = computeLoanEmi({
      principal: 2_000_000,
      annualRatePercent: 9,
      tenureMonths: 120,
    })
    const withPrepay = computeLoanEmi({
      principal: 2_000_000,
      annualRatePercent: 9,
      tenureMonths: 120,
      prepayments: [
        {
          id: 'p1',
          label: 'Annual bonus',
          amount: 100_000,
          schedule: 'every',
          everyMonths: 12,
        },
      ],
    })
    expect(withPrepay.totalInterest).toBeLessThan(base.totalInterest)
    expect(withPrepay.interestSaved).toBeGreaterThan(0)
    expect(withPrepay.monthsToClose).toBeLessThanOrEqual(base.monthsToClose)
    expect(withPrepay.totalPrepayments).toBeGreaterThan(0)
    expect(withPrepay.monthly.some((m) => m.prepayment > 0)).toBe(true)
  })

  it('after-schedule prepayment is applied in the chosen month', () => {
    const r = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 60,
      prepayments: [
        {
          id: 'bonus',
          label: 'Bonus',
          amount: 200_000,
          schedule: 'after',
          atYear: 1,
          atMonth: 6,
        },
      ],
    })
    const m6 = r.monthly.find((m) => m.month === 6)
    expect(m6?.prepayment).toBe(200_000)
  })

  it('reduceTenure keeps EMI and may close early', () => {
    const r = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 120,
      prepaymentImpact: 'reduceTenure',
      prepayments: [
        {
          id: 'p',
          label: 'Bonus',
          amount: 300_000,
          schedule: 'after',
          atYear: 1,
          atMonth: 1,
        },
      ],
    })
    expect(r.prepaymentImpact).toBe('reduceTenure')
    expect(r.revisedEmi).toBe(r.emi)
    expect(r.monthsToClose).toBeLessThan(120)
    // Regular instalments (non-closing) stay at original EMI
    const mid = r.monthly.find((m) => m.month === 2 && m.prepayment === 0)
    if (mid) expect(mid.emi).toBe(r.emi)
  })

  it('reduceEmi lowers EMI and keeps full scheduled tenure', () => {
    const base = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 120,
    })
    const r = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 120,
      prepaymentImpact: 'reduceEmi',
      prepayments: [
        {
          id: 'p',
          label: 'Bonus',
          amount: 300_000,
          schedule: 'after',
          atYear: 1,
          atMonth: 12,
        },
      ],
    })
    expect(r.prepaymentImpact).toBe('reduceEmi')
    expect(r.monthsToClose).toBe(120)
    expect(r.revisedEmi).toBeLessThan(r.emi)
    expect(r.totalInterest).toBeLessThan(base.totalInterest)
    // After prepayment month, instalments use the revised EMI (until final closing)
    const after = r.monthly.find((m) => m.month === 13)
    expect(after?.emi).toBe(r.revisedEmi)
  })

  it('warns when after-prepay is past tenure', () => {
    const r = computeLoanEmi({
      principal: 500_000,
      annualRatePercent: 9,
      tenureMonths: 24,
      prepayments: [
        {
          id: 'late',
          label: 'Too late',
          amount: 100_000,
          schedule: 'after',
          atYear: 5,
          atMonth: 1,
        },
      ],
    })
    expect(r.totalPrepayments).toBe(0)
    expect(r.warnings.length).toBeGreaterThan(0)
    expect(r.warnings[0]).toMatch(/will not be applied/i)
  })

  it('warns when every-interval exceeds tenure', () => {
    const warnings = prepaymentWarnings(
      [
        {
          id: 'x',
          label: 'Rare',
          amount: 50_000,
          schedule: 'every',
          everyMonths: 36,
        },
      ],
      24,
    )
    expect(warnings.length).toBe(1)
    expect(warnings[0]).toMatch(/no instalments match/i)
  })

  it('year rows include prepaymentPaid used by charts', () => {
    const r = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 24,
      prepayments: [
        {
          id: 'a',
          label: 'Bonus',
          amount: 50_000,
          schedule: 'every',
          everyMonths: 12,
        },
      ],
    })
    const prepYears = r.yearly.filter((y) => y.prepaymentPaid > 0)
    expect(prepYears.length).toBeGreaterThan(0)
    expect(r.yearly.reduce((s, y) => s + y.prepaymentPaid, 0)).toBe(r.totalPrepayments)
  })

  it('notes use years+months for early close', () => {
    const r = computeLoanEmi({
      principal: 1_000_000,
      annualRatePercent: 10,
      tenureMonths: 120,
      prepaymentImpact: 'reduceTenure',
      prepayments: [
        {
          id: 'p',
          label: 'Bonus',
          amount: 300_000,
          schedule: 'after',
          atYear: 1,
          atMonth: 1,
        },
      ],
    })
    const closeNote = r.notes.find((n) => n.startsWith('Loan closes in'))
    expect(closeNote).toBeTruthy()
    expect(closeNote).toContain(formatMonthsAsYearsMonths(r.monthsToClose))
    expect(closeNote).not.toMatch(/closes in \d+ months instead/)
  })

  it('accounting identity holds with prepays', () => {
    const r = computeLoanEmi({
      principal: 5_000_000,
      annualRatePercent: 8.5,
      tenureMonths: 240,
      prepaymentImpact: 'reduceTenure',
      prepayments: [
        {
          id: '1',
          label: 'a',
          amount: 100_000,
          schedule: 'every',
          everyMonths: 12,
        },
      ],
    })
    const prin = r.monthly.reduce((s, m) => s + m.principalComponent + m.prepayment, 0)
    expect(Math.abs(prin - r.principal)).toBeLessThanOrEqual(5)
    expect(Math.abs(r.totalPayment - (r.principal + r.totalInterest))).toBeLessThanOrEqual(5)
  })
})

describe('formatMonthsAsYearsMonths', () => {
  it('formats common durations', () => {
    expect(formatMonthsAsYearsMonths(196)).toBe('16 years 4 months')
    expect(formatMonthsAsYearsMonths(12)).toBe('1 year')
    expect(formatMonthsAsYearsMonths(6)).toBe('6 months')
    expect(formatMonthsAsYearsMonths(1)).toBe('1 month')
    expect(formatMonthsAsYearsMonths(24)).toBe('2 years')
  })
})
