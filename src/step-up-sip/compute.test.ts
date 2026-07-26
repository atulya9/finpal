import { describe, expect, it } from 'vitest'
import { computeStepUpSip } from './compute'

describe('computeStepUpSip', () => {
  it('returns zero growth for empty plan', () => {
    const r = computeStepUpSip({
      monthlySip: 0,
      annualReturnPercent: 12,
      years: 10,
      stepUpPercent: 10,
      initialCorpus: 0,
    })
    expect(r.maturityValue).toBe(0)
    expect(r.totalInvested).toBe(0)
    expect(r.yearly).toHaveLength(0)
  })

  it('grows initial corpus alone with no SIP', () => {
    const r = computeStepUpSip({
      monthlySip: 0,
      annualReturnPercent: 12,
      years: 1,
      stepUpPercent: 0,
      initialCorpus: 100_000,
    })
    // 12 months of monthly compounding at 1%
    const monthly = 0.12 / 12
    let expected = 100_000
    for (let i = 0; i < 12; i++) expected = expected * (1 + monthly)
    expect(r.maturityValue).toBe(Math.round(expected))
    expect(r.totalInvested).toBe(0)
  })

  it('flat SIP invests monthlySip × 12 × years', () => {
    const r = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 0,
      years: 5,
      stepUpPercent: 0,
    })
    expect(r.totalInvested).toBe(10_000 * 12 * 5)
    expect(r.maturityValue).toBe(r.totalInvested)
    expect(r.estimatedGains).toBe(0)
    expect(r.yearly).toHaveLength(5)
    expect(r.yearly[4]!.monthlySip).toBe(10_000)
  })

  it('steps up SIP once per year', () => {
    const r = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 0,
      years: 3,
      stepUpPercent: 10,
    })
    // Year1: 10k, Year2: 11k, Year3: 12.1k per month
    expect(r.yearly[0]!.monthlySip).toBe(10_000)
    expect(r.yearly[1]!.monthlySip).toBe(11_000)
    expect(r.yearly[2]!.monthlySip).toBe(12_100)
    expect(r.finalMonthlySip).toBe(12_100)
    expect(r.totalInvested).toBe(10_000 * 12 + 11_000 * 12 + 12_100 * 12)
    expect(r.maturityValue).toBe(r.totalInvested)
  })

  it('step-up maturity exceeds flat SIP when returns and step-up are positive', () => {
    const stepped = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 12,
      years: 10,
      stepUpPercent: 10,
    })
    const flat = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 12,
      years: 10,
      stepUpPercent: 0,
    })
    expect(stepped.maturityValue).toBeGreaterThan(flat.maturityValue)
    expect(stepped.flatSipMaturityValue).toBe(flat.maturityValue)
    expect(stepped.totalInvested).toBeGreaterThan(flat.totalInvested)
  })

  it('caps years at max', () => {
    const r = computeStepUpSip({
      monthlySip: 1_000,
      annualReturnPercent: 0,
      years: 999,
      stepUpPercent: 0,
    })
    expect(r.years).toBe(50)
    expect(r.yearly).toHaveLength(50)
  })

  it('accepts zero return and zero step-up', () => {
    const r = computeStepUpSip({
      monthlySip: 5_000,
      annualReturnPercent: 0,
      years: 2,
      stepUpPercent: 0,
      inflationPercent: 0,
    })
    expect(r.maturityValue).toBe(5_000 * 12 * 2)
    expect(r.estimatedGains).toBe(0)
    expect(r.maturityValueReal).toBe(r.maturityValue)
  })

  it('deflates maturity for inflation-adjusted (real) value', () => {
    const r = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 0,
      years: 10,
      stepUpPercent: 0,
      inflationPercent: 6,
    })
    const nominal = 10_000 * 12 * 10
    expect(r.maturityValue).toBe(nominal)
    expect(r.maturityValueReal).toBe(Math.round(nominal / Math.pow(1.06, 10)))
    expect(r.maturityValueReal).toBeLessThan(r.maturityValue)
    expect(r.yearly[9]!.corpusReal).toBe(r.maturityValueReal)
  })

  it('computes real gains using deflated contributions (not nominal outlay)', () => {
    const r = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 12,
      years: 15,
      stepUpPercent: 10,
      inflationPercent: 6,
    })
    // Real outlay must be less than nominal sum of SIPs (money paid later is discounted)
    expect(r.totalInvestedReal).toBeLessThan(r.totalInvested)
    expect(r.totalOutlayReal).toBe(r.totalInvestedReal) // no initial corpus
    expect(r.maturityValueReal).toBe(Math.round(r.maturityValue / Math.pow(1.06, 15)))
    // gainsReal = maturityReal − outlayReal (same units)
    expect(r.estimatedGainsReal).toBe(r.maturityValueReal - r.totalOutlayReal)
    // Positive real return (12% vs 6% inflation) over a long SIP should grow real wealth
    expect(r.estimatedGainsReal).toBeGreaterThan(0)
    // Old wrong formula mixed real maturity with nominal invested → large negative
    const wrongGains = r.maturityValueReal - r.totalOutlay
    expect(wrongGains).toBeLessThan(0)
    expect(r.estimatedGainsReal).toBeGreaterThan(wrongGains)
  })

  it('deflates each monthly SIP by months elapsed / 12', () => {
    // 1 year, zero return: maturity = 1.2L nominal
    const r = computeStepUpSip({
      monthlySip: 10_000,
      annualReturnPercent: 0,
      years: 1,
      stepUpPercent: 0,
      inflationPercent: 12,
    })
    let investedReal = 0
    for (let m = 1; m <= 12; m++) {
      investedReal += 10_000 / Math.pow(1.12, m / 12)
    }
    expect(r.totalInvestedReal).toBe(Math.round(investedReal))
    // Zero nominal return → corpus equals nominal invested; real corpus = deflate(1.2L, 1y)
    expect(r.maturityValueReal).toBe(Math.round(120_000 / 1.12))
    expect(r.estimatedGainsReal).toBe(r.maturityValueReal - r.totalOutlayReal)
    // r=0 with inflation: real gains are negative (purchasing-power drag on idle cash)
    // PV(year-end pile) uses full-year deflator; PV(contributions) uses partial-year deflators
    expect(r.estimatedGainsReal).toBeLessThan(0)
  })
})
