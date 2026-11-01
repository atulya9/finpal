import { describe, expect, it } from 'vitest'
import {
  SHIPPED_MERCHANT_RULES,
  blockedSenderPrefixes,
  enrichSms,
  merchantTokens,
  type SmsRule,
} from './enrich'

const facts = {
  family: 'HDFC' as string | null,
  header: 'HDFCBK' as string | null,
  body: '',
  merchant: null as string | null,
  accountLast4: null as string | null,
  direction: 'debit' as 'debit' | 'credit' | null,
  instrument: 'upi' as const,
  amountPaise: 50000 as number | null,
}

function rule(
  partial: Pick<SmsRule, 'id' | 'when' | 'then'> & { source?: SmsRule['source'] },
): SmsRule {
  return {
    source: partial.source ?? 'user',
    id: partial.id,
    when: partial.when,
    then: partial.then,
  }
}

describe('merchantTokens', () => {
  it('drops legal suffixes and keeps the words rules match on', () => {
    expect(merchantTokens('Innovative Retail Pvt. Ltd.')).toEqual(['INNOVATIVE', 'RETAIL'])
    expect(merchantTokens('swiggy@ybl')).toEqual(['SWIGGY', 'YBL'])
  })
})

describe('enrichSms', () => {
  it('renames a legal name and a VPA without changing the amount', () => {
    const legal = enrichSms(
      {
        ...facts,
        merchant: 'Innovative Retail Pvt. Ltd.',
        body: 'Rs.500.00 debited at Innovative Retail Pvt. Ltd.',
      },
      [],
    )
    expect(legal).toMatchObject({
      action: 'keep',
      displayMerchant: 'BigBasket',
      categoryName: 'groceries',
      ruleId: 'shipped.bigbasket',
    })
    expect(legal).not.toHaveProperty('amountPaise')

    expect(enrichSms({ ...facts, merchant: 'swiggy@ybl' }, []).displayMerchant).toBe('Swiggy')
    expect(
      enrichSms({ ...facts, merchant: 'FSN E-Commerce Ventures Pvt. Ltd.' }, []).displayMerchant,
    ).toBe('Nykaa')
  })

  it.each([
    ['BUNDL TECHNOLOGIES PRIVATE LIMITED', 'Swiggy', null],
    ['ZOMATO LIMITED', 'Zomato', 'food'],
    ['BLINK COMMERCE PRIVATE LIMITED', 'Blinkit', 'groceries'],
    ['UBER INDIA SYSTEMS PRIVATE LIMITED', 'Uber', 'travel'],
    ['ANI TECHNOLOGIES PVT LTD', 'Ola Cabs', 'travel'],
    ['FLIPKART INTERNET PRIVATE LIMITED', 'Flipkart', 'shopping'],
    ['IRCTC', 'IRCTC', 'travel'],
  ] as const)('maps %s to %s', (merchant, display, category) => {
    expect(enrichSms({ ...facts, merchant }, [])).toMatchObject({
      displayMerchant: display,
      categoryName: category,
    })
  })

  it('keeps a payment service unnamed as a shop, and prefers the shop it prefixes', () => {
    expect(enrichSms({ ...facts, merchant: 'RAZORPAY' }, [])).toMatchObject({
      displayMerchant: 'Razorpay',
      categoryName: null,
      merchantId: 'merchant:razorpay',
      merchantKey: 'raw:RAZORPAY',
      fields: {
        category: {
          confidence: 'unknown',
          reason: 'Payment service; the bank text does not name the shop',
        },
      },
    })
    expect(enrichSms({ ...facts, merchant: 'CASHFREE PAYMENTS' }, [])).toMatchObject({
      displayMerchant: 'Cashfree',
      categoryName: null,
      merchantKey: 'raw:CASHFREE PAYMENTS',
    })
    expect(enrichSms({ ...facts, merchant: 'PAYU PAYMENTS' }, [])).toMatchObject({
      displayMerchant: 'PayU',
      categoryName: null,
      merchantKey: 'raw:PAYU PAYMENTS',
    })
    expect(enrichSms({ ...facts, merchant: 'RAZORPAY * SWIGGY' }, [])).toMatchObject({
      displayMerchant: 'Swiggy',
      categoryName: null,
      merchantKey: 'raw:RAZORPAY * SWIGGY',
    })
    expect(enrichSms({ ...facts, merchant: 'CASHFREE * AMAZON' }, [])).toMatchObject({
      displayMerchant: 'Amazon',
      categoryName: null,
      merchantKey: 'raw:CASHFREE * AMAZON',
    })
    expect(enrichSms({ ...facts, merchant: 'PAYU NETFLIX' }, [])).toMatchObject({
      displayMerchant: 'Netflix',
      categoryName: 'entertainment',
      merchantKey: 'merchant:netflix',
    })
    expect(enrichSms({ ...facts, merchant: 'CASHFREE BIGBASKET' }, [])).toMatchObject({
      displayMerchant: 'BigBasket',
      categoryName: 'groceries',
      merchantKey: 'merchant:bigbasket',
    })
    expect(enrichSms({ ...facts, merchant: 'RAZORPAY * TACO BELL' }, [])).toMatchObject({
      displayMerchant: 'Taco Bell',
      categoryName: 'food',
      merchantKey: 'merchant:taco-bell',
    })
  })

  it('does not treat a short name as a substring of another word', () => {
    expect(enrichSms({ ...facts, merchant: 'SOLAR POWER' }, []).displayMerchant).toBeNull()
    expect(enrichSms({ ...facts, merchant: 'COLA COMPANY' }, []).displayMerchant).toBeNull()
  })

  it('lets the first user rule beat the dictionary and a later user rule', () => {
    const user = [
      rule({
        id: 'mine',
        when: { merchantContains: ['innovative retail'] },
        then: { action: 'label', merchant: 'My Kirana' },
      }),
      rule({
        id: 'later',
        when: { merchantContains: ['innovative retail'], direction: 'debit' },
        then: { action: 'ignore' },
      }),
    ]
    expect(enrichSms({ ...facts, merchant: 'Innovative Retail Pvt. Ltd.' }, user)).toMatchObject({
      action: 'keep',
      displayMerchant: 'My Kirana',
      categoryName: 'groceries',
      ruleId: 'mine',
    })
  })

  it('prefers the shipped rule with more conditions, then the longer name', () => {
    const shipped = [
      rule({
        id: 'short',
        source: 'shipped',
        when: { merchantContains: ['retail'] },
        then: { action: 'label', merchant: 'Retail' },
      }),
      rule({
        id: 'long',
        source: 'shipped',
        when: { merchantContains: ['innovative retail'] },
        then: { action: 'label', merchant: 'BigBasket', category: 'groceries' },
      }),
      rule({
        id: 'specific',
        source: 'shipped',
        when: { merchantContains: ['innovative retail'], instrument: 'upi' },
        then: { action: 'label', merchant: 'BigBasket UPI', category: 'groceries' },
      }),
    ]
    expect(
      enrichSms({ ...facts, merchant: 'Innovative Retail Pvt. Ltd.' }, [], shipped).displayMerchant,
    ).toBe('BigBasket UPI')
  })

  it('uses a longer fragment when two shipped rules are equally specific', () => {
    const shipped = [
      rule({
        id: 'short',
        source: 'shipped',
        when: { merchantContains: ['retail'] },
        then: { action: 'label', merchant: 'Retail' },
      }),
      rule({
        id: 'long',
        source: 'shipped',
        when: { merchantContains: ['innovative retail'] },
        then: { action: 'label', merchant: 'BigBasket' },
      }),
    ]
    expect(
      enrichSms({ ...facts, merchant: 'Innovative Retail' }, [], shipped).displayMerchant,
    ).toBe('BigBasket')
  })

  it('marks a matching ignore rule so a past row can be hidden and restored', () => {
    const result = enrichSms({ ...facts, merchant: 'Innovative Retail Pvt. Ltd.' }, [
      rule({
        id: 'hide',
        when: { merchantContains: ['innovative retail'] },
        then: { action: 'ignore' },
      }),
    ])
    expect(result.action).toBe('ignore')
    expect(result.ignored).toBe(true)
    expect(result.fields?.ignored).toMatchObject({ source: 'rule', id: 'hide' })
  })

  it('collects sender-only ignores for admission', () => {
    const rules = [
      rule({ id: 'bank', when: { senderPrefixes: ['HDFC'] }, then: { action: 'ignore' } }),
      rule({
        id: 'payee',
        when: { senderPrefixes: ['SBI'], merchantContains: ['swiggy'] },
        then: { action: 'ignore' },
      }),
      rule({
        id: 'label',
        when: { senderPrefixes: ['AXIS'] },
        then: { action: 'label', merchant: 'Axis' },
      }),
    ]
    expect(blockedSenderPrefixes(rules)).toEqual(['HDFC'])
  })
})

describe('shipped catalogue rules', () => {
  it('uses the same rule shape as a user rule', () => {
    for (const rule of SHIPPED_MERCHANT_RULES) {
      expect(rule.source).toBe('shipped')
      expect(rule.then.action).toBe('label')
      expect(rule.when.merchantContains?.length).toBeGreaterThan(0)
    }
  })
})
