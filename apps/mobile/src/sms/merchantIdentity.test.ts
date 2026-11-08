import { describe, expect, it } from 'vitest'
import { MERCHANT_CATALOG, MERCHANT_CATALOG_VERSION } from './merchantCatalog'
import { merchantKeyForFacts, resolveMerchant } from './merchantIdentity'
import { enrichSms } from './enrich'
import type { SmsEnrichmentFacts, SmsRule } from './smsRule'

const facts: SmsEnrichmentFacts = {
  family: 'HDFC',
  header: 'HDFCBK',
  body: '',
  merchant: 'ZOMATO LIMITED',
  accountLast4: '1111',
  direction: 'debit',
  instrument: 'upi',
  amountPaise: 50000,
  kind: 'spend',
}

describe('merchant identity and category evidence', () => {
  it.each([
    ['BURMAN HOSPITALITY PRIVATE LIMITED', 'merchant:taco-bell', 'food'],
    ['IBIBOGROUPPRIVATELI', 'merchant:ibibo', 'travel'],
    ['SWIGGY INSTAMART', 'merchant:swiggy-instamart', 'groceries'],
    ['AMAZON PAY', 'merchant:amazon-pay', null],
    ['RAZORPAY * TACO BELL', 'merchant:taco-bell', 'food'],
    ['AXELIA SOLUTIONS PRIVATE LIMITED', 'merchant:pharmeasy', 'health'],
    ['BURMANHOSPITALITYPVTLTD', 'merchant:taco-bell', 'food'],
    ['AIRINDIAEXPRESS', 'merchant:air-india-express', 'travel'],
    ['Indian Clearing Corpor', 'merchant:iccl', 'investments'],
    ['Indian Clearing Corporati', 'merchant:iccl', 'investments'],
  ])('recognises %s with a service-specific category', (raw, id, category) => {
    const result = enrichSms({ ...facts, merchant: raw }, [])
    expect(result.merchantId).toBe(id)
    expect(result.categoryKey ?? null).toBe(category)
    expect(result.fields?.displayMerchant?.source).toBe('catalogue')
  })

  it.each(['BUNDL TECHNOLOGIES', 'AMAZON', 'JIOMART', 'ETERNAL LIMITED', 'RAZORPAY'])(
    'recognises %s without fabricating purchase intent',
    (raw) => {
      const result = enrichSms({ ...facts, merchant: raw }, [])
      expect(result.merchantId).toBeTruthy()
      expect(result.categoryName).toBeNull()
      expect(result.fields?.category?.confidence).toBe('unknown')
    },
  )

  it('does not use promotional text, processor handles, or a person’s name as merchant evidence', () => {
    expect(
      enrichSms({ ...facts, merchant: 'LOCAL STORE', body: 'Get an offer on Zomato' }, [])
        .merchantId,
    ).toBeNull()
    expect(resolveMerchant('someone@ybl').id).toBeNull()
    expect(resolveMerchant('person@zomato').id).toBeNull()
    expect(resolveMerchant('amit.zomato@ybl').id).toBeNull()
    expect(resolveMerchant('zomato.orders@ybl').id).toBe('merchant:zomato')
    expect(resolveMerchant('COLA COMPANY').id).toBeNull()
    expect(resolveMerchant('INDIGO PAINTS').id).toBeNull()
    expect(resolveMerchant('ZOMATOSOMEPERSON').id).toBeNull()
  })

  it('does not guess between unrelated merchant identities in one descriptor', () => {
    expect(resolveMerchant('ZOMATO BLINKIT').id).toBeNull()
    expect(resolveMerchant('SWIGGY FOOD INSTAMART').id).toBeNull()
    expect(resolveMerchant('AIR INDIA EXPRESS').id).toBe('merchant:air-india-express')
  })

  it('keeps unknown payee keys exact and retains non-Latin names', () => {
    expect(resolveMerchant('shop1@ybl').key).not.toBe(resolveMerchant('shop2@ybl').key)
    expect(resolveMerchant('shop.1@ybl').key).not.toBe(resolveMerchant('shop-1@ybl').key)
    expect(resolveMerchant('shop1@ybl').key).not.toBe(resolveMerchant('shop1@ibl').key)
    expect(resolveMerchant('किराना दुकान').key).toBe('raw:किराना दुकान')
  })

  it.each(['income', 'transfer', 'unknown'] as const)(
    'does not apply spend defaults to %s',
    (kind) => {
      expect(enrichSms({ ...facts, kind }, []).categoryName).toBeNull()
    },
  )

  it('does not assign a spending category to a merchant refund', () => {
    expect(enrichSms({ ...facts, kind: 'income', direction: 'credit' }, []).displayMerchant).toBe(
      'Zomato',
    )
    expect(enrichSms({ ...facts, kind: 'income', direction: 'credit' }, []).categoryName).toBeNull()
  })

  it('combines a user category with the catalogue name and records their sources separately', () => {
    const rules: SmsRule[] = [
      {
        id: 'work',
        source: 'user',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', category: 'work meals' },
      },
    ]
    const result = enrichSms(facts, rules)
    expect(result).toMatchObject({
      displayMerchant: 'Zomato',
      categoryName: 'work meals',
      fields: {
        displayMerchant: { source: 'catalogue' },
        category: { source: 'rule', id: 'work' },
      },
    })
  })

  it('resolves precedence independently and preserves explicit clears', () => {
    const rules: SmsRule[] = [
      {
        id: 'work',
        source: 'user',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', category: 'work meals' },
      },
    ]
    const result = enrichSms(facts, rules, undefined, {
      remembered: { key: 'merchant:zomato', displayMerchant: 'Lunch', categoryId: 'food-id' },
      overrides: { categoryId: null },
    })
    expect(result).toMatchObject({
      displayMerchant: 'Lunch',
      categoryId: null,
      categoryName: null,
      fields: { displayMerchant: { source: 'remembered' }, category: { source: 'edit' } },
    })
  })

  it('does not apply an unrelated remembered payee preference', () => {
    expect(
      enrichSms(facts, [], undefined, {
        remembered: { key: 'merchant:other', displayMerchant: 'Other' },
      }).displayMerchant,
    ).toBe('Zomato')
  })

  it('keeps remembered labels alongside a rule label without sharing the preference array', () => {
    const preference = { key: 'merchant:zomato', labelIds: ['work-id', 'work-id', 'claim-id'] }
    const rules: SmsRule[] = [
      {
        id: 'tag',
        source: 'user',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', label: 'rule tag' },
      },
    ]
    const result = enrichSms(facts, rules, undefined, { remembered: preference })
    expect(result.labelIds).toEqual(['work-id', 'claim-id'])
    expect(result.labelName).toBe('rule tag')
    expect(preference.labelIds).toEqual(['work-id', 'work-id', 'claim-id'])
    expect(
      enrichSms(facts, [], undefined, { remembered: { ...preference, key: 'raw:OTHER' } }).labelIds,
    ).toBeUndefined()
  })

  it('has stable unique identities, public sources, and no unbounded short prefixes', () => {
    expect(new Set(MERCHANT_CATALOG.map((entry) => entry.id)).size).toBe(MERCHANT_CATALOG.length)
    expect(MERCHANT_CATALOG_VERSION).toBeGreaterThan(0)
    for (const entry of MERCHANT_CATALOG) {
      expect(entry.sources.length).toBeGreaterThan(0)
      expect(entry.sources.every((source) => source.startsWith('https://'))).toBe(true)
      for (const alias of entry.aliases)
        if (alias.mode === 'prefix') expect(alias.value.length).toBeGreaterThanOrEqual(8)
      for (const alias of entry.aliases)
        expect(resolveMerchant(alias.value).id, `${entry.id}: ${alias.value}`).toBe(entry.id)
    }
  })
})

