import { describe, expect, it } from 'vitest'
import { defaultFilters, type ActivityFilters } from './activityFilters'
import { FILTER_VERSION, UNCATEGORIZED_ID, type Filter } from './filter'
import {
  canSaveAsList,
  cleanListName,
  filtersForList,
  listFilterFromActivity,
  listMatchesNothing,
  listNameTaken,
  listSummary,
  missingListRefs,
  missingListRefsNote,
  pruneListFilter,
  sameListFilter,
} from './savedLists'

const catalogs = {
  categories: [
    { id: 'c1', name: 'Food' },
    { id: 'c2', name: 'Groceries' },
  ],
  labels: [{ id: 'l1', name: 'trip' }],
  accounts: [{ id: 'a1', name: 'Cash' }],
}

function view(filter: Partial<Filter>, extra: Partial<ActivityFilters> = {}): ActivityFilters {
  const base = defaultFilters()
  return { ...base, ...extra, filter: { ...base.filter, ...filter } }
}

describe('saved lists', () => {
  it('stores the facets and the period, not budgets, a bill or a moved month', () => {
    const filter = listFilterFromActivity(
      view(
        { categoryIds: ['c1'], kinds: [], labelIds: undefined },
        {
          monthCursor: '2026-03',
          budgetIds: ['b1'],
          series: { id: 's', name: 'Rent', txnIds: ['t'] },
        },
      ),
    )
    expect(filter).toEqual({
      version: FILTER_VERSION,
      date: { preset: 'month' },
      categoryIds: ['c1'],
    })
  })

  it('needs something to save beyond the plain month', () => {
    expect(canSaveAsList(defaultFilters())).toBe(false)
    expect(canSaveAsList(view({}, { budgetIds: ['b1'] }))).toBe(false)
    expect(canSaveAsList(view({ date: { preset: 'year' } }))).toBe(true)
    expect(canSaveAsList(view({ labelIds: ['l1'] }))).toBe(true)
  })

  it('opens a list as a clean Activity view', () => {
    const filters = filtersForList({ version: FILTER_VERSION, categoryIds: ['c1'] })
    expect(filters).toEqual({
      filter: { version: FILTER_VERSION, date: { preset: 'month' }, categoryIds: ['c1'] },
      monthCursor: null,
      budgetIds: [],
    })
  })

  it('compares lists by what they filter', () => {
    const a: Filter = { version: FILTER_VERSION, categoryIds: ['c1', 'c2'], kinds: [] }
    const b: Filter = {
      version: FILTER_VERSION,
      date: { preset: 'month' },
      categoryIds: ['c2', 'c1'],
    }
    expect(sameListFilter(a, b)).toBe(true)
    expect(sameListFilter(a, { ...b, date: { preset: 'year' } })).toBe(false)
  })

  it('counts what a list points at that is gone', () => {
    const filter: Filter = {
      version: FILTER_VERSION,
      categoryIds: ['c1', 'gone'],
      labelIds: ['gone'],
      accountIds: ['a1'],
    }
    expect(missingListRefs(filter, catalogs)).toEqual({ categories: 1, labels: 1, accounts: 0 })
    expect(listMatchesNothing(filter, catalogs)).toBe(true)
    expect(missingListRefsNote(filter, catalogs)).toBe(
      'Points at a deleted category and a deleted label, so it matches nothing',
    )
  })

  it('says a list still matches while one of a facet survives', () => {
    const filter: Filter = { version: FILTER_VERSION, categoryIds: ['c1', 'x', 'y'] }
    expect(listMatchesNothing(filter, catalogs)).toBe(false)
    expect(missingListRefsNote(filter, catalogs)).toBe('Points at deleted categories')
    expect(missingListRefsNote({ version: FILTER_VERSION, categoryIds: ['c1'] }, catalogs)).toBe(
      null,
    )
  })

  it('summarizes a list in a line', () => {
    expect(
      listSummary(
        {
          version: FILTER_VERSION,
          date: { preset: 'year' },
          categoryIds: ['c1', 'gone', 'c2'],
          accountIds: ['a1'],
          kinds: ['spend'],
        },
        catalogs,
      ),
    ).toBe('Food, Groceries, Cash · Expense · This year')
    expect(listSummary({ version: FILTER_VERSION }, catalogs)).toBe('This month')
  })

  it('cleans names and spots a repeat', () => {
    expect(cleanListName('  Eating   out ')).toBe('Eating out')
    expect(cleanListName('x'.repeat(60))).toHaveLength(40)
    const lists = [
      { id: '1', name: 'Eating out' },
      { id: '2', name: 'Trips' },
    ]
    expect(listNameTaken(' eating  OUT', lists)).toBe(true)
    expect(listNameTaken('Eating out', lists, '1')).toBe(false)
    expect(listNameTaken('Fuel', lists)).toBe(false)
  })
})

describe('uncategorized in a list', () => {
  const filter: Filter = { version: FILTER_VERSION, categoryIds: [UNCATEGORIZED_ID] }
  it('is not a deleted category and has a name', () => {
    expect(missingListRefs(filter, catalogs).categories).toBe(0)
    expect(listMatchesNothing(filter, catalogs)).toBe(false)
    expect(listSummary(filter, catalogs)).toBe('Uncategorized · This month')
  })
})

describe('list status and pruning', () => {
  it('keeps only a sole status, since both picked constrain nothing', () => {
    expect(listFilterFromActivity(view({ ignored: ['active', 'ignored'] })).ignored).toBeUndefined()
    expect(canSaveAsList(view({ ignored: ['active', 'ignored'] }))).toBe(false)
    expect(listFilterFromActivity(view({ ignored: ['active'] })).ignored).toEqual(['active'])
    expect(listSummary({ version: FILTER_VERSION, ignored: ['active'] }, catalogs)).toBe(
      'Active · This month',
    )
  })

  it('drops deleted categories and labels the way Activity does, keeping Uncategorized', () => {
    const filter: Filter = {
      version: FILTER_VERSION,
      categoryIds: ['c1', 'gone', UNCATEGORIZED_ID],
      labelIds: ['l1', 'old'],
    }
    const pruned = pruneListFilter(filter, catalogs)
    expect(pruned.categoryIds).toEqual(['c1', UNCATEGORIZED_ID])
    expect(pruned.labelIds).toEqual(['l1'])
    expect(
      sameListFilter(pruned, {
        ...filter,
        categoryIds: [UNCATEGORIZED_ID, 'c1'],
        labelIds: ['l1'],
      }),
    ).toBe(true)
  })
})
