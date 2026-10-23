import { describe, expect, it } from 'vitest'
import {
  defaultFilters,
  filtersForHistoryFacet,
  transactionMatchesFilters,
} from './activityFilters'
import {
  monthDetailBackLabel,
  monthDetailEmptyCopy,
  monthDetailUnavailableCopy,
  monthDetailFacetName,
  monthDetailRange,
  monthDetailRows,
  monthDetailTitle,
  type MonthDetailCatalogs,
} from './monthDetail'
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
    createdAt: '2026-10-15T10:00:00.000Z',
    ...partial,
    direction,
    kind: partial.kind ?? (direction === 'credit' ? 'income' : 'spend'),
  }
}

const catalogs: MonthDetailCatalogs = {
  categories: [
    { id: 'cat-food', name: 'Food' },
    { id: 'cat-rent', name: 'Rent' },
  ],
  labels: [{ id: 'lab-trip', name: 'Trip' }],
  accounts: [
    {
      id: 'acct-hdfc',
      name: 'HDFC Bank',
      institution: 'HDFC',
      last4: '1234',
      type: 'bank',
      iconKey: 'hdfc',
    },
    {
      id: 'acct-salary',
      name: 'Salary',
      institution: 'HDFC',
      last4: '1234',
      type: 'bank',
      iconKey: 'hdfc',
    },
  ],
}

const food = tx({
  id: 'food',
  note: 'lunch',
  category: 'Food',
  categoryId: 'cat-food',
  createdAt: '2026-10-02T10:00:00.000Z',
})
const foodLater = tx({
  id: 'food-later',
  note: 'dinner',
  category: 'Food',
  categoryId: 'cat-food',
  ignored: true,
  createdAt: '2026-10-20T10:00:00.000Z',
})
const rent = tx({
  id: 'rent',
  note: 'rent',
  category: 'Rent',
  categoryId: 'cat-rent',
  createdAt: '2026-10-03T10:00:00.000Z',
})
const namedFood = tx({
  id: 'named-only',
  note: 'same name, other id',
  category: 'Food',
  categoryId: 'cat-other',
  createdAt: '2026-10-04T10:00:00.000Z',
})

describe('monthDetailRows', () => {
  const rows = [food, rent, foodLater, namedFood]

  it('keeps the category, including ignored rows, newest first', () => {
    expect(
      monthDetailRows(rows, { kind: 'category', id: 'cat-food' }, catalogs).map(
        (item) => item.id,
      ),
    ).toEqual(['food-later', 'food'])
  })

  it('matches a label id on the row', () => {
    const trip = tx({
      id: 'trip',
      labelIds: ['lab-other', 'lab-trip'],
      labels: ['Other', 'Trip'],
    })
    const plain = tx({ id: 'plain', labelIds: ['lab-other'] })
    expect(
      monthDetailRows([plain, trip], { kind: 'label', id: 'lab-trip' }, catalogs).map(
        (item) => item.id,
      ),
    ).toEqual(['trip'])
  })

  it('matches an account on either side of a transfer, not a stray counterparty', () => {
    const fromHdfc = tx({ id: 'from', accountId: 'acct-hdfc' })
    const toHdfc = tx({
      id: 'to',
      kind: 'transfer',
      accountId: 'acct-salary',
      counterpartyAccountId: 'acct-hdfc',
    })
    const spendElsewhere = tx({
      id: 'spend',
      accountId: 'acct-salary',
      counterpartyAccountId: 'acct-hdfc',
    })
    expect(
      monthDetailRows(
        [spendElsewhere, toHdfc, fromHdfc],
        { kind: 'account', id: 'acct-hdfc' },
        catalogs,
      ).map((item) => item.id),
    ).toEqual(['to', 'from'])
  })

  it('uses the same predicate as Activity and does not mutate the input', () => {
    const facet = { kind: 'category' as const, id: 'cat-food' }
    const filters = filtersForHistoryFacet(defaultFilters(), facet, catalogs)
    const expected = [...rows]
      .filter((item) => transactionMatchesFilters(item, filters, []))
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
    const input = [...rows]
    expect(monthDetailRows(input, facet, catalogs)).toEqual(expected)
    expect(input.map((item) => item.id)).toEqual(rows.map((item) => item.id))
  })

  it('shows nothing when the catalog id is gone', () => {
    expect(
      monthDetailRows(rows, { kind: 'category', id: 'cat-missing' }, catalogs),
    ).toEqual([])
  })

  it('explains a facet that is gone', () => {
    expect(monthDetailUnavailableCopy('category')).toBe("This category isn't available any more.")
    expect(monthDetailUnavailableCopy('account')).toBe("This account isn't available any more.")
  })
})

describe('month detail copy', () => {
  it('names a category and the month', () => {
    const name = monthDetailFacetName(
      { kind: 'category', id: 'cat-food' },
      catalogs,
    )
    expect(name).toBe('Food')
    expect(monthDetailBackLabel('2026-10')).toBe('October 2026')
    expect(monthDetailTitle(name, '2026-10')).toBe('Food · October 2026')
    expect(monthDetailEmptyCopy(name, '2026-10')).toBe(
      'No transactions for Food in October.',
    )
  })

  it('uses the short account name, and a chosen name as-is', () => {
    expect(
      monthDetailFacetName({ kind: 'account', id: 'acct-hdfc' }, catalogs),
    ).toBe('HDFC ••1234')
    expect(
      monthDetailFacetName({ kind: 'account', id: 'acct-salary' }, catalogs),
    ).toBe('Salary')
    expect(
      monthDetailTitle('HDFC ••1234', '2026-10'),
    ).toBe('HDFC ••1234 · October 2026')
  })

  it('falls back when the catalog row is missing or blank', () => {
    expect(
      monthDetailFacetName({ kind: 'label', id: 'lab-missing' }, catalogs),
    ).toBe('Label')
    expect(
      monthDetailFacetName(
        { kind: 'category', id: 'cat-food' },
        {
          ...catalogs,
          categories: [{ id: 'cat-food', name: '   ' }],
        },
      ),
    ).toBe('Category')
    expect(monthDetailEmptyCopy('Label', '2026-10')).toBe(
      'No transactions for Label in October.',
    )
  })

  it('loads the same local month Activity would', () => {
    expect(monthDetailRange('2026-10')).toEqual({
      from: new Date(2026, 9, 1),
      to: new Date(2026, 10, 1),
    })
  })
})
