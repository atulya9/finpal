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
  debtMfAcquiredOnOrAfterApr2023: over.debtMfAcquiredOnOrAfterApr2023,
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

  it('treats equity-oriented MF like listed equity for 112A', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          term: 'long',
          assetClass: 'equityOrientedMf',
          saleValue: 500_000,
          costOfAcquisition: 275_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.equityLtcg).toBe(225_000)
    expect(r.taxEquityLtcg).toBe(12_500)
    expect(r.lines[0].bucket).toBe('equityLtcg')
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

  it('uses non-equity rates without 112A exemption for property', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          assetClass: 'immovableProperty',
          term: 'long',
          saleValue: 300_000,
          costOfAcquisition: 100_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.otherLtcg).toBe(200_000)
    expect(r.taxOtherLtcg).toBe(25_000) // 12.5% of full 2L
    expect(r.lines[0].bucket).toBe('otherLtcg')
  })

  it('routes unlisted shares and gold to non-equity buckets', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: 'u',
          assetClass: 'unlistedShares',
          term: 'long',
          saleValue: 150_000,
          costOfAcquisition: 50_000,
        }),
        line({
          id: 'g',
          assetClass: 'goldBondsOther',
          term: 'short',
          saleValue: 120_000,
          costOfAcquisition: 100_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.otherLtcg).toBe(100_000)
    expect(r.otherStcg).toBe(20_000)
    expect(r.equityLtcg).toBe(0)
  })

  it('forces debt MF post-Apr 2023 as always short-term', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          assetClass: 'debtMf',
          term: 'long',
          termMode: 'dates',
          buyDate: '2023-06-01',
          sellDate: '2026-06-01',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
          debtMfAcquiredOnOrAfterApr2023: true,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.lines[0].term).toBe('short')
    expect(r.lines[0].forcedShortTerm).toBe(true)
    expect(r.otherStcg).toBe(100_000)
    expect(r.otherLtcg).toBe(0)
  })

  it('allows debt MF legacy units to become LTCG after 24 months', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          assetClass: 'debtMf',
          term: 'short',
          termMode: 'dates',
          buyDate: '2022-01-01',
          sellDate: '2025-01-01',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
          debtMfAcquiredOnOrAfterApr2023: false,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.lines[0].term).toBe('long')
    expect(r.lines[0].forcedShortTerm).toBeFalsy()
    expect(r.otherLtcg).toBe(100_000)
  })

  it('records losses for set-off without creating taxable gains alone', () => {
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
    expect(r.setOff.currentYearLtcl).toBe(50_000)
    expect(r.setOff.ltclUnabsorbed).toBe(50_000)
    expect(r.totalTax).toBe(0)
  })

  it('sets off STCL against STCG then remaining against LTCG', () => {
    // STCG equity 80k, LTCG equity 200k, STCL 100k → STCG 0, LTCG 180k
    const r = computeCapitalGains({
      lines: [
        line({
          id: 'g1',
          term: 'short',
          assetClass: 'listedEquityStt',
          saleValue: 180_000,
          costOfAcquisition: 100_000,
        }),
        line({
          id: 'g2',
          term: 'long',
          assetClass: 'listedEquityStt',
          saleValue: 400_000,
          costOfAcquisition: 200_000,
        }),
        line({
          id: 'l1',
          term: 'short',
          assetClass: 'listedEquityStt',
          saleValue: 50_000,
          costOfAcquisition: 150_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.setOff.currentYearStcl).toBe(100_000)
    expect(r.setOff.stclUsedAgainstStcg).toBe(80_000)
    expect(r.setOff.stclUsedAgainstLtcg).toBe(20_000)
    expect(r.equityStcg).toBe(0)
    expect(r.grossEquityStcg).toBe(80_000)
    expect(r.equityLtcg).toBe(180_000)
    // 180k − 125k exemption = 55k × 12.5% = 6,875 + cess
    expect(r.equityLtcgTaxable).toBe(55_000)
    expect(r.taxEquityStcg).toBe(0)
    expect(r.taxEquityLtcg).toBe(6_875)
  })

  it('does not set off LTCL against STCG', () => {
    // STCG 100k + LTCL 100k → STCG remains taxable; LTCL unabsorbed
    const r = computeCapitalGains({
      lines: [
        line({
          id: 'g',
          term: 'short',
          assetClass: 'listedEquityStt',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
        }),
        line({
          id: 'l',
          term: 'long',
          assetClass: 'listedEquityStt',
          saleValue: 50_000,
          costOfAcquisition: 150_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.setOff.currentYearLtcl).toBe(100_000)
    expect(r.setOff.ltclUsedAgainstLtcg).toBe(0)
    expect(r.setOff.ltclUnabsorbed).toBe(100_000)
    expect(r.equityStcg).toBe(100_000)
    expect(r.taxEquityStcg).toBe(20_000)
  })

  it('sets off LTCL against non-equity LTCG before 112A equity LTCG', () => {
    // other LTCG 100k + equity LTCG 200k + LTCL 100k → other 0, equity 200k
    const r = computeCapitalGains({
      lines: [
        line({
          id: 'o',
          term: 'long',
          assetClass: 'immovableProperty',
          saleValue: 300_000,
          costOfAcquisition: 200_000,
        }),
        line({
          id: 'e',
          term: 'long',
          assetClass: 'listedEquityStt',
          saleValue: 400_000,
          costOfAcquisition: 200_000,
        }),
        line({
          id: 'l',
          term: 'long',
          assetClass: 'goldBondsOther',
          saleValue: 50_000,
          costOfAcquisition: 150_000,
        }),
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.setOff.ltclUsedAgainstLtcg).toBe(100_000)
    expect(r.otherLtcg).toBe(0)
    expect(r.equityLtcg).toBe(200_000)
    expect(r.taxOtherLtcg).toBe(0)
    // 200k − 125k = 75k × 12.5% = 9,375
    expect(r.taxEquityLtcg).toBe(9_375)
  })

  it('applies brought-forward STCL against gains', () => {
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
      broughtForwardStcl: 40_000,
    })
    expect(r.setOff.broughtForwardStcl).toBe(40_000)
    expect(r.setOff.stclUsedAgainstStcg).toBe(40_000)
    expect(r.equityStcg).toBe(60_000)
    expect(r.taxEquityStcg).toBe(12_000)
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
  it('uses more than 12 months for listed equity and equity MF', () => {
    expect(suggestedTerm('listedEquityStt', 11)).toBe('short')
    expect(suggestedTerm('listedEquityStt', 12)).toBe('short')
    expect(suggestedTerm('listedEquityStt', 13)).toBe('long')
    expect(suggestedTerm('equityOrientedMf', 12)).toBe('short')
    expect(suggestedTerm('equityOrientedMf', 13)).toBe('long')
  })
  it('uses more than 24 months for unlisted, property, gold, and legacy debt MF', () => {
    expect(suggestedTerm('unlistedShares', 23)).toBe('short')
    expect(suggestedTerm('unlistedShares', 24)).toBe('short')
    expect(suggestedTerm('unlistedShares', 25)).toBe('long')
    expect(suggestedTerm('immovableProperty', 24)).toBe('short')
    expect(suggestedTerm('immovableProperty', 25)).toBe('long')
    expect(suggestedTerm('goldBondsOther', 24)).toBe('short')
    expect(suggestedTerm('goldBondsOther', 25)).toBe('long')
    expect(suggestedTerm('debtMf', 24)).toBe('short')
    expect(suggestedTerm('debtMf', 25)).toBe('long')
  })
})

describe('resolveHoldingTerm / dates', () => {
  it('marks equity as short on the 12-month anniversary and long the day after', () => {
    expect(isLongTermByDates('listedEquityStt', '2024-01-15', '2025-01-15')).toBe(false)
    expect(isLongTermByDates('listedEquityStt', '2024-01-15', '2025-01-16')).toBe(true)
    expect(isLongTermByDates('listedEquityStt', '2024-01-15', '2025-01-14')).toBe(false)
  })

  it('marks property as short on the 24-month anniversary and long the day after', () => {
    expect(isLongTermByDates('immovableProperty', '2023-01-15', '2024-01-15')).toBe(false)
    expect(isLongTermByDates('immovableProperty', '2023-01-15', '2025-01-15')).toBe(false)
    expect(isLongTermByDates('immovableProperty', '2023-01-15', '2025-01-16')).toBe(true)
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

  it('forces short for debt MF acquired on/after 1 Apr 2023 even with long dates', () => {
    const r = resolveHoldingTerm({
      assetClass: 'debtMf',
      termMode: 'dates',
      manualTerm: 'long',
      buyDate: '2023-05-01',
      sellDate: '2026-05-01',
      debtMfAcquiredOnOrAfterApr2023: true,
    })
    expect(r.term).toBe('short')
    expect(r.forcedShort).toBe(true)
    expect(r.fromDates).toBe(false)
  })

  it('taxes equity as STCG on the exact 12-month anniversary', () => {
    const r = computeCapitalGains({
      lines: [
        line({
          id: '1',
          assetClass: 'listedEquityStt',
          term: 'long',
          termMode: 'dates',
          buyDate: '2024-01-15',
          sellDate: '2025-01-15',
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
