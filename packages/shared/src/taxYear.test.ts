import { describe, expect, it } from 'vitest'
import {
  compareTaxYears,
  isInTaxYear,
  isTaxYear,
  shiftTaxYear,
  taxYearDays,
  taxYearFromStartYear,
  taxYearOfDate,
  taxYearOfLocalDay,
  taxYearRange,
  taxYearStartYear,
  type TaxYear,
} from './taxYear'

describe('taxYearFromStartYear / taxYearStartYear', () => {
  it('formats and parses labels', () => {
    expect(taxYearFromStartYear(2026)).toBe('2026-27')
    expect(taxYearFromStartYear(2009)).toBe('2009-10')
    expect(taxYearStartYear('2026-27')).toBe(2026)
  })

  it('wraps the century in the short end year', () => {
    expect(taxYearFromStartYear(2099)).toBe('2099-00')
    expect(taxYearStartYear('2099-00')).toBe(2099)
    expect(taxYearFromStartYear(1999)).toBe('1999-00')
  })

  it('rejects labels whose years do not follow on', () => {
    for (const bad of ['2026-28', '2026-26', '2026-2027', '26-27', '2026/27', ' 2026-27', '']) {
      expect(taxYearStartYear(bad)).toBeNull()
      expect(isTaxYear(bad)).toBe(false)
    }
  })

  it('rejects non-strings and years outside four digits', () => {
    expect(isTaxYear(2026)).toBe(false)
    expect(isTaxYear(null)).toBe(false)
    expect(isTaxYear({})).toBe(false)
    expect(isTaxYear('0999-00')).toBe(false)
    expect(() => taxYearFromStartYear(999)).toThrow(RangeError)
    expect(() => taxYearFromStartYear(9999)).toThrow(RangeError)
    expect(() => taxYearFromStartYear(2026.5)).toThrow(RangeError)
  })
})

describe('taxYearOfDate', () => {
  it('starts on 1 April at local midnight', () => {
    expect(taxYearOfDate(new Date(2026, 2, 31, 23, 59, 59, 999))).toBe('2025-26')
    expect(taxYearOfDate(new Date(2026, 3, 1, 0, 0))).toBe('2026-27')
  })

  it('covers January to March of the following calendar year', () => {
    expect(taxYearOfDate(new Date(2027, 0, 1))).toBe('2026-27')
    expect(taxYearOfDate(new Date(2027, 2, 31, 12))).toBe('2026-27')
    expect(taxYearOfDate(new Date(2027, 3, 1))).toBe('2027-28')
  })

  it('handles 31 December and leap days', () => {
    expect(taxYearOfDate(new Date(2026, 11, 31, 23, 30))).toBe('2026-27')
    expect(taxYearOfDate(new Date(2028, 1, 29))).toBe('2027-28')
  })
})

describe('taxYearOfLocalDay', () => {
  it('reads local YYYY-MM-DD days', () => {
    expect(taxYearOfLocalDay('2026-03-31')).toBe('2025-26')
    expect(taxYearOfLocalDay('2026-04-01')).toBe('2026-27')
    expect(taxYearOfLocalDay('2028-02-29')).toBe('2027-28')
  })

  it('rejects impossible or malformed days', () => {
    for (const bad of [
      '2027-02-29',
      '2026-13-01',
      '2026-04-31',
      '2026-4-1',
      '2026-04-01T00:00',
      '',
    ]) {
      expect(taxYearOfLocalDay(bad)).toBeNull()
    }
  })
})

describe('taxYearDays / taxYearRange', () => {
  it('gives 1 April to 31 March inclusive', () => {
    expect(taxYearDays('2026-27')).toEqual({ first: '2026-04-01', last: '2027-03-31' })
    expect(taxYearDays('2099-00')).toEqual({ first: '2099-04-01', last: '2100-03-31' })
  })

  it('gives local midnight bounds with an exclusive end', () => {
    expect(taxYearRange('2026-27')).toEqual({
      from: new Date(2026, 3, 1),
      to: new Date(2027, 3, 1),
    })
  })

  it('agrees with taxYearOfDate at both edges', () => {
    const { from, to } = taxYearRange('2026-27')
    expect(taxYearOfDate(from)).toBe('2026-27')
    expect(taxYearOfDate(new Date(to.getTime() - 1))).toBe('2026-27')
    expect(taxYearOfDate(to)).toBe('2027-28')
  })

  it('throws on a malformed label passed past the type system', () => {
    expect(() => taxYearDays('2026-28' as TaxYear)).toThrow(RangeError)
    expect(() => taxYearRange('nope' as TaxYear)).toThrow(RangeError)
  })
})

describe('isInTaxYear / shiftTaxYear / compareTaxYears', () => {
  it('tests membership', () => {
    expect(isInTaxYear(new Date(2026, 3, 1), '2026-27')).toBe(true)
    expect(isInTaxYear(new Date(2026, 2, 31), '2026-27')).toBe(false)
  })

  it('moves by whole years', () => {
    expect(shiftTaxYear('2026-27', 1)).toBe('2027-28')
    expect(shiftTaxYear('2026-27', -1)).toBe('2025-26')
    expect(shiftTaxYear('2099-00', 1)).toBe('2100-01')
    expect(shiftTaxYear('2026-27', 0)).toBe('2026-27')
    expect(() => shiftTaxYear('2026-27', 0.5)).toThrow(RangeError)
  })

  it('orders labels across the century wrap', () => {
    expect(compareTaxYears('2025-26', '2026-27')).toBeLessThan(0)
    expect(compareTaxYears('2100-01', '2099-00')).toBeGreaterThan(0)
    expect(compareTaxYears('2026-27', '2026-27')).toBe(0)
  })
})
