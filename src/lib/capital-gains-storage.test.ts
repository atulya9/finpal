import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultCapitalGainsValues } from '@/components/capital-gains/schema'
import {
  CAPITAL_GAINS_STORAGE_KEY,
  clearCapitalGainsValues,
  hasSavedCapitalGainsValues,
  loadCapitalGainsValues,
  saveCapitalGainsValues,
} from '@/lib/capital-gains-storage'
import { installMemoryLocalStorage } from '@/lib/test-local-storage'

describe('capital-gains-storage', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    clearCapitalGainsValues()
  })

  it('returns defaults when empty', () => {
    expect(loadCapitalGainsValues().lines.length).toBe(
      defaultCapitalGainsValues.lines.length,
    )
    expect(hasSavedCapitalGainsValues()).toBe(false)
  })

  it('round-trips lines', () => {
    const base = loadCapitalGainsValues()
    const values = {
      ...base,
      otherEquityLtcgThisYear: 50_000,
      lines: base.lines.map((line, i) =>
        i === 0 ? { ...line, saleValue: 900_000, costOfAcquisition: 400_000 } : line,
      ),
    }
    saveCapitalGainsValues(values)
    const loaded = loadCapitalGainsValues()
    expect(loaded.otherEquityLtcgThisYear).toBe(50_000)
    expect(loaded.lines[0]?.saleValue).toBe(900_000)
  })

  it('migrates legacy assetClass "other" to goldBondsOther', () => {
    localStorage.setItem(
      CAPITAL_GAINS_STORAGE_KEY,
      JSON.stringify({
        otherEquityLtcgThisYear: 0,
        broughtForwardStcl: 0,
        broughtForwardLtcl: 0,
        lines: [
          {
            id: 'legacy',
            label: 'Gold',
            assetClass: 'other',
            term: 'long',
            buyDate: '2020-01-01',
            sellDate: '2025-06-01',
            saleValue: 100_000,
            costOfAcquisition: 80_000,
            transferExpenses: 0,
          },
        ],
      }),
    )
    const loaded = loadCapitalGainsValues()
    expect(loaded.lines).toHaveLength(1)
    expect(loaded.lines[0]?.assetClass).toBe('goldBondsOther')
    expect(loaded.lines[0]?.debtMfAcquiredOnOrAfterApr2023).toBe(true)
  })

  it('falls back to defaults on corrupt JSON', () => {
    localStorage.setItem(CAPITAL_GAINS_STORAGE_KEY, 'not-json')
    expect(loadCapitalGainsValues()).toEqual(defaultCapitalGainsValues)
  })
})
