import { describe, expect, it } from 'vitest'
import { enrichSms } from './enrich'
import { clauseToRule, summarizeRule } from './ruleClause'
import type { SmsEnrichmentFacts, SmsRule } from './smsRule'

const facts: SmsEnrichmentFacts = {
  family: 'HDFC',
  header: 'HDFCBK',
  body: '',
  merchant: null,
  accountLast4: '1111',
  direction: 'debit',
  instrument: 'upi',
  amountPaise: 50000,
}

function ruleFrom(clause: Parameters<typeof clauseToRule>[0]): SmsRule {
  const built = clauseToRule(clause, 'rule')
  if ('error' in built) throw new Error(built.error)
  return built.rule
}

describe('rule clauses', () => {
  it('sets the category when the amount is less than 100', () => {
    const rule = ruleFrom({
      ifField: 'amount',
      condition: 'less',
      ifValue: '100',
      thenField: 'category',
      thenValue: 'groceries',
    })
    expect(summarizeRule(rule)).toBe('If amount less than 100, category is groceries')
    expect(enrichSms({ ...facts, amountPaise: 5000 }, [rule]).categoryName).toBe('groceries')
    expect(enrichSms({ ...facts, amountPaise: 10000 }, [rule]).categoryName).toBeNull()
  })

  it('sets the category when the description contains APOLLO', () => {
    const rule = ruleFrom({
      ifField: 'description',
      condition: 'contains',
      ifValue: 'APOLLO',
      thenField: 'category',
      thenValue: 'health',
    })
    expect(summarizeRule(rule)).toBe('If description contains APOLLO, category is health')
    const hit = enrichSms(
      { ...facts, body: 'Spent at APOLLO PHARMACY on 02-10-26', merchant: 'APOLLO PHARMACY' },
      [rule],
    )
    expect(hit.categoryName).toBe('health')
    expect(enrichSms({ ...facts, body: 'Spent at CAFE' }, [rule]).categoryName).toBeNull()
  })

  it('sets the label when the merchant name is bundl technologies', () => {
    const rule = ruleFrom({
      ifField: 'merchant',
      condition: 'is',
      ifValue: 'bundl technologies',
      thenField: 'label',
      thenValue: 'swiggy',
    })
    expect(summarizeRule(rule)).toBe('If merchant is bundl technologies, label is swiggy')
    const hit = enrichSms({ ...facts, merchant: 'Bundl Technologies Pvt. Ltd.' }, [rule])
    expect(hit.labelName).toBe('swiggy')
    expect(hit.displayMerchant).toBe('Swiggy')
    expect(
      enrichSms({ ...facts, merchant: 'Bundl Technologies India' }, [rule]).labelName,
    ).toBeNull()
  })
})
