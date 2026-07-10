import { describe, expect, it } from 'vitest'
import {
  defaultCalculatorValues,
  hasAdvancedItrAnswers,
  toTaxEngineInput,
} from './schema'

describe('toTaxEngineInput', () => {
  it('maps RNOR through as rnor (not nonResident)', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      residentialStatus: 'rnor',
      salaryIncome: 1_000_000,
    })
    expect(input.residentialStatus).toBe('rnor')
  })

  it('keeps capital gains separate from otherIncome', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      otherIncome: 50_000,
      ltcg112A: 200_000,
      otherCapitalGains: 10_000,
      businessIncome: 30_000,
      housePropertyIncome: 20_000,
    })
    expect(input.otherIncome).toBe(50_000)
    expect(input.ltcg112A).toBe(200_000)
    expect(input.otherCapitalGains).toBe(10_000)
    expect(input.businessIncome).toBe(30_000)
    expect(input.housePropertyIncome).toBe(20_000)
  })

  it('passes section80Ccd2', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      section80Ccd2: 80_000,
    })
    expect(input.section80Ccd2).toBe(80_000)
  })
})

describe('hasAdvancedItrAnswers', () => {
  it('is false for defaults', () => {
    expect(hasAdvancedItrAnswers(defaultCalculatorValues)).toBe(false)
  })

  it('detects business or CG', () => {
    expect(
      hasAdvancedItrAnswers({ ...defaultCalculatorValues, businessIncome: 1 }),
    ).toBe(true)
    expect(hasAdvancedItrAnswers({ ...defaultCalculatorValues, ltcg112A: 1 })).toBe(true)
  })
})
