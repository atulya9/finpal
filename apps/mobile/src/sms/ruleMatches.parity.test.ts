import { describe, expect, it } from 'vitest'
import { accountConditionMatches, type RuleAccountRef } from './accountRule'
import { merchantHit, merchantTokens, type MerchantHit } from './merchantIdentity'
import { ruleMatches } from './enrich'
import { senderMatchesPrefix, type SenderClass } from './sender'
import type { SmsEnrichmentFacts, SmsRule, SmsRuleWhen } from './smsRule'

/**
 * Matcher from before SMS conditions shared Filter facets.
 * Kept inline so a drift in `ruleMatches` fails even if both copies are "updated".
 */
function legacyRuleMatches(
  rule: SmsRule,
  facts: SmsEnrichmentFacts,
  accounts: readonly RuleAccountRef[] = [],
): MerchantHit | null {
  function specificity(when: SmsRuleWhen): number {
    let count = 0
    if (when.senderPrefixes && when.senderPrefixes.length > 0) count += 1
    if (when.merchantContains && when.merchantContains.length > 0) count += 1
    if (when.merchantIs?.trim()) count += 1
    if (when.accountLast4) count += 1
    if (when.accountId?.trim()) count += 1
    if (when.direction) count += 1
    if (when.instrument) count += 1
    if (when.amountMinPaise != null) count += 1
    if (when.amountMaxPaise != null) count += 1
    if (when.amountLessThanPaise != null) count += 1
    if (when.amountGreaterThanPaise != null) count += 1
    if (when.amountIsPaise != null) count += 1
    if (when.bodyContains && when.bodyContains.trim()) count += 1
    if (when.bodyIs?.trim()) count += 1
    return count
  }

  function senderHit(row: SmsEnrichmentFacts, prefixes: readonly string[] | undefined): boolean {
    if (!prefixes || prefixes.length === 0) return true
    const sender: SenderClass = {
      trust: 'bank',
      iconKey: null,
      header: row.header,
      family: row.family,
    }
    return prefixes.some((prefix) => senderMatchesPrefix(sender, prefix))
  }

  if (specificity(rule.when) === 0) return null
  const when = rule.when
  if (!senderHit(facts, when.senderPrefixes)) return null
  const merchant = merchantHit(facts.merchant, when.merchantContains)
  if (when.merchantContains && when.merchantContains.length > 0 && !merchant.matched) return null
  if (when.merchantIs?.trim()) {
    const wanted = merchantTokens(when.merchantIs).join(' ')
    const got = merchantTokens(facts.merchant ?? '').join(' ')
    if (!wanted || got !== wanted) return null
  }
  if (when.accountLast4) {
    const wanted = when.accountLast4.replace(/\D/g, '')
    const got = facts.accountLast4?.replace(/\D/g, '') ?? ''
    if (!wanted || got !== wanted) return null
  }
  if (when.accountId?.trim() && !accountConditionMatches(when.accountId, facts, accounts)) {
    return null
  }
  if (when.direction && facts.direction !== when.direction) return null
  if (when.instrument && facts.instrument !== when.instrument) return null
  if (
    when.amountMinPaise != null ||
    when.amountMaxPaise != null ||
    when.amountLessThanPaise != null ||
    when.amountGreaterThanPaise != null ||
    when.amountIsPaise != null
  ) {
    if (facts.amountPaise == null) return null
    if (when.amountMinPaise != null && facts.amountPaise < when.amountMinPaise) return null
    if (when.amountMaxPaise != null && facts.amountPaise > when.amountMaxPaise) return null
    if (when.amountLessThanPaise != null && facts.amountPaise >= when.amountLessThanPaise)
      return null
    if (when.amountGreaterThanPaise != null && facts.amountPaise <= when.amountGreaterThanPaise)
      return null
    if (when.amountIsPaise != null && facts.amountPaise !== when.amountIsPaise) return null
  }
  if (when.bodyContains && when.bodyContains.trim()) {
    if (!facts.body.toLowerCase().includes(when.bodyContains.trim().toLowerCase())) return null
  }
  if (when.bodyIs?.trim()) {
    if (facts.body.trim().toLowerCase() !== when.bodyIs.trim().toLowerCase()) return null
  }
  return merchant
}

const base: SmsEnrichmentFacts = {
  family: 'HDFC',
  header: 'HDFCBK',
  body: 'Rs 500 debited at Swiggy',
  merchant: 'Swiggy Pvt Ltd',
  accountLast4: '1234',
  direction: 'debit',
  instrument: 'upi',
  amountPaise: 50000,
  kind: 'spend',
}

function facts(partial: Partial<SmsEnrichmentFacts> = {}): SmsEnrichmentFacts {
  return { ...base, ...partial }
}

function rule(when: SmsRuleWhen): SmsRule {
  return { id: 'rule', source: 'user', when, then: { action: 'ignore' } }
}

const amount = 50000