describe('merchantKeyForFacts', () => {
  it('keeps the named-payee key', () => {
    expect(merchantKeyForFacts(facts)).toBe(resolveMerchant('ZOMATO LIMITED').key)
    expect(merchantKeyForFacts({ ...facts, merchant: 'Some Shop' })).toBe('raw:SOME SHOP')
  })

  it('falls back to bank, account and direction with no payee', () => {
    const unnamed = { ...facts, merchant: null }
    expect(merchantKeyForFacts(unnamed)).toBe('unnamed:HDFC:1111:debit')
    expect(merchantKeyForFacts({ ...unnamed, merchant: '  ' })).toBe('unnamed:HDFC:1111:debit')
    expect(merchantKeyForFacts({ ...unnamed, direction: 'credit' })).toBe(
      'unnamed:HDFC:1111:credit',
    )
  })

  it('uses a dash with no account and the header with no family', () => {
    const unnamed = { ...facts, merchant: null }
    expect(merchantKeyForFacts({ ...unnamed, accountLast4: null })).toBe('unnamed:HDFC:-:debit')
    expect(merchantKeyForFacts({ ...unnamed, family: null, header: 'hdfcbk' })).toBe(
      'unnamed:HDFCBK:1111:debit',
    )
  })

  it('stays null without a bank or a direction', () => {
    const unnamed = { ...facts, merchant: null }
    expect(merchantKeyForFacts({ ...unnamed, family: null, header: null })).toBeNull()
    expect(merchantKeyForFacts({ ...unnamed, direction: null })).toBeNull()
  })
})

describe('investments', () => {
  it('reads a fund house run together by netbanking', () => {
    expect(resolveMerchant('CAMSHDFCMUTUALFUND via HDFC Bank NetBanking').key).toBe(
      'merchant:mutual-fund',
    )
    expect(resolveMerchant('SBI MUTUAL FUND').key).toBe('merchant:mutual-fund')
  })

  it('books a clearing corporation credit as a transfer, a registrar credit as income', () => {
    const credit = { ...facts, direction: 'credit' as const, kind: 'income' as const }
    expect(enrichSms({ ...credit, merchant: 'INDIAN CLEARING CORPORATION LIMITED' }, []).kind).toBe(
      'transfer',
    )
    expect(
      enrichSms({ ...credit, merchant: 'COMPUTER AGE MANAGEMENT SERVICES' }, []).kind,
    ).not.toBe('transfer')
    expect(enrichSms({ ...facts, merchant: 'INDIAN CLEARING CORPORATION LIMITED' }, []).kind).toBe(
      'transfer',
    )
  })
})
