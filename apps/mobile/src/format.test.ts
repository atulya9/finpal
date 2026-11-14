import { describe, expect, it } from 'vitest'
import {
  accountDisplayEmoji,
  formatActivityNet,
  formatAccountLabel,
  formatAccountRoute,
  formatAccountShort,
  formatAccountSubtitle,
  formatBudgetScope,
  formatBudgetTitle,
  formatTxnAccount,
  formatLastTxn,
  formatWhenRelative,
} from './format'

function acct(name: string) {
  return { name, institution: null, last4: null }
}

describe('formatBudgetTitle', () => {
  const scope = { categories: [{ name: 'rent', emoji: null }], labels: [], accounts: [] }

  it('uses the name, or the scope when the name is blank', () => {
    expect(formatBudgetTitle({ ...scope, name: 'Needs' })).toBe('Needs')
    expect(formatBudgetTitle({ ...scope, name: '   ' })).toBe('rent')
    expect(formatBudgetTitle({ ...scope, name: null })).toBe('rent')
  })
})

describe('formatBudgetScope', () => {
  it('says overall when nothing is scoped', () => {
    expect(
      formatBudgetScope({
        categories: [],
        labels: [],
        accounts: [],
      }),
    ).toBe('Overall')
  })

  it('uses the category when there are no labels', () => {
    expect(
      formatBudgetScope({
        categories: [{ name: 'food', emoji: '🍽️' }],
        labels: [],
        accounts: [],
      }),
    ).toBe('🍽️  food')
  })

  it('lists labels when there is no category', () => {
    expect(
      formatBudgetScope({
        categories: [],
        labels: [{ name: 'weekend' }, { name: 'goa' }],
        accounts: [],
      }),
    ).toBe('weekend, goa')
  })

  it('joins a category with labels', () => {
    expect(
      formatBudgetScope({
        categories: [{ name: 'food', emoji: null }],
        labels: [{ name: 'weekend' }],
        accounts: [],
      }),
    ).toBe('food · weekend')
  })

  it('joins several categories, then labels, then accounts', () => {
    expect(
      formatBudgetScope({
        categories: [
          { name: 'rent', emoji: '🏠' },
          { name: 'bills', emoji: null },
        ],
        labels: [{ name: 'home' }],
        accounts: [acct('HDFC'), acct('Cash')],
      }),
    ).toBe('🏠  rent, bills · home · HDFC, Cash')
  })

  it('shows the first two categories and +N when there are more', () => {
    expect(
      formatBudgetScope({
        categories: [
          { name: 'rent', emoji: '🏠' },
          { name: 'bills', emoji: '💡' },
          { name: 'groceries', emoji: '🛒' },
        ],
        labels: [{ name: 'home' }, { name: '' }],
        accounts: [acct('HDFC')],
      }),
    ).toBe('🏠  rent, 💡  bills +1 · home · HDFC')
  })

  it('tells accounts at the same bank apart by their last digits', () => {
    const sbi = (last4: string | null) => ({
      name: 'State Bank of India',
      institution: 'SBI',
      last4,
      type: 'bank' as const,
      iconKey: 'sbi',
    })
    expect(
      formatBudgetScope({ categories: [], labels: [], accounts: [sbi('1234'), sbi('9876')] }),
    ).toBe('SBI ••1234, SBI ••9876')
    expect(formatAccountShort(sbi(null))).toBe('SBI')
    expect(formatAccountShort({ ...sbi('1234'), name: 'Salary' })).toBe('Salary')
  })

  it('lists accounts when nothing else is scoped', () => {
    expect(
      formatBudgetScope({
        categories: [],
        labels: [],
        accounts: [acct(''), acct('Cash')],
      }),
    ).toBe('Cash')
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

describe('formatAccountRoute', () => {
  it('shows both sides with an arrow', () => {
    expect(formatAccountRoute('HDFC', 'Groww')).toBe('HDFC → Groww')
  })

  it('keeps the direction when only one side is set', () => {
    expect(formatAccountRoute(null, '6321')).toBe('No account → 6321')
    expect(formatAccountRoute('5544', '  ')).toBe('5544 → No account')
  })

  it('is null with neither side', () => {
    expect(formatAccountRoute(undefined, '')).toBeNull()
  })
})

describe('formatWhenRelative', () => {
  // Local wall-clock times, so the day boundaries follow the phone's calendar.
  const at = (y: number, mo: number, d: number, h: number, mi = 0) =>
    new Date(y, mo - 1, d, h, mi).toISOString()
  const now = new Date(2026, 9, 24, 0, 30) // 24 Oct 2026, 12:30 AM

  it('counts minutes and hours across midnight', () => {
    expect(formatWhenRelative(at(2026, 10, 24, 0, 30), now)).toBe('Now')
    expect(formatWhenRelative(at(2026, 10, 24, 0, 29), now)).toBe('1 minute ago')
    expect(formatWhenRelative(at(2026, 10, 23, 23, 50), now)).toBe('40 minutes ago')
    expect(formatWhenRelative(at(2026, 10, 23, 23, 0), now)).toBe('1 hour ago')
    expect(formatWhenRelative(at(2026, 10, 23, 19, 0), now)).toBe('5 hours ago')
  })

  it('switches to a clock time at six hours', () => {
    const noon = new Date(2026, 9, 24, 12, 0)
    expect(formatWhenRelative(at(2026, 10, 24, 6, 1), noon)).toBe('5 hours ago')
    expect(formatWhenRelative(at(2026, 10, 24, 5, 59), noon)).toBe('Today at 5:59 AM')
    expect(formatWhenRelative(at(2026, 10, 23, 18, 0), now)).toBe('Yesterday at 6:00 PM')
  })

  it('shows only the date for older rows', () => {
    expect(formatWhenRelative(at(2026, 10, 2, 11, 48), now)).toBe('2 Oct')
    expect(formatWhenRelative(at(2025, 10, 2, 11, 48), now)).toBe('2 Oct 2025')
  })

  it('labels a future time by its day', () => {
    expect(formatWhenRelative(at(2026, 10, 24, 9, 14), now)).toBe('Today at 9:14 AM')
    expect(formatWhenRelative(at(2026, 11, 2, 9, 14), now)).toBe('2 Nov')
  })
})

describe('formatLastTxn', () => {
  const at = (y: number, mo: number, d: number, h: number, mi = 0) =>
    new Date(y, mo - 1, d, h, mi).toISOString()
  const now = new Date(2026, 10, 14, 9, 0) // 14 Nov 2026, 9:00 AM

  it('names the time today, then yesterday, then the date', () => {
    expect(formatLastTxn(at(2026, 11, 14, 8, 5), now)).toMatch(/^last txn 8:05 am$/i)
    expect(formatLastTxn(at(2026, 11, 13, 23, 0), now)).toBe('last txn yesterday')
    expect(formatLastTxn(at(2026, 11, 10, 14, 45), now)).toBe('last txn 10 Nov')
    expect(formatLastTxn(at(2025, 12, 31, 10), now)).toBe('last txn 31 Dec 2025')
    expect(formatLastTxn('nope', now)).toBe('')
  })
})
