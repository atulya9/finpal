import { describe, expect, it } from 'vitest'
import {
  annualizeRecurringExpenses,
  computeFire,
  expenseCostReal,
  fireNumberForRate,
  activeFractionOfYear,
  isRecurringActiveAtMonth,
  paymentCountInYear,
  realContributionInYear,
  recurringSpendRealAtYear,
  resolveChartEndAge,
  FIRE_CHART_BUFFER_YEARS,
} from './compute'

const inv = (
  over: Partial<{
    id: string
    label: string
    amount: number
    frequency: 'once' | 'every'
    everyMonths: number
    returnPercent: number
    stepUpPercent: number
    durationMonths: number | null
  }>,
) => ({
  id: over.id ?? '1',
  label: over.label ?? '',
  amount: over.amount ?? 0,
  frequency: over.frequency ?? 'once',
  everyMonths: over.everyMonths ?? 1,
  returnPercent: over.returnPercent ?? 12,
  stepUpPercent: over.stepUpPercent ?? 0,
  durationMonths: over.durationMonths ?? null,
})

const exp = (
  over: Partial<{
    id: string
    label: string
    amount: number
    frequency: 'once' | 'every'
    everyMonths: number
    inflationPercent: number
    yearsFromNow: number
    durationMonths: number | null
  }>,
) => ({
  id: over.id ?? 'e1',
  label: over.label ?? '',
  amount: over.amount ?? 0,
  frequency: over.frequency ?? 'every',
  everyMonths: over.everyMonths ?? 12,
  inflationPercent: over.inflationPercent ?? 6,
  yearsFromNow: over.yearsFromNow ?? 0,
  durationMonths: over.durationMonths ?? null,
})

describe('helpers', () => {
  it('computes FIRE corpus from spend and SWR', () => {
    expect(fireNumberForRate(1_200_000, 0.04)).toBe(30_000_000)
  })

  it('annualizes recurring expenses only', () => {
    expect(
      annualizeRecurringExpenses([
        { amount: 100_000, frequency: 'every', everyMonths: 1 },
        { amount: 200_000, frequency: 'every', everyMonths: 12 },
        { amount: 5_000_000, frequency: 'once' },
      ]),
    ).toBe(1_400_000)
  })

  it('grows one-time expenses by expense inflation only', () => {
    const cost = expenseCostReal(1_000_000, 10, 0.1)
    expect(cost).toBeCloseTo(1_000_000 * Math.pow(1.1, 10), 0)
  })

  it('steps up contributions without reverse inflation', () => {
    expect(realContributionInYear(10_000, 0.1, 1)).toBeCloseTo(10_000 * 1.1, 5)
  })

  it('escalates recurring spend by expense inflation only', () => {
    const expenses = [
      exp({ amount: 100_000, frequency: 'every', everyMonths: 1, inflationPercent: 10 }),
    ]
    const y0 = recurringSpendRealAtYear(expenses, 0)
    const y10 = recurringSpendRealAtYear(expenses, 10)
    expect(y0).toBe(1_200_000)
    expect(y10).toBeCloseTo(1_200_000 * Math.pow(1.1, 10), 0)
  })

  it('isRecurringActiveAtMonth respects duration months', () => {
    expect(isRecurringActiveAtMonth(0, 0, null)).toBe(true)
    expect(isRecurringActiveAtMonth(4, 11, 5 * 12)).toBe(true) // last month of year 4
    expect(isRecurringActiveAtMonth(5, 0, 5 * 12)).toBe(false)
    expect(isRecurringActiveAtMonth(0, 5, 6)).toBe(true) // months 0..5
    expect(isRecurringActiveAtMonth(0, 6, 6)).toBe(false)
    expect(activeFractionOfYear(0, 6)).toBeCloseTo(0.5, 5)
    expect(activeFractionOfYear(0, 12)).toBe(1)
    expect(activeFractionOfYear(1, 12)).toBe(0)
  })

  it('paymentCountInYear matches active payment months (not pro-rated annual)', () => {
    // Annual (every 12): payment only in month 0 — still full if duration ≥ 1
    expect(paymentCountInYear(0, 12, 6)).toBe(1)
    expect(paymentCountInYear(0, 12, null)).toBe(1)
    // Monthly ending mid-year: 6 of 12
    expect(paymentCountInYear(0, 1, 6)).toBe(6)
    // Every 5 mo, active 6 mo: months 0 and 5
    expect(paymentCountInYear(0, 5, 6)).toBe(2)
    // After duration: none
    expect(paymentCountInYear(1, 12, 12)).toBe(0)
  })

  it('drops recurring spend after durationMonths', () => {
    const expenses = [
      exp({
        amount: 100_000,
        frequency: 'every',
        everyMonths: 12,
        inflationPercent: 0,
        durationMonths: 3 * 12,
      }),
    ]
    expect(recurringSpendRealAtYear(expenses, 0)).toBe(100_000)
    expect(recurringSpendRealAtYear(expenses, 2)).toBe(100_000)
    expect(recurringSpendRealAtYear(expenses, 3)).toBe(0)
  })

  it('counts actual every-N payments when a line ends mid-year', () => {
    // Annual ₹1L ending after 6 months still pays once in year 0 (month 0)
    expect(
      recurringSpendRealAtYear(
        [
          exp({
            amount: 100_000,
            frequency: 'every',
            everyMonths: 12,
            inflationPercent: 0,
            durationMonths: 6,
          }),
        ],
        0,
      ),
    ).toBe(100_000)
    // Monthly ₹10k for 6 months → ₹60k, not half of ₹120k via wrong pro-rate alone
    // (same numeric for monthly, but every-5 differs)
    expect(
      recurringSpendRealAtYear(
        [
          exp({
            amount: 30_000,
            frequency: 'every',
            everyMonths: 5,
            inflationPercent: 0,
            durationMonths: 6,
          }),
        ],
        0,
      ),
    ).toBe(60_000) // months 0 and 5
    expect(
      annualizeRecurringExpenses([
        {
          amount: 30_000,
          frequency: 'every',
          everyMonths: 5,
          durationMonths: 6,
        },
      ]),
    ).toBe(60_000)
  })
})

