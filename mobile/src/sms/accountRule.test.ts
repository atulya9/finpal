import { describe, expect, it } from 'vitest'
import {
  accountConditionMatches,
  linkedAccountId,
  ruleAppliesAt,
  rulesEffectiveAt,
} from './accountRule'
import type { SmsEnrichmentFacts, SmsRule } from './smsRule'

const facts: SmsEnrichmentFacts = {
  family: 'HDFC',
  header: 'HDFCBK',
  body: '',
  merchant: null,
  accountLast4: '1234',
  accountIconKey: 'hdfc',
  creditCard: false,
  direction: 'debit',
  instrument: 'upi',
  amountPaise: 100,
}

const bank = { id: 'hdfc', last4: '1234', iconKey: 'hdfc' as const, type: 'bank' as const }

describe('account conditions', () => {
  it('matches the account a text was booked on', () => {
    expect(accountConditionMatches('hdfc', { ...facts, accountId: 'hdfc' }, [bank])).toBe(true)
    expect(accountConditionMatches('other', { ...facts, accountId: 'hdfc' }, [bank])).toBe(false)
  })

  it('matches the account last 4 before the text is linked', () => {
    expect(accountConditionMatches('hdfc', facts, [bank])).toBe(true)
    expect(
      accountConditionMatches('hdfc', { ...facts, accountLast4: '234', accountIconKey: null }, [
        bank,
      ]),
    ).toBe(true)
  })

  it('does not cross a bank or a card that shares those digits', () => {
    const icici = { id: 'icici', last4: '1234', iconKey: 'icici' as const, type: 'bank' as const }
    expect(accountConditionMatches('icici', facts, [icici])).toBe(false)
    const card = { ...bank, id: 'card', type: 'credit_card' as const }
    expect(accountConditionMatches('card', { ...facts, creditCard: false }, [card])).toBe(false)
  })

  it('without a resolved account, matches only the account linking finds', () => {
    // Same digits on an unmarked account: the text links to the HDFC one, so not this.
    const unmarked = { id: 'cash', last4: '1234', iconKey: null, type: 'other' as const }
    expect(accountConditionMatches('cash', facts, [bank, unmarked])).toBe(false)
    expect(accountConditionMatches('hdfc', facts, [bank, unmarked])).toBe(true)
    // A deleted account never matches, even on its last 4.
    const deleted = { ...bank, archivedAt: '2026-10-01' }
    expect(accountConditionMatches('hdfc', facts, [deleted])).toBe(false)
  })

  it('does not match on a loose last 4 the linker rejects', () => {
    // An "other" account is not where a bank text links, even as the only one with those digits.
    const other = { id: 'misc', last4: '1234', iconKey: null, type: 'other' as const }
    expect(linkedAccountId(facts, [other])).toBeNull()
    expect(accountConditionMatches('misc', facts, [other])).toBe(false)
    // Two unmarked accounts end in those digits: the text belongs to neither yet.
    const first = { id: 'first', last4: '1234', iconKey: null, type: 'bank' as const }
    const second = { id: 'second', last4: '1234', iconKey: null, type: 'bank' as const }
    const unmarked = { ...facts, accountIconKey: null }
    expect(linkedAccountId(unmarked, [first, second])).toBeNull()
    expect(accountConditionMatches('first', unmarked, [first, second])).toBe(false)
    expect(accountConditionMatches('second', unmarked, [first, second])).toBe(false)
  })

  it('does not match a deleted account the text was booked on', () => {
    const gone = { ...bank, id: 'gone', archivedAt: '2026-10-01' }
    expect(accountConditionMatches('gone', { ...facts, accountId: 'gone' }, [gone])).toBe(false)
    // With no account list, the caller's resolved id is all there is.
    expect(accountConditionMatches('gone', { ...facts, accountId: 'gone' })).toBe(true)
  })

  it('matches an account with no last 4 only by id', () => {
    const wallet = { id: 'wallet', last4: null, type: 'wallet' as const }
    expect(accountConditionMatches('wallet', { ...facts, accountId: 'wallet' }, [wallet])).toBe(
      true,
    )
    expect(accountConditionMatches('wallet', facts, [wallet])).toBe(false)
  })

  it('follows a merged account id', () => {
    const retired = {
      id: 'old',
      last4: '1234',
      iconKey: 'hdfc' as const,
      type: 'bank' as const,
      mergedIntoId: 'hdfc',
    }
    expect(accountConditionMatches('hdfc', { ...facts, accountId: 'old' }, [retired, bank])).toBe(
      true,
    )
  })

  it('links from the last 4 and ignores an account a rule already assigned', () => {
    const salary = { id: 'salary', last4: '9999', iconKey: 'sbi' as const, type: 'bank' as const }
    expect(linkedAccountId({ ...facts, accountId: 'salary' }, [bank, salary])).toBe('hdfc')
    expect(linkedAccountId(facts, [salary])).toBeNull()
  })

  it('does not link a text to a deleted account, nor let it hide a live one', () => {
    const deleted = { ...bank, id: 'gone', archivedAt: '2026-10-01' }
    expect(linkedAccountId(facts, [deleted])).toBeNull()
    expect(linkedAccountId(facts, [deleted, bank])).toBe('hdfc')
    expect(accountConditionMatches('hdfc', facts, [deleted, bank])).toBe(true)
    // A merged alias still links, to its keeper.
    const alias = { ...bank, id: 'old', mergedIntoId: 'keeper' }
    const keeper = { id: 'keeper', last4: null, type: 'bank' as const }
    expect(linkedAccountId(facts, [alias, keeper])).toBe('keeper')
    expect(accountConditionMatches('keeper', facts, [alias, keeper])).toBe(true)
  })

  it('keeps rules with no window and drops the rest', () => {
    const open = { appliesFrom: undefined, appliesUntil: undefined }
    const later = { appliesFrom: 500 }
    const ended = { appliesUntil: 200 }
    expect(ruleAppliesAt(open, null)).toBe(true)
    expect(ruleAppliesAt(later, 500)).toBe(true)
    expect(ruleAppliesAt(later, 499)).toBe(false)
    expect(ruleAppliesAt(ended, 199)).toBe(true)
    expect(ruleAppliesAt(ended, 200)).toBe(false)
    const rules = [open, later, ended] as Pick<SmsRule, 'appliesFrom' | 'appliesUntil'>[]
    expect(rulesEffectiveAt(rules, 100)).toEqual([open, ended])
    expect(rulesEffectiveAt(rules, 500)).toEqual([open, later])
    const onlyOpen = [open]
    expect(rulesEffectiveAt(onlyOpen, 100)).toBe(onlyOpen)
  })
})
