import { describe, expect, it } from 'vitest'
import { recommendItr } from './recommend'

describe('recommendItr', () => {
  it('recommends ITR-1 for simple resident salaried profile', () => {
    const r = recommendItr({
      salaryIncome: 1_200_000,
      otherIncome: 20_000,
      residency: 'resident',
      housePropertyCount: 1,
    })
    expect(r.recommended).toBe('ITR-1')
    expect(r.eligibleForms[0]).toBe('ITR-1')
  })

  it('blocks ITR-1 for non-residents → ITR-2', () => {
    const r = recommendItr({
      salaryIncome: 800_000,
      residency: 'nonResident',
    })
    expect(r.recommended).toBe('ITR-2')
    expect(r.disqualifications.some((d) => d.code === 'residency')).toBe(true)
  })

  it('blocks ITR-1 when total income over ₹50 lakh', () => {
    const r = recommendItr({
      salaryIncome: 6_000_000,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-2')
    expect(r.disqualifications.some((d) => d.code === 'total_income_50l')).toBe(true)
  })

  it('recommends ITR-2 for capital gains beyond 112A limit', () => {
    const r = recommendItr({
      salaryIncome: 1_000_000,
      ltcg112A: 200_000,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-2')
  })

  it('recommends ITR-2 for STCG / other capital gains', () => {
    const r = recommendItr({
      salaryIncome: 900_000,
      otherCapitalGains: 50_000,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-2')
  })

  it('allows ITR-1 with LTCG 112A within ₹1.25 lakh', () => {
    const r = recommendItr({
      salaryIncome: 900_000,
      ltcg112A: 100_000,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-1')
  })

  it('recommends ITR-4 for presumptive business within limits', () => {
    const r = recommendItr({
      salaryIncome: 500_000,
      businessIncome: 800_000,
      usesPresumptiveTaxation: true,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-4')
  })

  it('recommends ITR-3 for non-presumptive business', () => {
    const r = recommendItr({
      businessIncome: 1_000_000,
      usesPresumptiveTaxation: false,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-3')
  })

  it('does not recommend ITR-1 when salary is paired with a business loss', () => {
    const r = recommendItr({
      salaryIncome: 1_200_000,
      businessIncome: -100_000,
      usesPresumptiveTaxation: false,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-3')
    expect(r.disqualifications.some((d) => d.code === 'business_income')).toBe(true)
    expect(r.eligibleForms).not.toContain('ITR-1')
  })

  it('recommends ITR-3 for a business loss even if presumptive is ticked', () => {
    // ITR-4 is only for presumptive profits; portal bars ITR-4 when there is a
    // loss / loss to be carried forward under any head.
    const r = recommendItr({
      salaryIncome: 500_000,
      businessIncome: -80_000,
      usesPresumptiveTaxation: true,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-3')
    expect(r.disqualifications.some((d) => d.code === 'business_loss')).toBe(true)
    expect(r.eligibleForms).not.toContain('ITR-4')
    expect(r.eligibleForms).not.toContain('ITR-1')
  })

  it('recommends ITR-3 when director has presumptive income', () => {
    const r = recommendItr({
      businessIncome: 600_000,
      usesPresumptiveTaxation: true,
      isCompanyDirector: true,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-3')
  })

  it('blocks ITR-1 for more than two house properties', () => {
    const r = recommendItr({
      salaryIncome: 700_000,
      housePropertyCount: 3,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-2')
  })

  it('blocks ITR-1 for foreign assets', () => {
    const r = recommendItr({
      salaryIncome: 700_000,
      hasForeignAssetsOrIncome: true,
      residency: 'resident',
    })
    expect(r.recommended).toBe('ITR-2')
  })
})

describe('NR with business income', () => {
  it('recommends ITR-3 for non-resident with non-presumptive business', () => {
    const r = recommendItr({
      salaryIncome: 500_000,
      businessIncome: 800_000,
      usesPresumptiveTaxation: false,
      residency: 'nonResident',
    })
    expect(r.recommended).toBe('ITR-3')
  })
})
