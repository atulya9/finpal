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

  it('passes negative house-property and business nets through', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      housePropertyIncome: -200_000,
      businessIncome: -50_000,
    })
    expect(input.housePropertyIncome).toBe(-200_000)
    expect(input.businessIncome).toBe(-50_000)
  })

  it('keeps capital gains separate from otherIncome', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      otherIncome: 50_000,
      ltcg112A: 200_000,
      otherCapitalGains: 10_000,
      slabCapitalGains: 30_000,
      businessIncome: 30_000,
      housePropertyIncome: 20_000,
    })
    expect(input.otherIncome).toBe(50_000)
    expect(input.ltcg112A).toBe(200_000)
    expect(input.otherCapitalGains).toBe(10_000)
    expect(input.slabCapitalGains).toBe(30_000)
    expect(input.businessIncome).toBe(30_000)
    expect(input.housePropertyIncome).toBe(20_000)
  })

  it('passes section80Ccd2 with NPS basic+DA, not HRA salary', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      section80Ccd2: 80_000,
      basicAndDa: 700_000,
      npsBasicAndDa: 500_000,
    })
    expect(input.section80Ccd2).toBe(80_000)
    expect(input.salaryFor80Ccd2).toBe(500_000)
    expect(input.hra?.basicAndDa).toBe(700_000)
    expect(input.employerKind).toBe('private')
  })

  it('maps government employee checkbox to employerKind', () => {
    const input = toTaxEngineInput({
      ...defaultCalculatorValues,
      isGovernmentEmployer: true,
    })
    expect(input.employerKind).toBe('government')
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

  it('detects a house-property loss', () => {
    expect(
      hasAdvancedItrAnswers({ ...defaultCalculatorValues, housePropertyIncome: -200_000 }),
    ).toBe(true)
  })
})
