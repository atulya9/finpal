import { describe, expect, it } from 'vitest'
import { getItrAscertainability, needsItrDetailQuestions } from './ascertainable'

describe('getItrAscertainability', () => {
  it('is ascertainable for non-residents', () => {
    const r = getItrAscertainability({
      residency: 'nonResident',
      salaryIncome: 1_000_000,
    })
    expect(r.ascertainable).toBe(true)
    expect(r.formWhenAscertainable).toBe('ITR-2')
    expect(needsItrDetailQuestions({ residency: 'nonResident' })).toBe(false)
  })

  it('is ascertainable for RNOR', () => {
    const r = getItrAscertainability({ residency: 'rnor', salaryIncome: 800_000 })
    expect(r.ascertainable).toBe(true)
  })

  it('is ascertainable when basic income exceeds ₹50 lakh', () => {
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
    expect(
      needsItrDetailQuestions({
        residency: 'resident',
        salaryIncome: 1_500_000,
        otherIncome: 50_000,
      }),
    ).toBe(true)
  })
})
