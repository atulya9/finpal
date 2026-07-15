import { describe, expect, it } from 'vitest'
import { computeHraExemption } from './compute'
import type { HraInput } from './types'

const base = (over: Partial<HraInput> = {}): HraInput => ({
  basicAnnual: 600_000,
  dearnessAllowanceAnnual: 0,
  commissionAnnual: 0,
  hraReceivedAnnual: 240_000,
  rentPaidAnnual: 300_000,
  cityType: 'metro',
  ...over,
})

describe('computeHraExemption', () => {
  it('returns zero exemption when inputs are empty', () => {
    const r = computeHraExemption(
      base({
        basicAnnual: 0,
        hraReceivedAnnual: 0,
        rentPaidAnnual: 0,
      }),
    )
    expect(r.exemptHra).toBe(0)
    expect(r.taxableHra).toBe(0)
  })

  it('computes classic metro example (least of three legs)', () => {
    // salary 6L, HRA 2.4L, rent 3L, metro
    // actual HRA = 240000
    // rent - 10% salary = 300000 - 60000 = 240000
    // 50% salary = 300000
    // exempt = 240000
    const r = computeHraExemption(base())
    expect(r.salaryForHra).toBe(600_000)
    expect(r.actualHra).toBe(240_000)
    expect(r.rentMinus10PercentSalary).toBe(240_000)
    expect(r.percentOfSalary).toBe(300_000)
    expect(r.exemptHra).toBe(240_000)
    expect(r.taxableHra).toBe(0)
  })

  it('uses 40% of salary for non-metro', () => {
    const r = computeHraExemption(base({ cityType: 'nonMetro' }))
    expect(r.percentOfSalary).toBe(240_000) // 40% of 6L
    expect(r.exemptHra).toBe(240_000)
  })

  it('limits exemption when rent is low', () => {
    // rent 1.2L → rent-10% = 120000 - 60000 = 60000
    const r = computeHraExemption(base({ rentPaidAnnual: 120_000 }))
    expect(r.rentMinus10PercentSalary).toBe(60_000)
    expect(r.exemptHra).toBe(60_000)
    expect(r.taxableHra).toBe(180_000)
    expect(r.limitingFactors).toContain('rentMinus10')
  })

  it('limits exemption when HRA received is lower than other legs', () => {
    const r = computeHraExemption(
      base({
        hraReceivedAnnual: 50_000,
        rentPaidAnnual: 300_000,
      }),
    )
    expect(r.exemptHra).toBe(50_000)
    expect(r.taxableHra).toBe(0)
    expect(r.limitingFactors).toContain('actualHra')
  })

  it('includes DA and commission in salary', () => {
    const r = computeHraExemption(
      base({
        basicAnnual: 500_000,
        dearnessAllowanceAnnual: 50_000,
        commissionAnnual: 50_000,
        hraReceivedAnnual: 400_000,
        rentPaidAnnual: 400_000,
        cityType: 'metro',
      }),
    )
    expect(r.salaryForHra).toBe(600_000)
    expect(r.percentOfSalary).toBe(300_000)
  })

  it('zero rent yields zero exemption', () => {
    const r = computeHraExemption(base({ rentPaidAnnual: 0 }))
    expect(r.exemptHra).toBe(0)
    expect(r.taxableHra).toBe(240_000)
  })

  it('floors rent minus 10% salary at zero', () => {
    // rent 40k, 10% of 6L = 60k → leg 2 = 0
    const r = computeHraExemption(base({ rentPaidAnnual: 40_000 }))
    expect(r.rentMinus10PercentSalary).toBe(0)
    expect(r.exemptHra).toBe(0)
  })
})
