import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  activeMonthCursor,
  budgetGlance,
  defaultFilters,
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
} from './activityFilters'
import type { BudgetRecord } from './db/budgets'
import type { ManualTransaction } from './types'

const now = new Date(2026, 7, 15, 14, 0, 0)

function tx(
  partial: Partial<ManualTransaction>,
): ManualTransaction {
  const direction = partial.direction ?? 'debit'
  return {
    id: 't1',
    amountPaise: 200_00,
    note: '',
    category: '',
    categoryEmoji: null,
    labels: [],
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
  return {
    amountPaise: 10_000_00,
    repeats: true,
    every: 'month',
    startsAt: new Date(2026, 7, 1).toISOString(),
    endsAt: new Date(2026, 7, 31).toISOString(),
    activeFrom: null,
    untilAt: null,
    color: '#0369a1',
    displayOrder: null,
    categoryId: null,
    categoryName: null,
    categoryEmoji: null,
    labels: [],
    ...partial,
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
    const filters = { ...defaultFilters(now), datePreset: 'lastMonth' as const }
    expect(filterRange(filters, now)).toEqual(localLastMonthRange(now))
    expect(filterRange(filters, now)).toEqual({
      from: new Date(2026, 6, 1),
      to: new Date(2026, 7, 1),
    })
  })

  it('uses this calendar year', () => {
    const filters = { ...defaultFilters(now), datePreset: 'year' as const }
    expect(filterRange(filters, now)).toEqual(localYearRange(now))
  })

  it('uses an inclusive custom window', () => {
    const filters = {
      ...defaultFilters(now),
      datePreset: 'custom' as const,
      customFrom: new Date(2026, 7, 10),
      customTo: new Date(2026, 7, 12),
    }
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
    const filters = { ...defaultFilters(now), monthCursor: '2025-10' }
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
      isCurrentMonthView(
        { ...defaultFilters(now), monthCursor: '2026-08' },
        now,
      ),
    ).toBe(true)
    expect(
      isCurrentMonthView(
        { ...defaultFilters(now), monthCursor: '2026-07' },
        now,
      ),
    ).toBe(false)
    expect(
      isCurrentMonthView(
        { ...defaultFilters(now), datePreset: 'lastMonth' },
        now,
      ),
    ).toBe(false)
    expect(
      isCurrentMonthView({ ...defaultFilters(now), datePreset: 'year' }, now),
    ).toBe(false)
  })

  it('returns to this month without clearing other filters', () => {
    const filters = {
      ...defaultFilters(now),
      monthCursor: '2025-10',
      categoryNames: ['Food'],
    }
    const next = withCurrentMonth(filters, now)
    expect(next.datePreset).toBe('month')
    expect(next.monthCursor).toBeNull()
    expect(next.categoryNames).toEqual(['Food'])
    const current = defaultFilters(now)
    expect(withCurrentMonth(current, now)).toBe(current)
  })
})

