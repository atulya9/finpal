import { describe, expect, it } from 'vitest'
import { activityTotals, totalsCaption } from './activityTotals'
import { transactionMatchesSearch } from './activitySearch'
import type { ManualTransaction } from './types'

function tx(partial: Partial<ManualTransaction>): ManualTransaction {
  const direction = partial.direction ?? 'debit'
  return {
    id: 't1',
    amountPaise: 200_00,
    note: '',
    category: '',
    categoryId: null,
    categoryEmoji: null,
    labels: [],
    labelIds: [],
    accountId: null,
    accountName: '',
    accountInstitution: null,
    accountIconKey: null,
    accountLast4: null,
    accountType: null,
    counterpartyAccountId: null,
    counterpartyAccountName: '',
    counterpartyAccountInstitution: null,
    counterpartyAccountIconKey: null,
    counterpartyAccountLast4: null,
    counterpartyAccountType: null,
    ignored: false,
    smsTexts: [],
    createdAt: '2026-08-15T10:00:00.000Z',
    ...partial,
    direction,
    kind: partial.kind ?? (direction === 'credit' ? 'income' : 'spend'),
  }
}

const coffee = tx({
  id: 'coffee',
  note: 'coffee run',
  category: 'Food',
  categoryId: 'cat-food',
  amountPaise: 50_000,
  direction: 'debit',
})

const groceries = tx({
  id: 'groceries',
  note: 'bigbasket weekly',
  category: 'Food',
  categoryId: 'cat-food',
  amountPaise: 2_500_00,
  direction: 'debit',
})

const salary = tx({
  id: 'salary',
  note: 'salary',
  category: '',
  amountPaise: 5_00_000,
  direction: 'credit',
})

const move = tx({
  id: 'move',
  note: 'to groww',
  category: '',
  amountPaise: 1_00_000,
  kind: 'transfer',
  accountId: 'a1',
  accountName: 'Salary',
  counterpartyAccountId: 'a2',
  counterpartyAccountName: 'Groww',
})

const pendingSms = tx({
  id: 'pending',
  note: 'debit 120 HDFC',
  category: '',
  amountPaise: 12_000,
  confirmed: false,
})

const muted = tx({
  id: 'muted',
  note: 'the shelf',
  category: '',
  amountPaise: 300_00,
  ignored: true,
})

describe('activityTotals', () => {
  it('is all zeros for no rows', () => {
    expect(activityTotals([])).toEqual({
      spend: 0,
      income: 0,
      net: 0,
      transferred: 0,
    })
  })

  it('sums spend, income, and net from the rows passed in', () => {
    expect(activityTotals([coffee, groceries, salary])).toEqual({
      spend: 3_00_000,
      income: 5_00_000,
      net: 2_00_000,
      transferred: 0,
    })
  })

  it('tracks transfers beside the net, never inside it', () => {
    expect(activityTotals([coffee, salary, move])).toEqual({
      spend: 50_000,
      income: 5_00_000,
      net: 4_50_000,
      transferred: 1_00_000,
    })
  })

  it('drops review and ignored rows wherever they are in the list', () => {
    expect(
      activityTotals([coffee, pendingSms, muted, groceries]),
    ).toEqual({
      spend: 2_500_00 + 50_000,
      income: 0,
      net: -3_00_000,
      transferred: 0,
    })
  })

  it('totals the filters-and-search subset the screen hands it', () => {
    const rows = [coffee, groceries, salary, move, pendingSms, muted]
    // The Food facet, then the search that the still-empty list report uses.
    const narrowed = rows.filter(
      (row) =>
        row.categoryId === 'cat-food' &&
        transactionMatchesSearch(row, 'coffee') &&
        !row.ignored &&
        row.confirmed !== false,
    )
    expect(activityTotals(narrowed)).toEqual({
      spend: 50_000,
      income: 0,
      net: -50_000,
      transferred: 0,
    })
  })
})

describe('totalsCaption', () => {
  it('is null when nothing narrows the totals', () => {
    expect(totalsCaption({ facetNames: [], query: '' })).toBeNull()
    expect(totalsCaption({ facetNames: [], query: '   ' })).toBeNull()
  })

  it('names a single facet', () => {
    expect(totalsCaption({ facetNames: ['Food'], query: '' })).toBe('Food')
  })

  it('joins two facets with a middot', () => {
    expect(
      totalsCaption({ facetNames: ['Food', 'HDFC'], query: '' }),
    ).toBe('Food · HDFC')
  })

  it('collapses names past the first into "+ N more"', () => {
    expect(
      totalsCaption(
        { facetNames: ['Food', 'HDFC', 'Groceries'], query: '' },
      ),
    ).toBe('Food + 2 more')
    expect(
      totalsCaption(
        { facetNames: ['Food', 'HDFC', 'Groceries', 'Transfers'], query: '' },
      ),
    ).toBe('Food + 3 more')
  })

  it('skips empty facet names from the catalogs', () => {
    expect(
      totalsCaption({ facetNames: ['Food', ''], query: '' }),
    ).toBe('Food')
  })

  it('shows only the search when no facet narrows', () => {
    expect(totalsCaption({ facetNames: [], query: 'swiggy' })).toBe(
      'Search “swiggy”',
    )
    expect(totalsCaption({ facetNames: [], query: '  tea  ' })).toBe(
      'Search “tea”',
    )
  })

  it('combines facets and search', () => {
    expect(
      totalsCaption(
        { facetNames: ['Food', 'HDFC', 'Groceries'], query: 'x' },
      ),
    ).toBe('Food + 2 more · Search “x”')
    expect(totalsCaption({ facetNames: ['Food'], query: 'swiggy' })).toBe(
      'Food · Search “swiggy”',
    )
  })
})

describe('totalsCaption fallbacks', () => {
  it('dedupes repeated facet names', () => {
    expect(totalsCaption({ facetNames: ['Food', 'Food'], query: '' })).toBe('Food')
  })

  it('says Filtered when a facet is active but no name resolved', () => {
    expect(totalsCaption({ facetNames: [], query: '', filtered: true })).toBe('Filtered')
    expect(totalsCaption({ facetNames: [], query: 'x', filtered: true })).toBe('Filtered · Search “x”')
  })
})
