import { describe, expect, it } from 'vitest'
import {
  computeCapitalGains,
  EQUITY_LTCG_EXEMPTION,
  isLongTermByDates,
  resolveHoldingTerm,
  suggestedTerm,
} from './compute'
import type { CapitalGainLine } from './types'

const line = (over: Partial<CapitalGainLine> & Pick<CapitalGainLine, 'id'>): CapitalGainLine => ({
  id: over.id,
  label: over.label ?? '',
  assetClass: over.assetClass ?? 'listedEquityStt',
  term: over.term ?? 'long',
  saleValue: over.saleValue ?? 0,
  costOfAcquisition: over.costOfAcquisition ?? 0,
  transferExpenses: over.transferExpenses ?? 0,
  termMode: over.termMode,
  buyDate: over.buyDate,
  sellDate: over.sellDate,
})

describe('computeCapitalGains', () => {
  it('returns zero tax for empty lines', () => {
    const r = computeCapitalGains({ lines: [], otherEquityLtcgThisYear: 0 })
    expect(r.totalTax).toBe(0)
    expect(r.equityLtcgTaxable).toBe(0)
  })

  it('applies 112A exemption on equity LTCG', () => {
    // Gain 2.25L → taxable 1L × 12.5% = 12,500 + 4% cess
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          term: 'long',
          assetClass: 'listedEquityStt',
          saleValue: 500_000,
          costOfAcquisition: 275_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.equityLtcg).toBe(225_000)
    expect(r.equityLtcgTaxable).toBe(100_000)
    expect(r.taxEquityLtcg).toBe(12_500)
    expect(r.cess).toBe(500)
    expect(r.totalTax).toBe(13_000)
  })

  it('taxes equity STCG at 20% with cess', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          term: 'short',
          assetClass: 'listedEquityStt',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.equityStcg).toBe(100_000)
    expect(r.taxEquityStcg).toBe(20_000)
    expect(r.cess).toBe(800)
    expect(r.totalTax).toBe(20_800)
  })

  it('shares 112A exemption with other equity LTCG this year', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          term: 'long',
          assetClass: 'listedEquityStt',
          saleValue: 200_000,
          costOfAcquisition: 100_000, // gain 1L
        }),
      ],
      otherEquityLtcgThisYear: 100_000, // pool 2L → taxable 75k
    })
    expect(r.equityLtcgExemptionUsed).toBe(EQUITY_LTCG_EXEMPTION)
    expect(r.equityLtcgTaxable).toBe(75_000)
    expect(r.taxEquityLtcg).toBe(9_375)
  })

  it('uses other-asset rates without 112A exemption', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          assetClass: 'other',
          term: 'long',
          saleValue: 300_000,
          costOfAcquisition: 100_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.otherLtcg).toBe(200_000)
    expect(r.taxOtherLtcg).toBe(25_000) // 12.5% of full 2L
  })

  it('excludes losses from taxable pools', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          term: 'long',
          saleValue: 50_000,
          costOfAcquisition: 100_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.lines[0].netGain).toBe(-50_000)
    expect(r.equityLtcg).toBe(0)
    expect(r.totalTax).toBe(0)
  })

  it('deducts transfer expenses from gain', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          term: 'short',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
          transferExpenses: 10_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.equityStcg).toBe(90_000)
  })
})

describe('suggestedTerm', () => {
  it('uses 12 months for listed equity', () => {
    expect(suggestedTerm('listedEquityStt', 11)).toBe('short')
    expect(suggestedTerm('listedEquityStt', 12)).toBe('long')
  })
  it('uses 24 months for other assets', () => {
    expect(suggestedTerm('other', 23)).toBe('short')
    expect(suggestedTerm('other', 24)).toBe('long')
  })
})

describe('resolveHoldingTerm / dates', () => {
  it('marks equity as long when held ≥ 12 months by calendar', () => {
    expect(isLongTermByDates('listedEquityStt', '2024-01-15', '2025-01-15')).toBe(true)
    expect(isLongTermByDates('listedEquityStt', '2024-01-15', '2025-01-14')).toBe(false)
  })

  it('uses dates over manual when termMode is dates', () => {
    const r = resolveHoldingTerm({
      assetClass: 'listedEquityStt',
      termMode: 'dates',
      manualTerm: 'short',
      buyDate: '2023-01-01',
      sellDate: '2025-06-01',
    })
    expect(r.term).toBe('long')
    expect(r.fromDates).toBe(true)
  })

  it('taxes equity as STCG when dates imply short hold', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          assetClass: 'listedEquityStt',
          term: 'long', // manual would be LT but dates win
          termMode: 'dates',
          buyDate: '2025-01-01',
          sellDate: '2025-06-01',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.lines[0].term).toBe('short')
    expect(r.equityStcg).toBe(100_000)
    expect(r.equityLtcg).toBe(0)
  })
})
