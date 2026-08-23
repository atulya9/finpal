import { describe, expect, it } from 'vitest'
import {
  accountDisplayEmoji,
  formatAccountLabel,
  formatAccountSubtitle,
  formatBudgetScope,
  formatTxnAccount,
} from './format'

describe('formatBudgetScope', () => {
  it('says overall when nothing is scoped', () => {
    expect(
      formatBudgetScope({
        categoryName: null,
        categoryEmoji: null,
        labels: [],
      }),
    ).toBe('Overall')
  })

  it('uses the category when there are no labels', () => {
    expect(
      formatBudgetScope({
        categoryName: 'food',
        categoryEmoji: '🍽️',
        labels: [],
      }),
    ).toBe('🍽️  food')
  })

  it('lists labels when there is no category', () => {
    expect(
      formatBudgetScope({
        categoryName: null,
        categoryEmoji: null,
        labels: [{ name: 'weekend' }, { name: 'goa' }],
      }),
    ).toBe('weekend, goa')
  })

  it('joins a category with labels', () => {
    expect(
      formatBudgetScope({
        categoryName: 'food',
        categoryEmoji: null,
        labels: [{ name: 'weekend' }],
      }),
    ).toBe('food · weekend')
  })
})

describe('formatAccountLabel', () => {
  it('joins emoji and name', () => {
    expect(formatAccountLabel('Cash', '💵')).toBe('💵  Cash')
  })

  it('returns the name when there is no emoji', () => {
    expect(formatAccountLabel('HDFC')).toBe('HDFC')
  })
})

describe('accountDisplayEmoji', () => {
  it('prefers a custom emoji', () => {
    expect(
      accountDisplayEmoji({
        emoji: '💎',
        icon_key: 'hdfc',
        type: 'bank',
      }),
    ).toBe('💎')
  })

  it('falls back to the shipped icon, then the type', () => {
    expect(
      accountDisplayEmoji({
        emoji: null,
        icon_key: 'gpay',
        type: 'wallet',
      }),
    ).toBe('📱')
    expect(
      accountDisplayEmoji({
        emoji: null,
        icon_key: null,
        type: 'credit_card',
      }),
    ).toBe('💳')
  })
})

describe('formatAccountSubtitle', () => {
  it('is just the type when nothing else is set', () => {
    expect(
      formatAccountSubtitle({
        name: 'Cash',
        type: 'cash',
        institution: null,
        last4: null,
      }),
    ).toBe('Cash')
  })

  it('skips institution when it matches the name', () => {
    expect(
      formatAccountSubtitle({
        name: 'HDFC',
        type: 'bank',
        institution: 'HDFC',
        last4: '4321',
      }),
    ).toBe('Bank · ••••4321')
  })

  it('skips institution when the name already contains it', () => {
    expect(
      formatAccountSubtitle({
        name: 'HDFC Bank',
        type: 'bank',
        institution: 'HDFC',
        last4: '5544',
      }),
    ).toBe('Bank · ••••5544')
  })

  it('includes a distinct institution and last4', () => {
    expect(
      formatAccountSubtitle({
        name: 'Salary',
        type: 'bank',
        institution: 'HDFC',
        last4: '4321',
      }),
    ).toBe('Bank · HDFC · ••••4321')
  })
})

describe('formatTxnAccount', () => {
  it('uses a custom label when it is not the bank name', () => {
    expect(
      formatTxnAccount({
        name: 'Salary',
        institution: 'HDFC',
        last4: '5544',
        type: 'bank',
        iconKey: 'hdfc',
      }),
    ).toBe('Salary')
  })

  it('falls back to last4 when the name is just the bank', () => {
    expect(
      formatTxnAccount({
        name: 'HDFC Bank',
        institution: 'HDFC',
        last4: '5544',
        type: 'bank',
        iconKey: 'hdfc',
      }),
    ).toBe('5544')
    expect(
      formatTxnAccount({
        name: 'State Bank of India',
        institution: 'SBI',
        last4: '4455',
        type: 'bank',
        iconKey: 'sbi',
      }),
    ).toBe('4455')
  })

  it('is icon-only when there is no distinct label or last4', () => {
    expect(
      formatTxnAccount({
        name: 'Cash',
        institution: 'Cash',
        last4: null,
        type: 'cash',
        iconKey: 'cash',
      }),
    ).toBeNull()
  })

  it('uses the typed name for an unlisted bank or wallet', () => {
    expect(
      formatTxnAccount({
        name: 'Bandhan Bank',
        institution: null,
        last4: null,
        type: 'bank',
        iconKey: null,
      }),
    ).toBe('Bandhan Bank')
    expect(
      formatTxnAccount({
        name: 'Jupiter',
        institution: null,
        last4: '8899',
        type: 'wallet',
        iconKey: null,
      }),
    ).toBe('Jupiter')
  })

  it('can fall back to the bank name', () => {
    expect(
      formatTxnAccount(
        {
          name: 'Cash',
          institution: 'Cash',
          last4: null,
          type: 'cash',
          iconKey: 'cash',
        },
        { fallback: 'bank' },
      ),
    ).toBe('Cash')
    expect(
      formatTxnAccount(
        {
          name: 'HDFC Bank',
          institution: 'HDFC',
          last4: null,
          type: 'bank',
          iconKey: 'hdfc',
        },
        { fallback: 'bank' },
      ),
    ).toBe('HDFC')
  })
})
