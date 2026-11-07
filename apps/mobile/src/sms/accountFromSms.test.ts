import { describe, expect, it } from 'vitest'
import {
  accountDraftForSms,
  accountIdentityPatch,
  accountTypeForSms,
  findAccountForSms,
  isSuppressedSmsAccount,
  type SmsAccountRef,
} from './accountFromSms'

const hdfc: SmsAccountRef = {
  id: 'hdfc-1',
  name: 'HDFC Bank',
  last4: '1111',
  iconKey: 'hdfc',
  institution: 'HDFC',
}

describe('accountDraftForSms', () => {
  it('names an Axis card from the catalog', () => {
    expect(
      accountDraftForSms({
        last4: 'XX4567',
        iconKey: 'axis',
        type: accountTypeForSms(true),
      }),
    ).toEqual({
      name: 'Axis',
      type: 'credit_card',
      institution: 'Axis',
      last4: '4567',
      icon_key: 'axis',
      emoji: null,
    })
  })

  it('names a deposit account from the bank catalog', () => {
    expect(
      accountDraftForSms({
        last4: '1111',
        iconKey: 'hdfc',
        type: accountTypeForSms(false),
      }),
    ).toMatchObject({
      name: 'HDFC Bank',
      type: 'bank',
      institution: 'HDFC',
      last4: '1111',
      icon_key: 'hdfc',
    })
  })

  it('uses a placeholder when the bank mark is unknown', () => {
    expect(accountDraftForSms({ last4: '0000', iconKey: null, type: 'bank' })).toMatchObject({
      name: 'Account',
      institution: 'Account',
      icon_key: null,
      last4: '0000',
    })
    expect(accountDraftForSms({ last4: '12', iconKey: 'hdfc', type: 'bank' })).toBeNull()
  })

  it('keeps a debit card on a bank account and a credit card on its own', () => {
    expect(accountTypeForSms(false)).toBe('bank')
    expect(accountTypeForSms(true)).toBe('credit_card')
  })
})

describe('findAccountForSms', () => {
  it('matches a saved account when the SMS only shows three digits', () => {
    const icici: SmsAccountRef = { ...hdfc, id: 'icici-1', last4: '1321', iconKey: 'icici' }
    expect(findAccountForSms({ last4: '321', icon_key: 'icici', type: 'bank' }, [icici])).toBe(
      'icici-1',
    )
    const other: SmsAccountRef = { ...icici, id: 'icici-2', last4: '2321' }
    expect(
      findAccountForSms({ last4: '321', icon_key: 'icici', type: 'bank' }, [icici, other]),
    ).toBeNull()
  })

  it('returns null when the last-4 is new', () => {
    expect(findAccountForSms({ last4: '2222', icon_key: 'icici' }, [hdfc])).toBeNull()
  })

  it('does not reuse another bank that happens to share the last-4', () => {
    expect(findAccountForSms({ last4: '1111', icon_key: 'axis' }, [hdfc])).toBeNull()
  })

  it('fills a placeholder that has the last-4 and no bank mark', () => {
    const placeholder: SmsAccountRef = {
      ...hdfc,
      iconKey: null,
      institution: null,
      name: 'Account',
    }
    expect(findAccountForSms({ last4: '1111', icon_key: 'hdfc' }, [placeholder])).toBe('hdfc-1')
  })

  it('does not merge a different last-4 at the same bank', () => {
    const sbi: SmsAccountRef = {
      ...hdfc,
      id: 'sbi-1',
      iconKey: 'sbi',
      name: 'State Bank of India',
      type: 'bank',
    }
    expect(findAccountForSms({ last4: '2222', icon_key: 'sbi', type: 'bank' }, [sbi])).toBeNull()
  })

  it('prefers the same bank when two accounts share a last-4', () => {
    const icici: SmsAccountRef = { ...hdfc, id: 'icici-1', iconKey: 'icici', name: 'ICICI Bank' }
    expect(findAccountForSms({ last4: '1111', icon_key: 'icici' }, [hdfc, icici])).toBe('icici-1')
  })

  it('uses account type when a bank and a card share a suffix', () => {
    const card: SmsAccountRef = { ...hdfc, id: 'hdfc-card', name: 'HDFC Card', type: 'credit_card' }
    const bank: SmsAccountRef = { ...hdfc, type: 'bank' }
    const saved = [card, bank]
    expect(findAccountForSms({ last4: '1111', icon_key: 'hdfc', type: 'bank' }, saved)).toBe(
      'hdfc-1',
    )
    expect(findAccountForSms({ last4: '1111', icon_key: 'hdfc', type: 'credit_card' }, saved)).toBe(
      'hdfc-card',
    )
    expect(
      findAccountForSms({ last4: '1111', icon_key: 'hdfc', type: 'credit_card' }, [bank]),
    ).toBeNull()
  })
})

describe('isSuppressedSmsAccount', () => {
  const deleted = { id: 'gone', last4: '1111', iconKey: 'hdfc' as const, type: 'bank' as const }

  it('blocks the same bank account and a text that does not name a bank', () => {
    const draft = { last4: '1111', icon_key: 'hdfc' as const, type: 'bank' as const }
    expect(isSuppressedSmsAccount(draft, [deleted])).toBe(true)
    expect(isSuppressedSmsAccount({ ...draft, icon_key: null }, [deleted])).toBe(true)
  })

  it('does not block another bank, a card, or a bank named after a placeholder was deleted', () => {
    expect(
      isSuppressedSmsAccount({ last4: '1111', icon_key: 'icici', type: 'bank' }, [deleted]),
    ).toBe(false)
    expect(
      isSuppressedSmsAccount({ last4: '1111', icon_key: 'hdfc', type: 'credit_card' }, [deleted]),
    ).toBe(false)
    const placeholder = { ...deleted, iconKey: null }
    expect(
      isSuppressedSmsAccount({ last4: '1111', icon_key: 'hdfc', type: 'bank' }, [placeholder]),
    ).toBe(false)
  })
})

describe('accountIdentityPatch', () => {
  it('fills the bank mark on a placeholder account', () => {
    expect(
      accountIdentityPatch(
        { ...hdfc, name: 'Account', iconKey: null, institution: null },
        {
          name: 'HDFC Bank',
          type: 'bank',
          institution: 'HDFC',
          last4: '1111',
          icon_key: 'hdfc',
          emoji: null,
        },
      ),
    ).toEqual({ name: 'HDFC Bank', institution: 'HDFC', icon_key: 'hdfc' })
  })

  it('leaves a renamed account and an account that already has a mark', () => {
    const draft = {
      name: 'HDFC Bank',
      type: 'bank' as const,
      institution: 'HDFC',
      last4: '1111',
      icon_key: 'hdfc' as const,
      emoji: null,
    }
    expect(
      accountIdentityPatch({ ...hdfc, name: 'Salary', iconKey: null, institution: null }, draft),
    ).toMatchObject({ name: 'Salary', institution: 'HDFC', icon_key: 'hdfc' })
    expect(
      accountIdentityPatch(
        { ...hdfc, name: 'Account', iconKey: null, institution: 'Account' },
        draft,
      ),
    ).toMatchObject({ name: 'HDFC Bank', institution: 'HDFC' })
    expect(accountIdentityPatch(hdfc, draft)).toBeNull()
  })
})