describe('computeFire', () => {
  it('resolves chart end age: expected life wins, else lowest-rate FI + buffer', () => {
    expect(
      resolveChartEndAge({
        currentAge: 30,
        expectedLife: 90,
        lowestRateFireAge: 50,
        maxYears: 55,
      }),
    ).toBe(90)
    expect(
      resolveChartEndAge({
        currentAge: 30,
        expectedLife: null,
        lowestRateFireAge: 53,
        maxYears: 55,
      }),
    ).toBe(53 + FIRE_CHART_BUFFER_YEARS)
  })

  it('sizes FIRE from monthly + annual (every 1 / every 12) expenses', () => {
    const r = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        inv({ id: 'l', amount: 5_000_000, frequency: 'once', returnPercent: 12 }),
        inv({
          id: 's',
          amount: 50_000,
          frequency: 'every',
          everyMonths: 1,
          returnPercent: 12,
          stepUpPercent: 5,
        }),
      ],
      expenses: [
        exp({ amount: 80_000, frequency: 'every', everyMonths: 1, inflationPercent: 0 }),
        exp({ amount: 240_000, frequency: 'every', everyMonths: 12, inflationPercent: 0 }),
      ],
      withdrawalRates: [{ id: 'w4', label: 'Base', ratePercent: 4 }],
    })
    expect(r.annualExpensesToday).toBe(1_200_000)
    expect(r.targets[0].fireNumber).toBe(30_000_000)
    expect(r.targets[0].reached).toBe(true)
    expect(r.earliestFireAge).toBe(30 + (r.earliestYearsToFire ?? 0))
    expect(r.lowestRateFireAge).toBe(r.earliestFireAge)
    expect(r.chartEndAge).toBe((r.lowestRateFireAge ?? 0) + FIRE_CHART_BUFFER_YEARS)
    const mid = r.projection.find((p) => p.year === 10)
    expect(mid?.fireNeededByTargetId[r.targets[0].id]).toBe(30_000_000)
  })

  it('reduces FIRE need after a temporary expense ends', () => {
    const r = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [inv({ amount: 50_000_000, frequency: 'once', returnPercent: 0 })],
      expenses: [
        exp({
          amount: 1_200_000,
          frequency: 'every',
          everyMonths: 12,
          inflationPercent: 0,
          durationMonths: 5 * 12,
        }),
      ],
      withdrawalRates: [{ id: 'w4', label: 'Base', ratePercent: 4 }],
      maxYears: 20,
    })
    expect(r.annualExpensesToday).toBe(1_200_000)
    expect(r.targets[0]!.fireNumber).toBe(30_000_000)
    const y4 = r.projection.find((p) => p.year === 4)
    const y5 = r.projection.find((p) => p.year === 5)
    expect(y4?.annualSpendReal).toBe(1_200_000)
    expect(y5?.annualSpendReal).toBe(0)
    expect(y5?.fireNeededByTargetId[r.targets[0]!.id]).toBe(0)
  })

  it('stops SIP contributions after durationMonths', () => {
    const open = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        inv({
          amount: 100_000,
          frequency: 'every',
          everyMonths: 12,
          returnPercent: 0,
          stepUpPercent: 0,
        }),
      ],
      expenses: [
        exp({ amount: 10_000, frequency: 'every', everyMonths: 12, inflationPercent: 0 }),
      ],
      withdrawalRates: [{ id: 'w', label: '', ratePercent: 4 }],
      maxYears: 10,
    })
    const limited = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        inv({
          amount: 100_000,
          frequency: 'every',
          everyMonths: 12,
          returnPercent: 0,
          stepUpPercent: 0,
          durationMonths: 3 * 12,
        }),
      ],
      expenses: [
        exp({ amount: 10_000, frequency: 'every', everyMonths: 12, inflationPercent: 0 }),
      ],
      withdrawalRates: [{ id: 'w', label: '', ratePercent: 4 }],
      maxYears: 10,
    })
    const openY10 = open.projection.find((p) => p.year === 10)?.corpusReal ?? 0
    const limY10 = limited.projection.find((p) => p.year === 10)?.corpusReal ?? 0
    // open: 10 years × 100k; limited: 3 years × 100k (approx; expenses also draw)
    expect(limY10).toBeLessThan(openY10)
    expect(limY10).toBeGreaterThan(0)
  })

  it('draws corpus for one-time expenses when due', () => {
    const base = {
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [inv({ amount: 20_000_000, frequency: 'once', returnPercent: 10 })],
      withdrawalRates: [{ id: 'w', label: '', ratePercent: 4 }],
      maxYears: 15,
    }
    const without = computeFire({
      ...base,
      expenses: [
        exp({ amount: 600_000, frequency: 'every', everyMonths: 12, inflationPercent: 0 }),
      ],
    })
    const withOnce = computeFire({
      ...base,
      expenses: [
        exp({ amount: 600_000, frequency: 'every', everyMonths: 12, inflationPercent: 0 }),
        exp({
          id: 'house',
          amount: 5_000_000,
          frequency: 'once',
          yearsFromNow: 5,
          inflationPercent: 8,
        }),
      ],
    })
    const y5Without = without.projection.find((p) => p.year === 5)!
    const y5With = withOnce.projection.find((p) => p.year === 5)!
    expect(y5With.goalsPaidReal).toBeCloseTo(5_000_000 * Math.pow(1.08, 5), 0)
    expect(y5With.corpusReal).toBeLessThan(y5Without.corpusReal)
  })

  it('draws one-time expenses due now (yearsFromNow 0) at year 0', () => {
    const r = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [inv({ amount: 20_000_000, frequency: 'once', returnPercent: 0 })],
      expenses: [
        exp({ amount: 600_000, frequency: 'every', everyMonths: 12, inflationPercent: 0 }),
        exp({
          id: 'now',
          amount: 5_000_000,
          frequency: 'once',
          yearsFromNow: 0,
          inflationPercent: 8,
        }),
      ],
      withdrawalRates: [{ id: 'w', label: '', ratePercent: 4 }],
      maxYears: 5,
    })
    const y0 = r.projection.find((p) => p.year === 0)!
    const y1 = r.projection.find((p) => p.year === 1)!
    expect(y0.goalsPaidReal).toBe(5_000_000)
    expect(y0.corpusReal).toBe(15_000_000)
    expect(y1.goalsPaidReal).toBe(0)
    expect(y1.corpusReal).toBe(15_000_000)
  })

  it('treats yearsFromNow in [0, 1) as due at t=0', () => {
    const r = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [inv({ amount: 10_000_000, frequency: 'once', returnPercent: 0 })],
      expenses: [
        exp({
          id: 'soon',
          amount: 2_000_000,
          frequency: 'once',
          yearsFromNow: 0.4,
          inflationPercent: 0,
        }),
      ],
      withdrawalRates: [{ id: 'w', label: '', ratePercent: 4 }],
      maxYears: 3,
    })
    const y0 = r.projection.find((p) => p.year === 0)!
    expect(y0.goalsPaidReal).toBe(2_000_000)
    expect(y0.corpusReal).toBe(8_000_000)
  })
})
