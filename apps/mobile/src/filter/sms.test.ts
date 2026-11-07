import { describe, expect, it } from 'vitest'
import { clauseToRule, type RuleClause } from '../sms/ruleClause'
import type { SmsRuleWhen } from '../sms/smsRule'
import { smsConditionFromWhen, smsWhenFromCondition, type SmsCondition } from './index'

function roundTrip(when: SmsRuleWhen): SmsRuleWhen | null {
  return smsWhenFromCondition(smsConditionFromWhen(when))
}

function clause(partial: Pick<RuleClause, 'ifField' | 'condition' | 'ifValue'>): RuleClause {
  return { ...partial, thenField: 'ignore', thenValue: '' }
}

function storedWhen(row: RuleClause): SmsRuleWhen {
  const built = clauseToRule(row, 'rule')
  if ('error' in built) throw new Error(built.error)
  return built.rule.when
}

const full: SmsRuleWhen = {
  senderPrefixes: ['HDFC', 'SBI'],
  merchantContains: ['swiggy', 'zomato'],
  merchantIs: 'Cafe Coffee Day',
  accountLast4: '0091',
  direction: 'credit',
  instrument: 'neft',
  amountMinPaise: 10,
  amountMaxPaise: 20,
  amountLessThanPaise: 30,
  amountGreaterThanPaise: 5,
  amountIsPaise: 15,
  bodyContains: 'refund',
  bodyIs: 'neft refund',
}

