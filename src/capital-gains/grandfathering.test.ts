import { describe, expect, it } from 'vitest'
import {
  getGrandfatheringHint,
  isAcquiredBeforeGrandfatheringCutoff,
  isGrandfatheringEligible,
} from './grandfathering'
import { computeCapitalGains } from './compute'

describe('isAcquiredBeforeGrandfatheringCutoff', () => {
  it('is true only for buys before 1 Feb 2018', () => {
    expect(isAcquiredBeforeGrandfatheringCutoff('2018-01-31')).toBe(true)
    expect(isAcquiredBeforeGrandfatheringCutoff('2018-02-01')).toBe(false)
    expect(isAcquiredBeforeGrandfatheringCutoff('2017-06-15')).toBe(true)
    expect(isAcquiredBeforeGrandfatheringCutoff('')).toBe(false)
    expect(isAcquiredBeforeGrandfatheringCutoff(null)).toBe(false)
  })
})

describe('getGrandfatheringHint', () => {
  it('returns null for non-equity assets', () => {
    expect(
      getGrandfatheringHint({
        assetClass: 'immovableProperty',
        term: 'long',
        buyDate: '2017-01-01',
      }),
    ).toBeNull()
  })

  it('prompts when equity has no buy date', () => {
    const h = getGrandfatheringHint({
      assetClass: 'listedEquityStt',
      term: 'long',
      buyDate: '',
    })
    expect(h?.kind).toBe('add_buy_date')
    expect(h?.message).toMatch(/If you bought before 1 Feb 2018/)
    expect(h?.message).toMatch(/grandfathering cost/)
  })

  it('marks eligible when equity LTCG bought before cutoff', () => {
    const h = getGrandfatheringHint({
      assetClass: 'equityOrientedMf',
      term: 'long',
      buyDate: '2017-03-01',
    })
    expect(h?.kind).toBe('eligible')
    expect(h?.message).toBe('Bought before Feb 2018. Use the grandfathering cost.')
  })

  it('returns null for post-cutoff buys', () => {
    expect(
      getGrandfatheringHint({
        assetClass: 'listedEquityStt',
        term: 'long',
        buyDate: '2019-01-01',
      }),
    ).toBeNull()
  })

  it('returns null for short-term even with pre-cutoff buy', () => {
    expect(
      getGrandfatheringHint({
        assetClass: 'listedEquityStt',
        term: 'short',
        buyDate: '2017-01-01',
      }),
    ).toBeNull()
  })
})

describe('isGrandfatheringEligible + compute', () => {
  it('flags eligible lines on compute result', () => {
    const r = computeCapitalGains({
      lines: [
        {
          id: '1',
          label: 'INFY',
          assetClass: 'listedEquityStt',
          term: 'long',
          termMode: 'dates',
          buyDate: '2016-06-01',
          sellDate: '2026-06-01',
          saleValue: 500_000,
          costOfAcquisition: 200_000,
          transferExpenses: 0,
        },
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(
      isGrandfatheringEligible({
        assetClass: 'listedEquityStt',
        term: 'long',
        buyDate: '2016-06-01',
      }),
    ).toBe(true)
    expect(r.lines[0].grandfatheringEligible).toBe(true)
    expect(r.notes.some((n) => n.includes('grandfathering-eligible'))).toBe(true)
  })

  it('does not flag post-cutoff equity', () => {
    const r = computeCapitalGains({
      lines: [
        {
          id: '1',
          label: '',
          assetClass: 'listedEquityStt',
          term: 'long',
          buyDate: '2020-01-01',
          sellDate: '2026-01-01',
          termMode: 'dates',
          saleValue: 200_000,
          costOfAcquisition: 100_000,
          transferExpenses: 0,
        },
      ],
      otherEquityLtcgThisYear: 0,
    })
    expect(r.lines[0].grandfatheringEligible).toBeFalsy()
  })
})
