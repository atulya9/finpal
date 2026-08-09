import { describe, expect, it } from 'vitest'
import { getItrAscertainability, needsItrDetailQuestions } from './ascertainable'

describe('getItrAscertainability', () => {
  it('is ascertainable for non-residents without business', () => {
    const r = getItrAscertainability({
      residency: 'nonResident',
      salaryIncome: 1_000_000,
    })
    expect(r.ascertainable).toBe(true)
    expect(r.formWhenAscertainable).toBe('ITR-2')
  })

  it('is not ascertainable when non-resident has business', () => {
    const r = getItrAscertainability({
      residency: 'nonResident',
      businessIncome: 500_000,
    })
    expect(r.ascertainable).toBe(false)
  })

  it('is not ascertainable when there is a business loss', () => {
    const r = getItrAscertainability({
      residency: 'resident',
      salaryIncome: 1_200_000,
      businessIncome: -100_000,
    })
    expect(r.ascertainable).toBe(false)
  })

  it('is ascertainable for RNOR without business', () => {
    const r = getItrAscertainability({ residency: 'rnor', salaryIncome: 800_000 })
    expect(r.ascertainable).toBe(true)
  })

  it('is ascertainable when basic income exceeds ₹50 lakh without business', () => {
    const r = getItrAscertainability({
      residency: 'resident',
      salaryIncome: 6_000_000,
    })
    expect(r.ascertainable).toBe(true)
    expect(r.formWhenAscertainable).toBe('ITR-2')
  })

  it('is not ascertainable for typical resident under ₹50 lakh', () => {
    const r = getItrAscertainability({
      residency: 'resident',
      salaryIncome: 1_500_000,
      otherIncome: 50_000,
    })
    expect(r.ascertainable).toBe(false)
  })

  it('always offers additional detail questions', () => {
    expect(needsItrDetailQuestions({ residency: 'nonResident' })).toBe(true)
    expect(needsItrDetailQuestions({ residency: 'resident', salaryIncome: 1_500_000 })).toBe(true)
  })
})