describe('sms conditions', () => {
  it('maps direction onto kinds as money in or money out', () => {
    expect(smsConditionFromWhen({ direction: 'debit' })).toEqual({
      filter: { kinds: ['spend'] },
      sms: {},
    })
    expect(smsConditionFromWhen({ direction: 'credit' })).toEqual({
      filter: { kinds: ['income'] },
      sms: {},
    })
    expect(smsWhenFromCondition({ filter: { kinds: ['spend'] }, sms: {} })).toEqual({
      direction: 'debit',
    })
    expect(smsWhenFromCondition({ filter: { kinds: ['income'] }, sms: {} })).toEqual({
      direction: 'credit',
    })
    expect(smsWhenFromCondition({ filter: { kinds: ['transfer'] }, sms: {} })).toBeNull()
    expect(smsWhenFromCondition({ filter: { kinds: ['spend', 'income'] }, sms: {} })).toBeNull()
  })

  it('maps each stored field onto one condition facet', () => {
    expect(smsConditionFromWhen({ senderPrefixes: ['HDFC', ' SBI '] })).toEqual({
      filter: {},
      sms: { senderPrefixes: ['HDFC', ' SBI '] },
    })
    expect(smsConditionFromWhen({ merchantContains: ['innovative retail'] })).toEqual({
      filter: {},
      sms: { merchantWords: ['innovative retail'] },
    })
    expect(smsConditionFromWhen({ merchantIs: 'Cafe' })).toEqual({
      filter: {},
      sms: { merchantIs: 'Cafe' },
    })
    expect(smsConditionFromWhen({ accountLast4: '0091' })).toEqual({
      filter: {},
      sms: { accountLast4: '0091' },
    })
    expect(smsConditionFromWhen({ instrument: 'card' })).toEqual({
      filter: { instruments: ['card'] },
      sms: {},
    })
    expect(smsConditionFromWhen({ bodyContains: 'UPI' })).toEqual({
      filter: {},
      sms: { bodyContains: 'UPI' },
    })
    expect(smsConditionFromWhen({ bodyIs: 'paid' })).toEqual({
      filter: {},
      sms: { bodyIs: 'paid' },
    })
    expect(
      smsConditionFromWhen({
        amountMinPaise: 1,
        amountMaxPaise: 2,
        amountLessThanPaise: 3,
        amountGreaterThanPaise: 4,
        amountIsPaise: 5,
      }),
    ).toEqual({
      filter: {
        amount: {
          minPaise: 1,
          maxPaise: 2,
          lessThanPaise: 3,
          greaterThanPaise: 4,
          isPaise: 5,
        },
      },
      sms: {},
    })
  })

  it('round-trips every field, including zero amounts and combinations', () => {
    const whens: SmsRuleWhen[] = [
      {},
      { senderPrefixes: ['HDFC'] },
      { senderPrefixes: ['HDFC', 'SBI'] },
      { merchantContains: ['swiggy'] },
      { merchantContains: ['innovative retail', 'big basket'] },
      { merchantIs: 'Cafe' },
      { accountLast4: '321' },
      { accountLast4: '0091' },
      { accountId: 'acct:1' },
      { direction: 'debit' },
      { direction: 'credit' },
      { instrument: 'upi' },
      { instrument: 'card' },
      { instrument: 'imps' },
      { instrument: 'neft' },
      { instrument: 'cash' },
      { instrument: 'other' },
      { amountMinPaise: 100 },
      { amountMaxPaise: 100 },
      { amountLessThanPaise: 100 },
      { amountGreaterThanPaise: 100 },
      { amountIsPaise: 100 },
      { amountMinPaise: 0 },
      { amountMaxPaise: 0 },
      { amountLessThanPaise: 0 },
      { amountGreaterThanPaise: 0 },
      { amountIsPaise: 0 },
      { amountIsPaise: -50 },
      { bodyContains: 'UPI' },
      { bodyIs: 'paid via upi' },
      { merchantIs: '  Cafe  ', bodyContains: '  ', accountLast4: '  ' },
      { merchantContains: ['swiggy'], direction: 'debit', amountGreaterThanPaise: 5000 },
      { senderPrefixes: ['AXIS'], accountLast4: '0091', instrument: 'imps', bodyIs: 'imps' },
      full,
    ]
    for (const when of whens) {
      expect(roundTrip(when)).toEqual(when)
      const condition = smsConditionFromWhen(when)
      expect(smsConditionFromWhen(roundTrip(when)!)).toEqual(condition)
      expect(condition.filter).not.toHaveProperty('categoryIds')
      expect(condition.filter).not.toHaveProperty('labelIds')
    }
  })

  it('maps a fully populated rule onto filter facets and raw-text facets together', () => {
    const condition: SmsCondition = {
      filter: {
        amount: {
          minPaise: 10,
          maxPaise: 20,
          lessThanPaise: 30,
          greaterThanPaise: 5,
          isPaise: 15,
        },
        instruments: ['neft'],
        kinds: ['income'],
      },
      sms: {
        senderPrefixes: ['HDFC', 'SBI'],
        merchantWords: ['swiggy', 'zomato'],
        merchantIs: 'Cafe Coffee Day',
        accountLast4: '0091',
        bodyContains: 'refund',
        bodyIs: 'neft refund',
      },
    }
    expect(smsConditionFromWhen(full)).toEqual(condition)
    expect(smsWhenFromCondition(condition)).toEqual(full)
  })

  it('drops empty lists and blank strings, which are not conditions', () => {
    expect(
      smsConditionFromWhen({
        senderPrefixes: [],
        merchantContains: [],
        merchantIs: '',
        accountLast4: '',
        accountId: '',
        bodyContains: '',
        bodyIs: '',
      }),
    ).toEqual({ filter: {}, sms: {} })
    expect(
      smsWhenFromCondition({
        filter: { amount: {}, instruments: [], kinds: [] },
        sms: {},
      }),
    ).toEqual({})
    expect(smsWhenFromCondition({ filter: { instruments: ['upi', 'card'] }, sms: {} })).toBeNull()
    expect(
      smsWhenFromCondition({ filter: { kinds: ['transfer'] }, sms: { bodyContains: 'x' } }),
    ).toBeNull()
    expect(smsWhenFromCondition({ filter: { kinds: ['spend', 'income'] }, sms: {} })).toBeNull()
  })

  it('round-trips every condition the rule editor and normalizer can store', () => {
    const rows: RuleClause[] = [
      clause({ ifField: 'amount', condition: 'less', ifValue: '100' }),
      clause({ ifField: 'amount', condition: 'greater', ifValue: '99.50' }),
      clause({ ifField: 'amount', condition: 'is', ifValue: '1' }),
      clause({ ifField: 'merchant', condition: 'is', ifValue: '  bundl technologies  ' }),
      clause({ ifField: 'merchant', condition: 'contains', ifValue: 'innovative retail' }),
      clause({ ifField: 'description', condition: 'contains', ifValue: 'APOLLO' }),
      clause({ ifField: 'description', condition: 'is', ifValue: 'paid' }),
      clause({ ifField: 'account', condition: 'is', ifValue: 'xx0091' }),
      {
        ifField: 'account',
        condition: 'is',
        ifValue: '',
        ifAccountId: 'acct:1',
        thenField: 'ignore',
        thenValue: '',
      },
      clause({ ifField: 'sender', condition: 'is', ifValue: 'HDFC' }),
      clause({ ifField: 'direction', condition: 'is', ifValue: 'debit' }),
      clause({ ifField: 'direction', condition: 'is', ifValue: 'credit' }),
      ...(['upi', 'card', 'imps', 'neft', 'cash', 'other'] as const).map((instrument) =>
        clause({ ifField: 'instrument', condition: 'is', ifValue: instrument }),
      ),
    ]
    for (const row of rows) expect(roundTrip(storedWhen(row))).toEqual(storedWhen(row))

    expect(
      smsConditionFromWhen(
        storedWhen(
          clause({
            ifField: 'direction',
            condition: 'is',
            ifValue: 'debit',
          }),
        ),
      ).filter.kinds,
    ).toEqual(['spend'])
    expect(
      smsConditionFromWhen(
        storedWhen(
          clause({
            ifField: 'direction',
            condition: 'is',
            ifValue: 'credit',
          }),
        ),
      ).filter.kinds,
    ).toEqual(['income'])

    const less = storedWhen(clause({ ifField: 'amount', condition: 'less', ifValue: '100' }))
    expect(smsConditionFromWhen(less).filter.amount).toEqual({
      lessThanPaise: less.amountLessThanPaise,
    })
    const greater = storedWhen(
      clause({ ifField: 'amount', condition: 'greater', ifValue: '99.50' }),
    )
    expect(smsConditionFromWhen(greater).filter.amount).toEqual({
      greaterThanPaise: greater.amountGreaterThanPaise,
    })
    const exact = storedWhen(clause({ ifField: 'amount', condition: 'is', ifValue: '1' }))
    expect(smsConditionFromWhen(exact).filter.amount).toEqual({ isPaise: exact.amountIsPaise })
    const merchant = storedWhen(
      clause({
        ifField: 'merchant',
        condition: 'contains',
        ifValue: 'innovative retail',
      }),
    )
    expect(smsConditionFromWhen(merchant).sms.merchantWords).toEqual(merchant.merchantContains)
    const instrument = storedWhen(
      clause({ ifField: 'instrument', condition: 'is', ifValue: 'upi' }),
    )
    expect(smsConditionFromWhen(instrument).filter.instruments).toEqual([instrument.instrument])

    // What normalizeSmsRule keeps: trimmed lists, a digit last-4, and positive rounded paise.
    const normalized: SmsRuleWhen = {
      merchantContains: ['swiggy', 'zomato'],
      senderPrefixes: ['HDFC'],
      accountLast4: '321',
      direction: 'debit',
      instrument: 'upi',
      merchantIs: 'Cafe',
      amountMinPaise: 100,
      amountMaxPaise: 25000,
      amountLessThanPaise: 9950,
      amountGreaterThanPaise: 100,
      amountIsPaise: 50000,
      bodyContains: 'UPI',
      bodyIs: 'paid',
    }
    expect(roundTrip(normalized)).toEqual(normalized)
  })
})
