import { describe, expect, it } from 'vitest'
import { enrichSms } from './enrich'
import { clauseToRule, draftToRule, keptRuleNote, ruleToDraft, summarizeRule } from './ruleClause'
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

  it('uses a saved account, and still accepts last digits', () => {
    const named = ruleFrom({
      ifField: 'account',
      condition: 'is',
      ifValue: '',
      ifAccountId: 'acct:1',
      thenField: 'category',
      thenValue: 'shopping',
    })
    expect(named.when).toEqual({ accountId: 'acct:1' })
    expect(summarizeRule(named, new Map([['acct:1', 'Salary']]))).toBe(
      'If account is Salary, category is shopping',
    )
    const digits = ruleFrom({
      ifField: 'account',
      condition: 'is',
      ifValue: 'xx1111',
      thenField: 'ignore',
      thenValue: '',
    })
    expect(digits.when).toEqual({ accountLast4: '1111' })
    expect(summarizeRule(digits)).toBe('If account ending 1111, ignore it')
    expect(
      clauseToRule(
        {
          ifField: 'account',
          condition: 'is',
          ifValue: '12',
          thenField: 'ignore',
          thenValue: '',
        },
        'rule',
      ),
    ).toEqual({ error: 'Choose an account, or enter its last digits.' })
  })

  it('round-trips a rule and keeps conditions the builder is not showing', () => {
    const original: SmsRule = {
      id: 'r',
      source: 'user',
      when: {
        merchantContains: ['swiggy', 'zomato'],
        accountLast4: '1111',
        amountMinPaise: 10000,
        direction: 'debit',
        senderPrefixes: ['HDFC', 'SBI'],
      },
      then: { action: 'label', category: 'food', label: 'lunch', merchant: 'Swiggy' },
    }
    const draft = ruleToDraft(original)
    expect(draft.lockIf).toBe(false)
    expect(draft.clause).toMatchObject({
      ifField: 'merchant',
      condition: 'contains',
      ifValue: 'swiggy',
      thenField: 'category',
      thenValue: 'food',
    })
    expect(draftToRule(draft, 'r')).toEqual({ rule: original })
    const edited = draftToRule({ ...draft, clause: { ...draft.clause, ifValue: 'blinkit' } }, 'r')
    if ('error' in edited) throw new Error(edited.error)
    expect(edited.rule.when.merchantContains).toEqual(['blinkit', 'zomato'])
    expect(edited.rule.when.accountLast4).toBe('1111')
    expect(edited.rule.when.amountMinPaise).toBe(10000)
    expect(edited.rule.when.senderPrefixes).toEqual(['HDFC', 'SBI'])
    expect(edited.rule.then).toEqual(original.then)
    expect(keptRuleNote(draft)).toMatch(/^Also kept: if /)
    const simple = ruleFrom({
      ifField: 'amount',
      condition: 'less',
      ifValue: '100',
      thenField: 'category',
      thenValue: 'groceries',
    })
    expect(draftToRule(ruleToDraft(simple), simple.id)).toEqual({ rule: simple })
  })

  it('replaces a kept condition on the same field when the operator changes', () => {
    const then = { action: 'label' as const, category: 'food' }
    const rangeRule: SmsRule = {
      id: 'r',
      source: 'user',
      when: { amountLessThanPaise: 100000, amountGreaterThanPaise: 10000, amountMinPaise: 5000 },
      then,
    }
    const range = ruleToDraft(rangeRule)
    const exact = { ...range, clause: { ...range.clause, condition: 'is', ifValue: '50' } }
    expect(keptRuleNote(exact) ?? '').not.toMatch(/amount/)
    expect(draftToRule(exact, 'r')).toEqual({
      rule: { ...rangeRule, when: { amountIsPaise: 5000 } },
    })
    const exactRule: SmsRule = {
      id: 'r',
      source: 'user',
      when: { amountIsPaise: 5000, amountMaxPaise: 9000, direction: 'debit' },
      then,
    }
    const fromExact = ruleToDraft(exactRule)
    const less = { ...fromExact, clause: { ...fromExact.clause, condition: 'less', ifValue: '80' } }
    expect(draftToRule(less, 'r')).toEqual({
      rule: { ...exactRule, when: { amountLessThanPaise: 8000, direction: 'debit' } },
    })
    const wordsRule: SmsRule = {
      id: 'r',
      source: 'user',
      when: { merchantContains: ['swiggy', 'zomato'], direction: 'debit' },
      then,
    }
    const words = ruleToDraft(wordsRule)
    const named = { ...words, clause: { ...words.clause, condition: 'is', ifValue: 'Swiggy' } }
    expect(draftToRule(named, 'r')).toEqual({
      rule: { ...wordsRule, when: { merchantIs: 'Swiggy', direction: 'debit' } },
    })
    const bodyRule: SmsRule = {
      id: 'r',
      source: 'user',
      when: { bodyContains: 'rent', bodyIs: 'rent paid' },
      then,
    }
    const body = ruleToDraft(bodyRule)
    const bodyIs = { ...body, clause: { ...body.clause, condition: 'is', ifValue: 'rent due' } }
    expect(draftToRule(bodyIs, 'r')).toEqual({
      rule: { ...bodyRule, when: { bodyIs: 'rent due' } },
    })
    const merchantIsRule: SmsRule = {
      id: 'r',
      source: 'user',
      when: { merchantIs: 'Swiggy', merchantContains: ['zomato'] },
      then,
    }
    const fromIs = ruleToDraft(merchantIsRule)
    const contains = {
      ...fromIs,
      clause: { ...fromIs.clause, condition: 'contains', ifValue: 'blinkit' },
    }
    // Merchant words are a list: a contains clause still merges with the kept words.
    expect(draftToRule(contains, 'r')).toEqual({
      rule: { ...merchantIsRule, when: { merchantContains: ['blinkit', 'zomato'] } },
    })
  })

  it('does not list a replaced condition while the shown clause is still incomplete', () => {
    const original: SmsRule = {
      id: 'r',
      source: 'user',
      when: { amountLessThanPaise: 50000, amountGreaterThanPaise: 10000, accountLast4: '1111' },
      then: { action: 'label', category: 'food' },
    }
    const draft = ruleToDraft(original)
    // "Other — account ending…" with no digits yet still replaces the stored last 4.
    const account = {
      ...draft,
      clause: { ...draft.clause, ifField: 'account' as const, ifAccountId: '', ifValue: '' },
    }
    expect('error' in draftToRule(account, 'r')).toBe(true)
    expect(keptRuleNote(account) ?? '').not.toContain('1111')
    // A cleared "greater than" amount still replaces the stored lower bound.
    const greater = { ...draft, clause: { ...draft.clause, condition: 'greater', ifValue: '' } }
    expect(keptRuleNote(greater) ?? '').not.toContain('greater than 100')
    expect(keptRuleNote(greater)).toContain('1111')
  })

  it('does not keep or list a preserved field the shown clause now replaces', () => {
    const original: SmsRule = {
      id: 'r',
      source: 'user',
      when: { amountLessThanPaise: 50000, amountGreaterThanPaise: 10000, accountLast4: '1111' },
      then: { action: 'label', category: 'food', label: 'lunch' },
    }
    const draft = ruleToDraft(original)
    expect(keptRuleNote(draft)).toContain('amount greater than 100')
    expect(keptRuleNote(draft)).toContain('label is lunch')
    // Switch the shown amount to "greater than": that bound is now the clause.
    const greater = {
      ...draft,
      clause: { ...draft.clause, condition: 'greater', ifValue: '200' },
    }
    expect(keptRuleNote(greater)).not.toContain('greater than 100')
    expect(draftToRule(greater, 'r')).toEqual({
      rule: { ...original, when: { amountGreaterThanPaise: 20000, accountLast4: '1111' } },
    })
    // Pick an account: the stored last 4 is replaced, not kept beside it.
    const account = {
      ...draft,
      clause: { ...draft.clause, ifField: 'account' as const, ifAccountId: 'acct:1' },
    }
    expect(keptRuleNote(account)).not.toContain('1111')
    const saved = draftToRule(account, 'r')
    if ('error' in saved) throw new Error(saved.error)
    expect(saved.rule.when).toEqual({ amountGreaterThanPaise: 10000, accountId: 'acct:1' })
    // Edit the label on the then side: the kept label is the one being edited.
    const label = {
      ...draft,
      clause: { ...draft.clause, thenField: 'label' as const, thenValue: 'x' },
    }
    expect(keptRuleNote(label)).not.toContain('label is lunch')
    // Ignore drops label fields, so none are listed as kept.
    const ignore = { ...draft, clause: { ...draft.clause, thenField: 'ignore' as const } }
    expect(keptRuleNote(ignore)).not.toContain('label is')
  })

  it('keeps the start and end times when the shown clause changes', () => {
    const original: SmsRule = {
      id: 'r',
      source: 'user',
      when: { merchantIs: 'swiggy' },
      then: { action: 'label', category: 'food' },
      appliesFrom: 1_700_000_000_000,
      appliesUntil: 1_700_000_060_000,
    }
    const draft = ruleToDraft(original)
    expect(draft.appliesFrom).toBe(original.appliesFrom)
    expect(draft.appliesUntil).toBe(original.appliesUntil)
    expect(draftToRule(draft, 'r')).toEqual({ rule: original })
    const edited = draftToRule({ ...draft, clause: { ...draft.clause, ifValue: 'blinkit' } }, 'r')
    expect(edited).toEqual({
      rule: {
        ...original,
        when: { merchantIs: 'blinkit' },
      },
    })
  })

  it('keeps an amount range the builder cannot show, and drops labels when ignoring', () => {
    const original: SmsRule = {
      id: 'r',
      source: 'user',
      when: { amountMinPaise: 10000, amountMaxPaise: 50000 },
      then: { action: 'ignore' },
    }
    const draft = ruleToDraft(original)
    expect(draft.lockIf).toBe(true)
    expect(keptRuleNote(draft)).toBe(
      'These conditions stay: amount at least 100 and amount at most 500',
    )
    const untouched = draftToRule(
      {
        ...draft,
        clause: { ...draft.clause, ifField: 'merchant', condition: 'is', ifValue: 'cafe' },
      },
      'r',
    )
    expect(untouched).toEqual({ rule: original })
    const relabeled = draftToRule(
      { ...draft, clause: { ...draft.clause, thenField: 'category', thenValue: 'food' } },
      'r',
    )
    expect(relabeled).toEqual({
      rule: { ...original, then: { action: 'label', category: 'food' } },
    })

    const labeled: SmsRule = {
      id: 'r',
      source: 'user',
      when: { merchantIs: 'swiggy' },
      then: { action: 'label', category: 'food', label: 'lunch' },
    }
    const labeledDraft = ruleToDraft(labeled)
    expect(
      draftToRule(
        { ...labeledDraft, clause: { ...labeledDraft.clause, thenField: 'ignore', thenValue: '' } },
        'r',
      ),
    ).toEqual({ rule: { ...labeled, then: { action: 'ignore' } } })
  })
})
