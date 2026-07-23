import { describe, expect, it } from 'vitest'
import {
  annualizeRecurringExpenses,
  computeFire,
  expenseCostReal,
  fireNumberForRate,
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
    frequency: 'once' | 'monthly' | 'annual'
    returnPercent: number
    stepUpPercent: number
  }>,
) => ({
  id: over.id ?? '1',
  label: over.label ?? '',
  amount: over.amount ?? 0,
  frequency: over.frequency ?? 'once',
  returnPercent: over.returnPercent ?? 12,
  stepUpPercent: over.stepUpPercent ?? 0,
})

const exp = (
  over: Partial<{
    id: string
    label: string
    amount: number
    frequency: 'once' | 'monthly' | 'annual'
    inflationPercent: number
    yearsFromNow: number
  }>,
) => ({
  id: over.id ?? 'e1',
  label: over.label ?? '',
  amount: over.amount ?? 0,
  frequency: over.frequency ?? 'annual',
  inflationPercent: over.inflationPercent ?? 6,
  yearsFromNow: over.yearsFromNow ?? 0,
})

describe('helpers', () => {
  it('computes FIRE corpus from spend and SWR', () => {
    expect(fireNumberForRate(1_200_000, 0.04)).toBe(30_000_000)
  })

  it('annualizes recurring expenses only', () => {
    expect(
      annualizeRecurringExpenses([
        { amount: 100_000, frequency: 'monthly' },
        { amount: 200_000, frequency: 'annual' },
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
      exp({ amount: 100_000, frequency: 'monthly', inflationPercent: 10 }),
    ]
    const y0 = recurringSpendRealAtYear(expenses, 0)
    const y10 = recurringSpendRealAtYear(expenses, 10)
    expect(y0).toBe(1_200_000)
    expect(y10).toBeCloseTo(1_200_000 * Math.pow(1.1, 10), 0)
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

  it('sizes FIRE from monthly + annual expenses', () => {
    const r = computeFire({
      currentAge: 30,
      fireAge: 50,
      expectedLife: null,
      investments: [
        inv({ id: 'l', amount: 5_000_000, frequency: 'once', returnPercent: 12 }),
        inv({
          id: 's',
          amount: 50_000,
          frequency: 'monthly',
          returnPercent: 12,
          stepUpPercent: 5,
        }),
      ],
      expenses: [
        exp({ amount: 80_000, frequency: 'monthly', inflationPercent: 0 }),
        exp({ amount: 240_000, frequency: 'annual', inflationPercent: 0 }),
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
      expenses: [exp({ amount: 600_000, frequency: 'annual', inflationPercent: 0 })],
    })
    const withOnce = computeFire({
      ...base,
      expenses: [
        exp({ amount: 600_000, frequency: 'annual', inflationPercent: 0 }),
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
})
