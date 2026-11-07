import { describe, expect, it } from 'vitest'
import { ruleMatches } from './enrich'
import {
  countPastRuleChanges,
  nextRuleList,
  pastApplyTitle,
  pastOnlyNote,
  planRuleDelete,
  planRuleMove,
  planRuleSave,
  previousRuleAffectsPast,
} from './pastRule'
import type { SmsEnrichmentFacts, SmsRule } from './smsRule'

const facts: SmsEnrichmentFacts = {
  family: null,
  header: null,
  body: 'Rs 500 debited',
  merchant: 'Local Cafe',
  accountLast4: '1111',
  direction: 'debit',
  instrument: 'upi',
  amountPaise: 50000,
  receivedAt: 1_000,
}

function rule(partial: Partial<SmsRule> = {}): SmsRule {
  return {
    id: 'rule',
    source: 'user',
    when: { merchantContains: ['cafe'] },
    then: { action: 'label', category: 'dining out' },
    ...partial,
  }
}

describe('past rule changes', () => {
  const rows = [{ facts }, { facts: { ...facts, merchant: 'Other Shop', receivedAt: 1 } }]

  it('counts rows whose enrichment changes, including ones the old rule matched', () => {
    const before = [rule({ id: 'old', then: { action: 'label', category: 'dining out' } })]
    const after = [rule({ id: 'old', then: { action: 'label', category: 'groceries' } })]
    expect(countPastRuleChanges(before, after, rows)).toBe(1)
    expect(countPastRuleChanges(before, before, rows)).toBe(0)
    expect(countPastRuleChanges([], [], [])).toBe(0)
  })

  it('skips a row an earlier rule already settled the same way', () => {
    const first = rule({ id: 'first', then: { action: 'label', category: 'dining out' } })
    const later = rule({
      id: 'later',
      when: { merchantContains: ['cafe'] },
      then: { action: 'label', category: 'groceries' },
    })
    expect(countPastRuleChanges([first], [first, later], rows)).toBe(0)
  })

  it('names the confirm only when a past row would change', () => {
    expect(pastApplyTitle(0)).toBeNull()
    expect(pastApplyTitle(1)).toBe('Apply to 1 past transaction?')
    expect(pastApplyTitle(4)).toBe('Apply to 4 past transactions?')
  })

  it('keeps the old rule for past texts when an edit is only for new texts', () => {
    const old = rule({ id: 'lunch', appliesFrom: 100, then: { action: 'label', category: 'old' } })
    const draft = rule({ id: 'lunch', then: { action: 'label', category: 'new' } })
    const next = nextRuleList({
      rules: [old],
      editingId: 'lunch',
      draft,
      choice: 'new',
      nowMs: 5_000,
      pastId: 'lunch-past',
    })
    expect(next.map((item) => item.id)).toEqual(['lunch', 'lunch-past'])
    expect(next[0]).toMatchObject({ appliesFrom: 5_000, then: { category: 'new' } })
    expect(next[0]?.appliesUntil).toBeUndefined()
    expect(next[1]).toMatchObject({
      appliesFrom: 100,
      appliesUntil: 5_000,
      then: { category: 'old' },
    })
    const opened = nextRuleList({
      rules: [old],
      editingId: 'lunch',
      draft,
      choice: 'past',
      nowMs: 5_000,
      pastId: 'unused',
    })
    expect(opened).toEqual([{ id: 'lunch', source: 'user', when: draft.when, then: draft.then }])
  })

  it('keeps no past-only copy of a rule that changed no past text', () => {
    const old = rule({ id: 'lunch', when: { merchantContains: ['nowhere'] } })
    const draft = rule({ id: 'lunch' })
    expect(previousRuleAffectsPast([old], 'lunch', rows)).toBe(false)
    expect(previousRuleAffectsPast([rule({ id: 'lunch' })], 'lunch', rows)).toBe(true)
    const next = nextRuleList({
      rules: [old],
      editingId: 'lunch',
      draft,
      choice: 'new',
      nowMs: 5_000,
      pastId: 'lunch-past',
      keepPrevious: false,
    })
    expect(next).toEqual([{ ...draft, appliesFrom: 5_000 }])
  })

  it('does not count a past row whose changed field the person set by hand', () => {
    const after = [rule({ then: { action: 'label', category: 'groceries', accountId: 'acct' } })]
    expect(countPastRuleChanges([], after, [{ facts }])).toBe(1)
    const pinned = {
      facts,
      overrides: { categoryId: 'mine' },
      accountPinned: true,
    }
    expect(countPastRuleChanges([], after, [pinned])).toBe(0)
    const labels = [rule({ then: { action: 'label', label: 'lunch' } })]
    expect(countPastRuleChanges([], labels, [{ facts, labelsPinned: true }])).toBe(0)
    expect(countPastRuleChanges([], labels, [{ facts }])).toBe(1)
  })

  it('does not count a row whose purpose or ignore the person set, for an ignore or transfer rule', () => {
    const pinned = {
      facts: { ...facts, kind: 'spend' as const },
      overrides: { kind: 'spend' as const, ignored: false },
    }
    expect(countPastRuleChanges([], [rule({ then: { action: 'ignore' } })], [pinned])).toBe(0)
    expect(countPastRuleChanges([], [rule({ then: { action: 'transfer' } })], [pinned])).toBe(0)
    // Without the person's choice, both rules change the row.
    const open = { facts: { ...facts, kind: 'spend' as const } }
    expect(countPastRuleChanges([], [rule({ then: { action: 'ignore' } })], [open])).toBe(1)
    expect(countPastRuleChanges([], [rule({ then: { action: 'transfer' } })], [open])).toBe(1)
  })

  it('does not count a transfer rule on a row that is already a transfer or still in review', () => {
    const transfer = rule({ then: { action: 'transfer' } })
    expect(
      countPastRuleChanges([], [transfer], [{ facts: { ...facts, kind: 'transfer' as const } }]),
    ).toBe(0)
    expect(
      countPastRuleChanges([], [transfer], [{ facts: { ...facts, kind: 'unknown' as const } }]),
    ).toBe(0)
  })

  it('does not count an account rule that names the account the row is already on', () => {
    const toOwn = [rule({ then: { action: 'label', accountId: 'own' } })]
    expect(countPastRuleChanges([], toOwn, [{ facts: { ...facts, accountId: 'own' } }])).toBe(0)
    expect(countPastRuleChanges([], toOwn, [{ facts: { ...facts, accountId: 'other' } }])).toBe(1)
  })

  it('reads a past row with its remembered merchant choices', () => {
    const transfer = [rule({ then: { action: 'transfer' } })]
    const spendFacts = { ...facts, kind: 'spend' as const }
    const remembered = { key: 'raw:LOCAL CAFE', kind: 'transfer' as const }
    expect(countPastRuleChanges([], transfer, [{ facts: spendFacts, remembered }])).toBe(0)
    expect(countPastRuleChanges([], transfer, [{ facts: spendFacts }])).toBe(1)
  })

  it('edits a review rule in place without a past-only copy', () => {
    const review = rule({ id: 'r', then: { action: 'review' }, appliesFrom: 500 })
    const toReview = nextRuleList({
      rules: [review],
      editingId: 'r',
      draft: rule({ id: 'r', when: { merchantContains: ['shop'] }, then: { action: 'review' } }),
      choice: 'new',
      nowMs: 9_000,
      pastId: 'past',
    })
    expect(toReview).toEqual([
      {
        id: 'r',
        source: 'user',
        when: { merchantContains: ['shop'] },
        then: { action: 'review' },
        appliesFrom: 500,
      },
    ])
    const toCategory = nextRuleList({
      rules: [review],
      editingId: 'r',
      draft: rule({ id: 'r' }),
      choice: 'new',
      nowMs: 9_000,
      pastId: 'past',
    })
    expect(toCategory).toEqual([{ ...rule({ id: 'r' }), appliesFrom: 9_000 }])
  })

  it('matches a text only inside the rule window', () => {
    const later = rule({ appliesFrom: 1_000, appliesUntil: 2_000, when: { direction: 'debit' } })
    expect(ruleMatches(later, { ...facts, receivedAt: 999 })).toBeNull()
    expect(ruleMatches(later, { ...facts, receivedAt: 1_000 })).not.toBeNull()
    expect(ruleMatches(later, { ...facts, receivedAt: 1_999 })).not.toBeNull()
    expect(ruleMatches(later, { ...facts, receivedAt: 2_000 })).toBeNull()
    expect(ruleMatches(later, { ...facts, receivedAt: null })).toBeNull()
    expect(ruleMatches(rule({ when: { direction: 'debit' } }), facts)).not.toBeNull()
    const ms = Date.parse('2026-10-06T05:00:00Z')
    expect(pastOnlyNote({ appliesUntil: ms })).toBe(
      `Before ${new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`,
    )
    expect(pastOnlyNote({})).toBeNull()
  })

  describe('saving an edit', () => {
    const cafe = { facts }
    const elsewhere = { facts: { ...facts, merchant: 'Other Shop' } }
    const plan = (rules: SmsRule[], draft: SmsRule, rows = [cafe]) =>
      planRuleSave({ rules, editingId: draft.id, draft, rows, nowMs: 5_000, pastId: 'p' })

    it('keeps no past-only copy when a rule that changed nothing becomes a review rule', () => {
      const label = rule({ id: 'r', when: { merchantContains: ['nowhere'] } })
      const toReview = { ...label, then: { action: 'review' as const } }
      expect(plan([label], toReview)).toEqual({
        type: 'review',
        rules: [{ ...toReview, appliesFrom: 5_000 }],
      })
      // One that did change a past text keeps it for those texts.
      const live = rule({ id: 'r' })
      const liveToReview = { ...live, then: { action: 'review' as const } }
      expect(plan([live], liveToReview)).toEqual({
        type: 'review',
        rules: [
          { ...liveToReview, appliesFrom: 5_000 },
          { ...live, id: 'p', appliesUntil: 5_000 },
        ],
      })
    })

    it('drops the review start when a review rule becomes one that changes no past text', () => {
      const review = rule({ id: 'r', then: { action: 'review' }, appliesFrom: 500 })
      const toLabel = { ...review, then: { action: 'label' as const, category: 'dining out' } }
      const saved = plan([review], toLabel, [elsewhere])
      expect(saved).toEqual({ type: 'save', rules: [rule({ id: 'r' })] })
    })

    it('keeps the window of a rule edited without changing any past text', () => {
      const pastOnly = rule({ id: 'r', appliesUntil: 2_000 })
      const renamed = { ...pastOnly, when: { merchantContains: ['cafe', 'coffee'] } }
      expect(plan([pastOnly], renamed)).toEqual({ type: 'save', rules: [renamed] })
    })

    it('asks when the edit changes a past text', () => {
      const old = rule({ id: 'r' })
      const next = { ...old, then: { action: 'label' as const, category: 'groceries' } }
      expect(plan([old], next)).toEqual({
        type: 'ask',
        title: 'Apply to 1 past transaction?',
        past: [next],
        onlyNew: [
          { ...next, appliesFrom: 5_000 },
          { ...old, id: 'p', appliesUntil: 5_000 },
        ],
      })
    })
  })

  describe('moving or deleting a rule', () => {
    const cafe = { facts }
    const elsewhere = { facts: { ...facts, merchant: 'Other Shop' } }
    const dining = rule({ id: 'dining' })
    const groceries = rule({ id: 'groceries', then: { action: 'label', category: 'groceries' } })
    const other = rule({ id: 'other', when: { merchantContains: ['nowhere'] } })

    it('asks before a move that changes which rule wins a past text', () => {
      expect(
        planRuleMove({ rules: [dining, groceries], index: 1, delta: -1, rows: [cafe] }),
      ).toEqual({
        type: 'ask',
        title: 'Change 1 past transaction?',
        rules: [groceries, dining],
      })
    })

    it('saves a move that changes no past text', () => {
      expect(
        planRuleMove({ rules: [dining, other], index: 0, delta: 1, rows: [cafe, elsewhere] }),
      ).toEqual({ type: 'save', rules: [other, dining] })
    })

    it('does nothing for a move off either end', () => {
      expect(planRuleMove({ rules: [dining], index: 0, delta: -1, rows: [cafe] })).toBeNull()
      expect(planRuleMove({ rules: [dining], index: 0, delta: 1, rows: [cafe] })).toBeNull()
    })

    it('asks before a delete that changes a past text, offering to keep it for past texts', () => {
      expect(
        planRuleDelete({ rules: [dining, groceries], id: 'dining', rows: [cafe], nowMs: 5_000 }),
      ).toEqual({
        type: 'ask',
        title: 'Change 1 past transaction?',
        rules: [groceries],
        onlyNew: [{ ...dining, appliesUntil: 5_000 }, groceries],
      })
    })

    it('saves a delete that changes no past text', () => {
      expect(
        planRuleDelete({ rules: [dining, other], id: 'other', rows: [cafe], nowMs: 5_000 }),
      ).toEqual({ type: 'save', rules: [dining] })
    })

    it('offers no only-new choice for a rule that already stopped matching new texts', () => {
      const pastOnly = { ...dining, appliesUntil: 2_000 }
      expect(
        planRuleDelete({ rules: [pastOnly], id: 'dining', rows: [cafe], nowMs: 5_000 }),
      ).toEqual({ type: 'ask', title: 'Change 1 past transaction?', rules: [] })
    })
  })
})
