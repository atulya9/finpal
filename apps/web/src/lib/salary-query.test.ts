import { describe, expect, it } from 'vitest'
import { parseSalaryQueryParam, stripSalaryQueryParam } from '@/lib/salary-query'

describe('salary query helpers (#181)', () => {
  it('parses valid positive salary amounts and rounds decimals', () => {
    expect(parseSalaryQueryParam('?salary=1500000')).toBe(1_500_000)
    expect(parseSalaryQueryParam('?foo=bar&salary=1275000.4')).toBe(1_275_000)
    expect(parseSalaryQueryParam('?salary=1000000000')).toBe(1_000_000_000)
  })

  it('rejects absent, empty, zero, negative, non-numeric, and out-of-range values', () => {
    expect(parseSalaryQueryParam('')).toBeNull()
    expect(parseSalaryQueryParam('?other=1')).toBeNull()
    expect(parseSalaryQueryParam('?salary=')).toBeNull()
    expect(parseSalaryQueryParam('?salary=%20')).toBeNull()
    expect(parseSalaryQueryParam('?salary=0')).toBeNull()
    expect(parseSalaryQueryParam('?salary=-500000')).toBeNull()
    expect(parseSalaryQueryParam('?salary=abc')).toBeNull()
    expect(parseSalaryQueryParam('?salary=NaN')).toBeNull()
    expect(parseSalaryQueryParam('?salary=Infinity')).toBeNull()
    expect(parseSalaryQueryParam('?salary=1000000001')).toBeNull()
  })

  it('strips only the salary parameter while keeping sibling query params', () => {
    expect(stripSalaryQueryParam('?salary=1500000')).toBe('')
    expect(stripSalaryQueryParam('?foo=1&salary=1500000&bar=2')).toBe('?foo=1&bar=2')
    expect(stripSalaryQueryParam('')).toBe('')
  })
})