describe('rangeCaption', () => {
  it('names the default month and year', () => {
    expect(rangeCaption(defaultFilters(now), now)).toBe('August 2026')
    expect(
      rangeCaption({ ...defaultFilters(now), datePreset: 'lastMonth' }, now),
    ).toBe('Last month')
    expect(
      rangeCaption({ ...defaultFilters(now), datePreset: 'year' }, now),
    ).toBe('2026')
  })

  it('formats a custom span', () => {
    expect(
      rangeCaption(
        {
          ...defaultFilters(now),
          datePreset: 'custom',
          customFrom: new Date(2026, 7, 10),
          customTo: new Date(2026, 7, 12),
        },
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
      activeFilterCount({
        ...defaultFilters(now),
        datePreset: 'year',
        categoryNames: ['food', 'travel'],
        kinds: ['spend'],
      }),
    ).toBe(3)
  })
})

describe('transactionMatchesFilters', () => {
  const dining = tx({ category: 'Dining', labels: ['weekend'] })
  const fuel = tx({ category: 'Fuel' })
  const salary = tx({ direction: 'credit', note: 'salary', category: '' })

  it('keeps every row when nothing is selected', () => {
    const filters = defaultFilters(now)
    expect(transactionMatchesFilters(dining, filters, [])).toBe(true)
    expect(transactionMatchesFilters(salary, filters, [])).toBe(true)
  })

  it('restricts purpose when only one is on', () => {
    const expenses = { ...defaultFilters(now), kinds: ['spend' as const] }
    expect(transactionMatchesFilters(dining, expenses, [])).toBe(true)
    expect(transactionMatchesFilters(salary, expenses, [])).toBe(false)
  })

  it('ORs categories and ANDs other dimensions', () => {
    const filters = {
      ...defaultFilters(now),
      categoryNames: ['Dining', 'Fuel'],
      kinds: ['spend' as const],
    }
    expect(transactionMatchesFilters(dining, filters, [])).toBe(true)
    expect(transactionMatchesFilters(fuel, filters, [])).toBe(true)
    expect(transactionMatchesFilters(salary, filters, [])).toBe(false)
  })

  it('ORs labels', () => {
    const filters = {
      ...defaultFilters(now),
      labelNames: ['weekend', 'work'],
    }
    expect(transactionMatchesFilters(dining, filters, [])).toBe(true)
    expect(transactionMatchesFilters(fuel, filters, [])).toBe(false)
  })
})

describe('transactionMatchesBudget', () => {
  const overall = budget({ id: 'b-all' })
  const dining = budget({
    id: 'b-food',
    categoryName: 'Dining',
    categoryId: 'c1',
  })
  const tagged = budget({
    id: 'b-tag',
    labels: [{ id: 'l1', name: 'weekend' }],
  })

  it('does not count an unconfirmed review toward a budget', () => {
    expect(
      transactionMatchesBudget(tx({ category: 'Dining', confirmed: false }), dining),
    ).toBe(false)
  })

  it('does not count ignored spend toward a budget', () => {
    expect(
      transactionMatchesBudget(
        tx({ category: 'Dining', ignored: true }),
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
      transactionMatchesBudget(tx({ category: 'Dining' }), dining),
    ).toBe(true)
    expect(transactionMatchesBudget(tx({ category: 'Fuel' }), dining)).toBe(
      false,
    )
    expect(
      transactionMatchesBudget(tx({ labels: ['weekend'] }), tagged),
    ).toBe(true)
    expect(transactionMatchesBudget(tx({ labels: ['work'] }), tagged)).toBe(
      false,
    )
  })

  it('ORs selected budgets', () => {
    const filters = {
      ...defaultFilters(now),
      budgetIds: ['b-food', 'b-tag'],
    }
    const list = [overall, dining, tagged]
    expect(
      transactionMatchesFilters(tx({ category: 'Dining' }), filters, list),
    ).toBe(true)
    expect(
      transactionMatchesFilters(tx({ labels: ['weekend'] }), filters, list),
    ).toBe(true)
    expect(
      transactionMatchesFilters(tx({ category: 'Fuel' }), filters, list),
    ).toBe(false)
  })

  it('restricts to selected accounts', () => {
    const hdfc = tx({ accountId: 'acct-hdfc', accountName: 'Salary' })
    const cash = tx({ accountId: 'acct-cash', accountName: 'Cash' })
    const none = tx({})
    const filters = {
      ...defaultFilters(now),
      accountIds: ['acct-hdfc'],
    }
    expect(transactionMatchesFilters(hdfc, filters, [])).toBe(true)
    expect(transactionMatchesFilters(cash, filters, [])).toBe(false)
    expect(transactionMatchesFilters(none, filters, [])).toBe(false)
  })

  it('can restrict to ignored or active rows', () => {
    const live = tx({ note: 'coffee' })
    const hidden = tx({ note: 'spam', ignored: true })
    const onlyIgnored = {
      ...defaultFilters(now),
      ignored: ['ignored' as const],
    }
    const onlyActive = {
      ...defaultFilters(now),
      ignored: ['active' as const],
    }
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
