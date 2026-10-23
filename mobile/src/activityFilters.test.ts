import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  activeMonthCursor,
  budgetGlance,
  defaultFilters,
  pruneMissingIds,
  filterRange,
  hasActiveFilters,
  isCurrentMonthCursor,
  isCurrentMonthView,
  withCurrentMonth,
  localLastMonthRange,
  localYearRange,
  monthCursorKey,
  normalizeCustomRange,
  rangeCaption,
  shiftMonthCursor,
  startOfLocalDay,
  transactionMatchesBudget,
  transactionMatchesFilters,
  type ActivityFilters,
} from './activityFilters'
import type { BudgetRecord } from './db/budgets'
import type { Filter } from './filter'
import type { ManualTransaction } from './types'

const now = new Date(2026, 7, 15, 14, 0, 0)

function facet(
  patch: Partial<Filter> = {},
  rest: Partial<Pick<ActivityFilters, 'monthCursor' | 'budgetIds'>> = {},
): ActivityFilters {
  const base = defaultFilters(now)
  return {
    ...base,
    ...rest,
    filter: { ...base.filter, ...patch },
  }
}

function tx(
  partial: Partial<ManualTransaction>,
): ManualTransaction {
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

function budget(
  partial: Partial<BudgetRecord> & Pick<BudgetRecord, 'id'>,
): BudgetRecord {
  const categories = partial.categories ?? []
  const accounts = partial.accounts ?? []
  const labels = partial.labels ?? []
  return {
    name: null,
    amountPaise: 10_000_00,
    repeats: true,
    every: 'month',
    startsAt: new Date(2026, 7, 1).toISOString(),
    endsAt: new Date(2026, 7, 31).toISOString(),
    activeFrom: null,
    untilAt: null,
    color: '#0369a1',
    pinOrder: null,
    categories,
    accounts,
    labels,
    ...partial,
    filter: partial.filter ?? {
      version: 1,
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
      ...(categories.length > 0 ? { categoryIds: categories.map((category) => category.id) } : {}),
      ...(accounts.length > 0 ? { accountIds: accounts.map((account) => account.id) } : {}),
      ...(labels.length > 0 ? { labelIds: labels.map((label) => label.id) } : {}),
    },
  }
}

describe('filterRange', () => {
  it('defaults to this calendar month', () => {
    expect(filterRange(defaultFilters(now), now)).toEqual({
      from: new Date(2026, 7, 1),
      to: new Date(2026, 8, 1),
    })
  })

  it('uses last calendar month', () => {
    const filters = facet({ date: { preset: 'lastMonth' } })
    expect(filterRange(filters, now)).toEqual(localLastMonthRange(now))
    expect(filterRange(filters, now)).toEqual({
      from: new Date(2026, 6, 1),
      to: new Date(2026, 7, 1),
    })
  })

  it('uses this calendar year', () => {
    const filters = facet({ date: { preset: 'year' } })
    expect(filterRange(filters, now)).toEqual(localYearRange(now))
  })

  it('uses an inclusive custom window', () => {
    const filters = facet({
      date: { preset: 'custom', from: '2026-08-10', to: '2026-08-12' },
    })
    expect(filterRange(filters, now)).toEqual({
      from: new Date(2026, 7, 10),
      to: new Date(2026, 7, 13),
    })
  })
})

describe('normalizeCustomRange', () => {
  it('swaps inverted dates', () => {
    expect(
      normalizeCustomRange(new Date(2026, 7, 20), new Date(2026, 7, 10)),
    ).toEqual({
      from: startOfLocalDay(new Date(2026, 7, 10)),
      to: startOfLocalDay(new Date(2026, 7, 20)),
    })
  })
})

describe('month cursor', () => {
  it('keeps the default window on the current month', () => {
    expect(activeMonthCursor(defaultFilters(now), now)).toBe('2026-08')
    expect(filterRange(defaultFilters(now), now)).toEqual({
      from: new Date(2026, 7, 1),
      to: new Date(2026, 8, 1),
    })
    expect(isCurrentMonthCursor('2026-08', now)).toBe(true)
  })

  it('loads the month the arrows selected', () => {
    const filters = facet({}, { monthCursor: '2025-10' })
    expect(filterRange(filters, now)).toEqual({
      from: new Date(2025, 9, 1),
      to: new Date(2025, 10, 1),
    })
    expect(rangeCaption(filters, now)).toBe('October 2025')
    expect(shiftMonthCursor('2025-10', -1)).toBe('2025-09')
    expect(shiftMonthCursor('2025-01', -1)).toBe('2024-12')
    expect(monthCursorKey(now)).toBe('2026-08')
  })

  it('treats only this calendar month as the current view', () => {
    expect(isCurrentMonthView(defaultFilters(now), now)).toBe(true)
    expect(
      isCurrentMonthView(facet({}, { monthCursor: '2026-08' }), now),
    ).toBe(true)
    expect(
      isCurrentMonthView(facet({}, { monthCursor: '2026-07' }), now),
    ).toBe(false)
    expect(
      isCurrentMonthView(facet({ date: { preset: 'lastMonth' } }), now),
    ).toBe(false)
    expect(
      isCurrentMonthView(facet({ date: { preset: 'year' } }), now),
    ).toBe(false)
  })

  it('returns to this month without clearing other filters', () => {
    const filters = facet(
      { categoryIds: ['cat-food'] },
      { monthCursor: '2025-10' },
    )
    const next = withCurrentMonth(filters, now)
    expect(next.filter.date).toEqual({ preset: 'month' })
    expect(next.monthCursor).toBeNull()
    expect(next.filter.categoryIds).toEqual(['cat-food'])
    const current = defaultFilters(now)
    expect(withCurrentMonth(current, now)).toBe(current)
  })
})

describe('rangeCaption', () => {
  it('names the default month and year', () => {
    expect(rangeCaption(defaultFilters(now), now)).toBe('August 2026')
    expect(
      rangeCaption(facet({ date: { preset: 'lastMonth' } }), now),
    ).toBe('Last month')
    expect(rangeCaption(facet({ date: { preset: 'year' } }), now)).toBe('2026')
  })

  it('formats a custom span', () => {
    expect(
      rangeCaption(
        facet({
          date: { preset: 'custom', from: '2026-08-10', to: '2026-08-12' },
        }),
        now,
      ),
    ).toBe('10 Aug – 12 Aug')
  })
})

describe('hasActiveFilters', () => {
  it('ignores the default month view', () => {
    expect(hasActiveFilters(defaultFilters(now))).toBe(false)
    expect(activeFilterCount(defaultFilters(now))).toBe(0)
  })

  it('counts each non-default dimension once', () => {
    expect(
      activeFilterCount(
        facet({
          date: { preset: 'year' },
          categoryIds: ['cat-food', 'cat-travel'],
          kinds: ['spend'],
        }),
      ),
    ).toBe(3)
  })
})

describe('transactionMatchesFilters', () => {
  const dining = tx({
    category: 'Dining',
    categoryId: 'cat-dining',
    labels: ['weekend'],
    labelIds: ['lab-weekend'],
  })
  const fuel = tx({ category: 'Fuel', categoryId: 'cat-fuel' })
  const salary = tx({ direction: 'credit', note: 'salary', category: '' })

  it('keeps every row when nothing is selected', () => {
    const filters = defaultFilters(now)
    expect(transactionMatchesFilters(dining, filters, [])).toBe(true)
    expect(transactionMatchesFilters(salary, filters, [])).toBe(true)
  })

  it('restricts purpose when only one is on', () => {
    const expenses = facet({ kinds: ['spend'] })
    expect(transactionMatchesFilters(dining, expenses, [])).toBe(true)
    expect(transactionMatchesFilters(salary, expenses, [])).toBe(false)
  })

  it('ORs categories and ANDs other dimensions', () => {
    const filters = facet({
      categoryIds: ['cat-dining', 'cat-fuel'],
      kinds: ['spend'],
    })
    expect(transactionMatchesFilters(dining, filters, [])).toBe(true)
    expect(transactionMatchesFilters(fuel, filters, [])).toBe(true)
    expect(transactionMatchesFilters(salary, filters, [])).toBe(false)
  })

  it('ORs labels', () => {
    const filters = facet({ labelIds: ['lab-weekend', 'lab-work'] })
    expect(transactionMatchesFilters(dining, filters, [])).toBe(true)
    expect(transactionMatchesFilters(fuel, filters, [])).toBe(false)
  })
})

describe('transactionMatchesBudget', () => {
  const overall = budget({ id: 'b-all' })
  const dining = budget({
    id: 'b-food',
    categories: [{ id: 'c1', name: 'Dining', emoji: null }],
  })
  const tagged = budget({
    id: 'b-tag',
    labels: [{ id: 'l1', name: 'weekend' }],
  })

  it('does not count an unconfirmed review toward a budget', () => {
    expect(
      transactionMatchesBudget(
        tx({ category: 'Dining', categoryId: 'c1', confirmed: false }),
        dining,
      ),
    ).toBe(false)
  })

  it('does not count ignored spend toward a budget', () => {
    expect(
      transactionMatchesBudget(
        tx({ category: 'Dining', categoryId: 'c1', ignored: true }),
        dining,
      ),
    ).toBe(false)
  })

  it('counts only spend toward a budget', () => {
    expect(
      transactionMatchesBudget(tx({ direction: 'credit' }), overall),
    ).toBe(false)
    expect(transactionMatchesBudget(tx({ category: 'Fuel' }), overall)).toBe(
      true,
    )
    expect(transactionMatchesBudget(tx({ kind: 'transfer' }), overall)).toBe(
      false,
    )
  })

  it('scopes by category and labels', () => {
    expect(
      transactionMatchesBudget(tx({ category: 'Dining', categoryId: 'c1' }), dining),
    ).toBe(true)
    expect(
      transactionMatchesBudget(tx({ category: 'Fuel', categoryId: 'c-fuel' }), dining),
    ).toBe(false)
    expect(
      transactionMatchesBudget(tx({ labels: ['weekend'], labelIds: ['l1'] }), tagged),
    ).toBe(true)
    expect(
      transactionMatchesBudget(tx({ labels: ['work'], labelIds: ['l-work'] }), tagged),
    ).toBe(false)
  })

  it('ORs selected budgets', () => {
    const filters = facet({}, { budgetIds: ['b-food', 'b-tag'] })
    const list = [overall, dining, tagged]
    expect(
      transactionMatchesFilters(
        tx({ category: 'Dining', categoryId: 'c1' }),
        filters,
        list,
      ),
    ).toBe(true)
    expect(
      transactionMatchesFilters(
        tx({ labels: ['weekend'], labelIds: ['l1'] }),
        filters,
        list,
      ),
    ).toBe(true)
    expect(
      transactionMatchesFilters(
        tx({ category: 'Fuel', categoryId: 'c-fuel' }),
        filters,
        list,
      ),
    ).toBe(false)
  })

  it('restricts to selected accounts', () => {
    const hdfc = tx({ accountId: 'acct-hdfc', accountName: 'Salary' })
    const cash = tx({ accountId: 'acct-cash', accountName: 'Cash' })
    const none = tx({})
    const filters = facet({ accountIds: ['acct-hdfc'] })
    expect(transactionMatchesFilters(hdfc, filters, [])).toBe(true)
    expect(transactionMatchesFilters(cash, filters, [])).toBe(false)
    expect(transactionMatchesFilters(none, filters, [])).toBe(false)
  })

  it('can restrict to ignored or active rows', () => {
    const live = tx({ note: 'coffee' })
    const hidden = tx({ note: 'spam', ignored: true })
    const onlyIgnored = facet({ ignored: ['ignored'] })
    const onlyActive = facet({ ignored: ['active'] })
    expect(transactionMatchesFilters(live, onlyIgnored, [])).toBe(false)
    expect(transactionMatchesFilters(hidden, onlyIgnored, [])).toBe(true)
    expect(transactionMatchesFilters(live, onlyActive, [])).toBe(true)
    expect(transactionMatchesFilters(hidden, onlyActive, [])).toBe(false)
  })
})

describe('budgetGlance', () => {
  it('keeps unpinned budgets behind See all unless filling', () => {
    expect(budgetGlance(['p'], ['h'], ['i'], false)).toEqual({
      active: ['p'],
      inactive: [],
      extra: true,
    })
  })

  it('caps pinned budgets at three in the collapsed glance', () => {
    expect(budgetGlance(['p1', 'p2', 'p3', 'p4'], ['h'], [], false)).toEqual({
      active: ['p1', 'p2', 'p3'],
      inactive: [],
      extra: true,
    })
  })

  it('fills empty glance slots with selected unpinned budgets', () => {
    expect(budgetGlance(['p'], ['h1', 'h2'], [], true)).toEqual({
      active: ['p', 'h1', 'h2'],
      inactive: [],
      extra: false,
    })
  })

  it('caps the glance at three and leaves the rest behind See all', () => {
    expect(budgetGlance(['p1', 'p2'], ['h1', 'h2'], ['i'], true)).toEqual({
      active: ['p1', 'p2', 'h1'],
      inactive: [],
      extra: true,
    })
  })

  it('uses leftover slots for selected inactive budgets', () => {
    expect(budgetGlance([], ['h'], ['i1', 'i2'], true)).toEqual({
      active: ['h'],
      inactive: ['i1', 'i2'],
      extra: false,
    })
  })
})

describe('pruneMissingIds', () => {
  it('drops ids missing from the catalogs and keeps the same object when nothing changes', () => {
    const base = defaultFilters(new Date(2026, 9, 15))
    const filters = { ...base, filter: { ...base.filter, categoryIds: ['a', 'gone'], labelIds: ['x'] } }
    const pruned = pruneMissingIds(filters, new Set(['a']), new Set(['x']))
    expect(pruned.filter.categoryIds).toEqual(['a'])
    expect(pruned.filter.labelIds).toEqual(['x'])
    expect(pruneMissingIds(pruned, new Set(['a']), new Set(['x']))).toBe(pruned)
    expect(pruneMissingIds(base, new Set(), new Set())).toBe(base)
  })
})
