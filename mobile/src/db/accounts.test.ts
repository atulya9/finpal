import { describe, expect, it } from 'vitest'
import { isAccountType, normalizeLast4, parseAccountInput } from './accountFields'

describe('normalizeLast4', () => {
  it('keeps four digits', () => {
    expect(normalizeLast4('4321')).toBe('4321')
  })

  it('strips non-digits and truncates', () => {
    expect(normalizeLast4(' 43-21x ')).toBe('4321')
    expect(normalizeLast4('123456')).toBe('1234')
  })

  it('returns null when empty', () => {
    expect(normalizeLast4('')).toBeNull()
    expect(normalizeLast4('ab')).toBeNull()
    expect(normalizeLast4(null)).toBeNull()
  })
})

describe('isAccountType', () => {
  it('accepts schema types', () => {
    expect(isAccountType('bank')).toBe(true)
    expect(isAccountType('credit_card')).toBe(true)
    expect(isAccountType('checking')).toBe(false)
  })
})

describe('parseAccountInput', () => {
  it('rejects an empty name', () => {
    expect(
      parseAccountInput({
        name: '  ',
        type: 'bank',
        institution: null,
        last4: null,
        icon_key: null,
        emoji: null,
      }),
    ).toBeNull()
  })

  it('normalizes optional fields', () => {
    expect(
      parseAccountInput({
        name: '  HDFC  Savings ',
        type: 'bank',
        institution: '  HDFC  ',
        last4: '43-21',
        icon_key: 'hdfc',
        emoji: '🏦✨',
      }),
    ).toEqual({
      name: 'HDFC Savings',
      type: 'bank',
      institution: 'HDFC',
      last4: '4321',
      icon_key: 'hdfc',
      emoji: '🏦',
    })
  })
})
