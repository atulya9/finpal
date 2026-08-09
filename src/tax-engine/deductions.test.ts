import { describe, expect, it } from 'vitest'
import {
  computeChapterVia,
  computeHraExemption,
  computeSection80Ccd2,
  computeTax,
  section80Ccd2CapRate,
} from './index'

describe('computeHraExemption', () => {
  it('takes the least of three amounts (metro)', () => {
    // basic 50k/mo = 6L, HRA 2L, rent 3L, metro 50% of basic = 3L, rent-10% = 3L-0.6L = 2.4L
    const r = computeHraExemption({
      hraReceived: 200_000,
      rentPaid: 300_000,
      basicAndDa: 600_000,
      isMetro: true,
    })
    expect(r.exemption).toBe(200_000)
  })

  it('uses 40% for non-metro', () => {
    const r = computeHraExemption({
      hraReceived: 300_000,
      rentPaid: 400_000,
      basicAndDa: 500_000,
      isMetro: false,
    })
    // 40% of 5L = 2L; rent-10% = 4L-0.5L = 3.5L; HRA 3L → min = 2L
    expect(r.exemption).toBe(200_000)
  })

  it('returns 0 when rent is low', () => {
    const r = computeHraExemption({
      hraReceived: 100_000,
      rentPaid: 40_000,
      basicAndDa: 500_000,
      isMetro: true,
    })
    // rent - 10% basic = 40k - 50k < 0 → 0
    expect(r.exemption).toBe(0)
  })
})

describe('computeSection80Ccd2', () => {
  it('uses 10% old private and 14% new / government', () => {
    expect(section80Ccd2CapRate('old', 'private')).toBe(0.1)
    expect(section80Ccd2CapRate('new', 'private')).toBe(0.14)
    expect(section80Ccd2CapRate('old', 'government')).toBe(0.14)
    expect(section80Ccd2CapRate('new', 'government')).toBe(0.14)
  })

  it('caps at 14% of basic+DA under the new regime', () => {
    const r = computeSection80Ccd2(200_000, 600_000, { regime: 'new' })
    expect(r.amount).toBe(84_000)
    expect(r.cap).toBe(84_000)
    expect(r.rate).toBe(0.14)
    expect(r.notes[0]).toMatch(/14% of basic \+ DA/)
  })

  it('caps at 10% of basic+DA under the old regime (private)', () => {
    const r = computeSection80Ccd2(200_000, 600_000, { regime: 'old' })
    expect(r.amount).toBe(60_000)
    expect(r.notes[0]).toMatch(/10% of basic \+ DA/)
  })

  it('does not apply when basic+DA is missing', () => {
    const r = computeSection80Ccd2(80_000, 0, { regime: 'new' })
    expect(r.amount).toBe(0)
    expect(r.cap).toBe(0)
    expect(r.notes[0]).toMatch(/basic \+ DA/)
  })
})

describe('computeChapterVia', () => {
  it('caps 80C at 1.5L', () => {
    const r = computeChapterVia({ section80C: 200_000 })
    expect(r.section80C).toBe(150_000)
    expect(r.total).toBe(150_000)
  })

  it('caps 80CCD(1B) at 50k', () => {
    const r = computeChapterVia({ section80Ccd1b: 80_000 })
    expect(r.section80Ccd1b).toBe(50_000)
  })

  it('applies 80TTB for seniors and ignores 80TTA', () => {
    const r = computeChapterVia({
      ageCategory: 'senior',
      section80Ttb: 60_000,
      section80Tta: 10_000,
    })
    expect(r.section80Ttb).toBe(50_000)
    expect(r.section80Tta).toBe(0)
  })
})

describe('old vs new regime deductions', () => {
  it('applies HRA and 80C only under old regime', () => {
    const base = {
      salaryIncome: 1_500_000,
      hra: {
        hraReceived: 200_000,
        rentPaid: 300_000,
        basicAndDa: 600_000,
        isMetro: true,
      },
      section80C: 150_000,
      applyStandardDeduction: true,
    }
    const old = computeTax({ ...base, regime: 'old' })
    const neu = computeTax({ ...base, regime: 'new' })
    expect(old.hraExemption).toBe(200_000)
    expect(old.chapterViaApplied).toBe(150_000)
    expect(neu.hraExemption).toBe(0)
    expect(neu.chapterViaApplied).toBe(0)
    expect(old.taxableIncome).toBeLessThan(neu.taxableIncome)
  })
})