const cases: {
  name: string
  when: SmsRuleWhen
  facts?: Partial<SmsEnrichmentFacts>
  accounts?: readonly RuleAccountRef[]
}[] = [
  { name: 'no conditions', when: {} },
  { name: 'empty merchant list', when: { merchantContains: [] } },
  { name: 'empty sender list', when: { senderPrefixes: [] } },
  { name: 'blank merchant is', when: { merchantIs: '   ' } },
  { name: 'blank body', when: { bodyContains: '   ', bodyIs: ' ' } },
  { name: 'sender family', when: { senderPrefixes: ['hdfc'] } },
  { name: 'sender header', when: { senderPrefixes: ['HDFCBK'] } },
  { name: 'sender miss', when: { senderPrefixes: ['SBI'] } },
  { name: 'any sender prefix', when: { senderPrefixes: ['SBI', 'hdfc'] } },
  {
    name: 'blank sender prefix fails the rule',
    when: { senderPrefixes: [' '], direction: 'debit' },
  },
  {
    name: 'empty sender prefix fails the rule',
    when: { senderPrefixes: [''], direction: 'debit' },
  },
  { name: 'merchant word', when: { merchantContains: ['swiggy'] } },
  {
    name: 'merchant word is not a substring',
    when: { merchantContains: ['ola'] },
    facts: { merchant: 'SOLAR POWER' },
  },
  {
    name: 'merchant phrase',
    when: { merchantContains: ['solar'] },
    facts: { merchant: 'SOLAR POWER' },
  },
  {
    name: 'merchant phrase order',
    when: { merchantContains: ['power solar'] },
    facts: { merchant: 'SOLAR POWER' },
  },
  { name: 'vpa handle', when: { merchantContains: ['swiggy'] }, facts: { merchant: 'swiggy@ybl' } },
  {
    name: 'vpa prefix is not enough',
    when: { merchantContains: ['swig'] },
    facts: { merchant: 'swiggy@ybl' },
  },
  {
    name: 'longer merchant fragment',
    when: { merchantContains: ['retail', 'innovative retail'] },
    facts: { merchant: 'Innovative Retail Pvt Ltd' },
  },
  { name: 'merchant is, ignoring the legal suffix', when: { merchantIs: 'swiggy' } },
  { name: 'merchant is misses a different name', when: { merchantIs: 'swiggy india' } },
  {
    name: 'merchant is misses a missing payee',
    when: { merchantIs: 'swiggy' },
    facts: { merchant: null },
  },
  { name: 'blank merchant is does not constrain', when: { merchantIs: '   ', direction: 'debit' } },
  { name: 'account last 4', when: { accountLast4: '12 34' }, facts: { accountLast4: 'XXXX1234' } },
  { name: 'account last 4 miss', when: { accountLast4: '1235' } },
  { name: 'account missing', when: { accountLast4: '1234' }, facts: { accountLast4: null } },
  {
    name: 'account with no digits never matches',
    when: { accountLast4: 'abc', direction: 'debit' },
  },
  { name: 'whitespace account never matches', when: { accountLast4: '  ', direction: 'debit' } },
  { name: 'debit', when: { direction: 'debit' } },
  {
    name: 'debit misses credit',
    when: { direction: 'debit' },
    facts: { direction: 'credit', kind: 'spend' },
  },
  {
    name: 'debit misses a text with no direction',
    when: { direction: 'debit' },
    facts: { direction: null },
  },
  {
    name: 'credit',
    when: { direction: 'credit' },
    facts: { direction: 'credit', kind: 'unknown' },
  },
  {
    name: 'debit matches money out even when the kind is transfer',
    when: { direction: 'debit' },
    facts: { kind: 'transfer' },
  },
  { name: 'instrument', when: { instrument: 'upi' } },
  { name: 'instrument miss', when: { instrument: 'card' } },
  {
    name: 'instrument misses when the text has none',
    when: { instrument: 'upi' },
    facts: { instrument: null },
  },
  { name: 'min inclusive', when: { amountMinPaise: amount } },
  {
    name: 'min rejects below',
    when: { amountMinPaise: amount },
    facts: { amountPaise: amount - 1 },
  },
  { name: 'max inclusive', when: { amountMaxPaise: amount } },
  {
    name: 'max rejects above',
    when: { amountMaxPaise: amount },
    facts: { amountPaise: amount + 1 },
  },
  { name: 'less rejects equal', when: { amountLessThanPaise: amount } },
  {
    name: 'less allows below',
    when: { amountLessThanPaise: amount },
    facts: { amountPaise: amount - 1 },
  },
  { name: 'greater rejects equal', when: { amountGreaterThanPaise: amount } },
  {
    name: 'greater allows above',
    when: { amountGreaterThanPaise: amount },
    facts: { amountPaise: amount + 1 },
  },
  { name: 'is equal', when: { amountIsPaise: amount } },
  { name: 'is rejects other', when: { amountIsPaise: amount }, facts: { amountPaise: 1 } },
  { name: 'amount missing on the text', when: { amountMinPaise: 1 }, facts: { amountPaise: null } },
  { name: 'zero minimum allows zero', when: { amountMinPaise: 0 }, facts: { amountPaise: 0 } },
  {
    name: 'no amount condition allows a missing amount',
    when: { direction: 'debit' },
    facts: { amountPaise: null },
  },
  {
    name: 'all amount bounds',
    when: {
      amountMinPaise: 100,
      amountMaxPaise: 100000,
      amountLessThanPaise: 100000,
      amountGreaterThanPaise: 100,
      amountIsPaise: amount,
    },
  },
  { name: 'one amount bound fails', when: { amountMinPaise: 100, amountIsPaise: 1 } },
  { name: 'body contains, case insensitive', when: { bodyContains: '  DEBITED  ' } },
  { name: 'body contains miss', when: { bodyContains: 'credited' } },
  {
    name: 'blank body does not constrain',
    when: { bodyContains: '   ', bodyIs: '  ', direction: 'debit' },
  },
  { name: 'body is, trimmed', when: { bodyIs: '  rs 500 debited at swiggy  ' } },
  { name: 'body is miss', when: { bodyIs: 'debited' } },
  {
    name: 'every facet',
    when: {
      senderPrefixes: ['HDFC'],
      merchantContains: ['swiggy'],
      merchantIs: 'swiggy',
      accountLast4: '1234',
      direction: 'debit',
      instrument: 'upi',
      amountMinPaise: 100,
      amountMaxPaise: 100000,
      amountLessThanPaise: 100000,
      amountGreaterThanPaise: 100,
      amountIsPaise: amount,
      bodyContains: 'debited',
      bodyIs: 'Rs 500 debited at Swiggy',
    },
  },
  {
    name: 'one facet of many fails',
    when: {
      senderPrefixes: ['HDFC'],
      merchantContains: ['swiggy'],
      direction: 'credit',
      instrument: 'upi',
    },
  },
  {
    name: 'saved account id',
    when: { accountId: 'acct:1' },
    facts: { accountId: 'acct:1' },
    accounts: [{ id: 'acct:1', last4: '1234', iconKey: 'hdfc', type: 'bank' }],
  },
  {
    name: 'saved account id miss',
    when: { accountId: 'acct:1' },
    facts: { accountId: 'acct:2', accountLast4: '1234' },
    accounts: [{ id: 'acct:1', last4: '1234', iconKey: 'hdfc', type: 'bank' }],
  },
  {
    name: 'saved account last 4 before linking',
    when: { accountId: 'acct:1' },
    facts: { accountLast4: '1234', accountIconKey: 'hdfc', creditCard: false },
    accounts: [{ id: 'acct:1', last4: '1234', iconKey: 'hdfc', type: 'bank' }],
  },
  {
    name: 'account without last 4 matches only by id',
    when: { accountId: 'wallet' },
    facts: { accountId: 'wallet' },
    accounts: [{ id: 'wallet', last4: null, type: 'wallet' }],
  },
  {
    name: 'account without last 4 misses a suffix',
    when: { accountId: 'wallet' },
    facts: { accountLast4: '1234' },
    accounts: [{ id: 'wallet', last4: null, type: 'wallet' }],
  },
  {
    name: 'last 4 does not cross banks',
    when: { accountId: 'icici' },
    facts: { accountLast4: '1234', accountIconKey: 'hdfc', creditCard: false },
    accounts: [{ id: 'icici', last4: '1234', iconKey: 'icici', type: 'bank' }],
  },
]

