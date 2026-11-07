import { describe, expect, it } from 'vitest'
import { defaultHraValues } from '@/components/hra/schema'
import {
  compactToTaxEngineHra,
  hraFormToCompact,
  hraFormToFullEngineInput,
  hraFormToNpsBasicAndDa,
} from '@/components/hra/mapping'
import { computeHraExemption as computeFullHra } from '@/hra'
import { computeHraExemption as computeTaxHra } from '@/tax-engine'

describe('HRA form mapping', () => {
  it('maps full form to full engine input', () => {
    const input = hraFormToFullEngineInput(defaultHraValues)
    expect(input.basicAnnual).toBe(defaultHraValues.basicAnnual)
    expect(input.hraReceivedAnnual).toBe(defaultHraValues.hraReceivedAnnual)
    expect(input.cityType).toBe('metro')
  })

  it('maps full form to compact (handoff) shape', () => {
    const compact = hraFormToCompact(defaultHraValues)
    expect(compact.hraReceived).toBe(defaultHraValues.hraReceivedAnnual)
    expect(compact.rentPaid).toBe(defaultHraValues.rentPaidAnnual)
    expect(compact.basicAndDa).toBe(
      defaultHraValues.basicAnnual +
        defaultHraValues.dearnessAllowanceAnnual +
        defaultHraValues.commissionAnnual,
    )
    expect(compact.isMetro).toBe(true)
  })

  it('compact tax-engine and full engine agree when DA/commission are zero', () => {
    const values = {
      ...defaultHraValues,
      dearnessAllowanceAnnual: 0,
      commissionAnnual: 0,
    }
    const compact = hraFormToCompact(values)
    const full = computeFullHra(hraFormToFullEngineInput(values))
    const tax = computeTaxHra(compactToTaxEngineHra(compact))
    expect(tax.exemption).toBe(full.exemptHra)
  })

  it('compact tax-engine and full engine agree with DA and commission', () => {
    const values = {
      ...defaultHraValues,
      basicAnnual: 500_000,
      dearnessAllowanceAnnual: 50_000,
      commissionAnnual: 25_000,
      hraReceivedAnnual: 200_000,
      rentPaidAnnual: 250_000,
      cityType: 'metro' as const,
    }
    const compact = hraFormToCompact(values)
    expect(compact.basicAndDa).toBe(575_000)
    expect(hraFormToNpsBasicAndDa(values)).toBe(550_000)

    const full = computeFullHra(hraFormToFullEngineInput(values))
    const tax = computeTaxHra(compactToTaxEngineHra(compact))
    expect(tax.exemption).toBe(full.exemptHra)
  })

  it('tax-engine façade matches full engine for the same salary base', () => {
    const compact = {
      hraReceived: 180_000,
      rentPaid: 220_000,
      basicAndDa: 480_000,
      isMetro: true,
    }
    // Same mapping the tax-engine façade applies (basicAndDa → basic, metro → cityType)
    const full = computeFullHra({
      basicAnnual: compact.basicAndDa,
      dearnessAllowanceAnnual: 0,
      commissionAnnual: 0,
      hraReceivedAnnual: compact.hraReceived,
      rentPaidAnnual: compact.rentPaid,
      cityType: 'metro',
    })
    const tax = computeTaxHra(compactToTaxEngineHra(compact))
    expect(tax.exemption).toBe(full.exemptHra)
    expect(tax.actualHra).toBe(full.actualHra)
    expect(tax.rentMinus10Percent).toBe(full.rentMinus10PercentSalary)
    expect(tax.percentOfSalary).toBe(full.percentOfSalary)
  })
})