describe('ruleMatches parity', () => {
  it.each(cases)('$name', ({ when, facts: partial, accounts }) => {
    const row = facts(partial)
    expect(ruleMatches(rule(when), row, accounts)).toEqual(
      legacyRuleMatches(rule(when), row, accounts),
    )
  })

  it('covers both hits and misses', () => {
    const hits = cases.filter(
      ({ when, facts: partial }) => legacyRuleMatches(rule(when), facts(partial)) != null,
    )
    expect(hits.length).toBeGreaterThanOrEqual(5)
    expect(cases.length - hits.length).toBeGreaterThanOrEqual(5)
  })

  it('still rejects an unnormalized direction', () => {
    const when = { direction: 'sideways', bodyContains: 'paid' } as unknown as SmsRuleWhen
    const row = facts({ body: 'paid rs 100' })
    expect(ruleMatches(rule(when), row)).toBeNull()
    expect(legacyRuleMatches(rule(when), row)).toBeNull()
  })

  it('returns the merchant hit, including its length', () => {
    const row = facts({ merchant: 'Innovative Retail Pvt Ltd' })
    const when = { merchantContains: ['innovative retail'] }
    const length = merchantTokens('innovative retail').join(' ').length
    expect(ruleMatches(rule(when), row)).toEqual({ matched: true, length })
    expect(legacyRuleMatches(rule(when), row)).toEqual({ matched: true, length })
  })

  it('never matches a rule with no conditions', () => {
    expect(ruleMatches(rule({}), facts())).toBeNull()
    expect(
      legacyRuleMatches(rule({ merchantContains: [], senderPrefixes: [] }), facts()),
    ).toBeNull()
  })
})
