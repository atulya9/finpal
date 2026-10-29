import { describe, expect, it } from 'vitest'
import { defaultFilters, filterRange, monthRangeFromCursor } from './activityFilters'
import { activityTotals } from './activityTotals'
import type { BudgetRecord } from './db/budgets'
import {
  MONTH_CACHE_LIMIT,
  MONTH_PREVIEW_ROWS,
  acceptPrefetchResult,
  budgetViewedMonthForKey,
  canSeedMonthCache,
  emptyMonthCache,
  invalidateMonthCache,
  invalidatePrefetchGate,
  mapMonthCache,
  missingNeighbourKeys,
  monthCacheKeepKeys,
  neighbourMonthRangeKeys,
  prefetchCancellationKey,
  rangeForMonthKey,
  readMonthCache,
  readMonthEntry,
  retainMonthCache,
  shapeMonthPreview,
  writeMonthCache,
  type MonthCache,
} from './monthPreview'
import type { ManualTransaction } from './types'

const now = new Date(2026, 7, 15, 14, 0, 0)

function tx(
  partial: Partial<ManualTransaction> & Pick<ManualTransaction, 'id'>,
): ManualTransaction {
  const direction = partial.direction ?? 'debit'
  return {
    amountPaise: 100_00,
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

function rows(id: number): ManualTransaction[] {
  return [tx({ id: String(id), note: String(id) })]
}

function budget(partial: Partial<BudgetRecord> & Pick<BudgetRecord, 'id'>): BudgetRecord {
  const categories = partial.categories ?? []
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
    accounts: [],
    labels: [],
    ...partial,
    filter: partial.filter ?? {
      version: 1,
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
      ...(categories.length > 0 ? { categoryIds: categories.map((item) => item.id) } : {}),
    },
  }
}

describe('neighbour month range keys', () => {
  it('matches the range Activity loads for that cursor', () => {
    const july = {
      ...defaultFilters(now),
      monthCursor: '2026-07',
    }
    expect(filterRange(july, now).from.getTime()).toBe(
      monthRangeFromCursor('2026-07').from.getTime(),
    )
    expect(filterRange(defaultFilters(now), now).from.getTime()).toBe(
      monthRangeFromCursor('2026-08').from.getTime(),
    )
    const key = monthRangeFromCursor('2026-07').from.getTime()
    expect(rangeForMonthKey(key)).toEqual(monthRangeFromCursor('2026-07'))
  })

  it('has no next month at the current month, and steps across a year', () => {
    const august = neighbourMonthRangeKeys('2026-08', now)
    expect(august.next).toBeNull()
    expect(august.previous).toBe(monthRangeFromCursor('2026-07').from.getTime())

    const june = neighbourMonthRangeKeys('2026-06', now)
    expect(june.previous).toBe(monthRangeFromCursor('2026-05').from.getTime())
    expect(june.next).toBe(monthRangeFromCursor('2026-07').from.getTime())

    const january = neighbourMonthRangeKeys('2026-01', now)
    expect(january.previous).toBe(monthRangeFromCursor('2025-12').from.getTime())
    expect(january.next).toBe(monthRangeFromCursor('2026-02').from.getTime())
  })

  it('does not offer a month past now', () => {
    expect(neighbourMonthRangeKeys('2026-09', now).next).toBeNull()
    expect(neighbourMonthRangeKeys('2026-08', now).next).toBeNull()
  })

  it('offers future months only up to the latest transaction month', () => {
    expect(neighbourMonthRangeKeys('2026-08', now, '2026-10').next).toBe(
      monthRangeFromCursor('2026-09').from.getTime(),
    )
    expect(neighbourMonthRangeKeys('2026-09', now, '2026-10').next).toBe(
      monthRangeFromCursor('2026-10').from.getTime(),
    )
    expect(neighbourMonthRangeKeys('2026-10', now, '2026-10').next).toBeNull()
    expect(neighbourMonthRangeKeys('2026-08', now, null).next).toBeNull()
  })

  it('keeps the previous month, the current one, and the next one', () => {
    const neighbours = neighbourMonthRangeKeys('2026-06', now)
    expect(monthCacheKeepKeys(monthRangeFromCursor('2026-06').from.getTime(), neighbours)).toEqual([
      neighbours.previous,
      monthRangeFromCursor('2026-06').from.getTime(),
      neighbours.next,
    ])
    const current = neighbourMonthRangeKeys('2026-08', now)
    expect(monthCacheKeepKeys(1, current)).toEqual([current.previous, 1])
  })
})

describe('month row cache', () => {
  const keep = [1, 2, 3]

  function fill(): MonthCache {
    let cache = emptyMonthCache()
    cache = writeMonthCache(cache, 1, rows(1), keep)
    cache = writeMonthCache(cache, 2, rows(2), keep)
    cache = writeMonthCache(cache, 3, rows(3), keep)
    return cache
  }

  it('stores at most the kept months and updates a key in place', () => {
    expect(MONTH_CACHE_LIMIT).toBe(3)
    const cache = fill()
    expect(readMonthCache(cache, 1)?.[0]?.id).toBe('1')
    expect(readMonthCache(cache, 2)?.[0]?.id).toBe('2')
    expect(readMonthCache(cache, 3)?.[0]?.id).toBe('3')
    const again = writeMonthCache(cache, 2, readMonthCache(cache, 2)!, keep)
    expect(again).toBe(cache)
    const replaced = writeMonthCache(cache, 2, rows(20), keep)
    expect(readMonthCache(replaced, 2)).toEqual(rows(20))
    expect(readMonthCache(replaced, 1)?.[0]?.id).toBe('1')
  })

  it('evicts a month that is no longer a neighbour', () => {
    const moved = writeMonthCache(fill(), 4, rows(4), [2, 3, 4])
    expect(readMonthCache(moved, 1)).toBeNull()
    expect(readMonthCache(moved, 2)?.[0]?.id).toBe('2')
    expect(readMonthCache(moved, 3)?.[0]?.id).toBe('3')
    expect(readMonthCache(moved, 4)?.[0]?.id).toBe('4')
    expect(moved.keys).toHaveLength(3)
  })

  it('drops a late prefetch whose month is outside the keep set', () => {
    const cache = fill()
    const stale = writeMonthCache(cache, 9, rows(9), [2, 3, 4])
    expect(readMonthCache(stale, 9)).toBeNull()
    expect(readMonthCache(stale, 1)).toBeNull()
    expect(readMonthCache(stale, 2)?.[0]?.id).toBe('2')
  })

  it('ignores keep keys past the limit', () => {
    let cache = emptyMonthCache()
    for (const key of [1, 2, 3, 4]) {
      cache = writeMonthCache(cache, key, rows(key), [1, 2, 3, 4])
    }
    expect(readMonthCache(cache, 4)).toBeNull()
    expect(cache.keys).toHaveLength(MONTH_CACHE_LIMIT)
    expect(retainMonthCache(cache, [2])).toEqual({
      keys: [2],
      rows: { 2: rows(2) },
      budgets: { 2: { active: [], inactive: [] } },
    })
  })

  it('maps the months an edit touched and leaves the others in place', () => {
    const cache = fill()
    const same = mapMonthCache(cache, (existing) => existing)
    expect(same).toBe(cache)
    const patched = mapMonthCache(cache, (existing) =>
      existing[0]?.id === '2' ? rows(200) : existing,
    )
    expect(patched).not.toBe(cache)
    expect(readMonthCache(patched, 2)).toEqual(rows(200))
    expect(readMonthCache(patched, 1)).toBe(readMonthCache(cache, 1))
    expect(readMonthCache(patched, 3)).toBe(readMonthCache(cache, 3))
  })

  it('invalidation drops every entry', () => {
    const cache = fill()
    const cleared = invalidateMonthCache(cache)
    expect(cleared.keys).toEqual([])
    expect(readMonthCache(cleared, 1)).toBeNull()
    expect(readMonthCache(cleared, 2)).toBeNull()
    const again = writeMonthCache(cleared, 2, rows(2), [2])
    expect(readMonthCache(again, 1)).toBeNull()
    expect(readMonthCache(again, 2)?.[0]?.id).toBe('2')
  })
})

describe('shapeMonthPreview', () => {
  const filters = defaultFilters(now)
  const food = tx({
    id: 'food',
    note: 'coffee',
    category: 'Food',
    categoryId: 'cat-food',
    amountPaise: 50_00,
    createdAt: '2026-07-02T10:00:00.000Z',
  })
  const rent = tx({
    id: 'rent',
    note: 'rent',
    category: 'Home',
    categoryId: 'cat-home',
    amountPaise: 20_000_00,
    createdAt: '2026-07-20T10:00:00.000Z',
  })
  const salary = tx({
    id: 'salary',
    note: 'salary',
    category: '',
    amountPaise: 5_00_000,
    direction: 'credit',
    createdAt: '2026-07-01T10:00:00.000Z',
  })
  const pending = tx({
    id: 'pending',
    note: 'mystery debit',
    amountPaise: 12_000,
    confirmed: false,
    createdAt: '2026-07-18T10:00:00.000Z',
  })
  const ignored = tx({
    id: 'ignored',
    note: 'refund',
    amountPaise: 80_00,
    ignored: true,
    createdAt: '2026-07-19T10:00:00.000Z',
  })

  it('keeps more rows when asked, for a month saved deep in its list', () => {
    const many = Array.from({ length: MONTH_PREVIEW_ROWS + 8 }, (_, index) =>
      tx({
        id: `deep-${index}`,
        createdAt: new Date(2026, 6, 28, 12, index).toISOString(),
        amountPaise: 100 * (index + 1),
      }),
    )
    const input = { rows: many, filters, query: '', budgets: [] }
    expect(shapeMonthPreview(input).rows).toHaveLength(MONTH_PREVIEW_ROWS)
    expect(shapeMonthPreview({ ...input, limit: MONTH_PREVIEW_ROWS + 5 }).rows).toHaveLength(
      MONTH_PREVIEW_ROWS + 5,
    )
  })

  it('sorts newest first, applies filters and search, and caps the rows', () => {
    const newestOther = MONTH_PREVIEW_ROWS + 2
    const many = Array.from({ length: MONTH_PREVIEW_ROWS + 3 }, (_, index) =>
      tx({
        id: `row-${index}`,
        note: index === newestOther ? 'other' : 'coffee',
        category: 'Food',
        categoryId: index === newestOther ? 'cat-other' : 'cat-food',
        createdAt: new Date(2026, 6, 28, 12, index).toISOString(),
        amountPaise: 100 * (index + 1),
      }),
    )
    // The newest row is not food. Slicing before the filter would leave 11 rows.
    const shaped = shapeMonthPreview({
      rows: many,
      filters: {
        ...filters,
        filter: { ...filters.filter, categoryIds: ['cat-food'] },
      },
      query: 'coffee',
      budgets: [],
    })
    expect(shaped.rows).toHaveLength(MONTH_PREVIEW_ROWS)
    expect(shaped.rows.map((item) => item.id)).toEqual(
      Array.from({ length: MONTH_PREVIEW_ROWS }, (_, index) => `row-${newestOther - 1 - index}`),
    )
    expect(shaped.rows.some((item) => item.id === `row-${newestOther}`)).toBe(false)
    expect(shaped.totals).toEqual(
      activityTotals(
        many.filter((item) => item.categoryId === 'cat-food' && item.note === 'coffee'),
      ),
    )
    expect(shaped.reviewCount).toBe(0)
  })

  it('counts review rows before search, matching Activity’s pill', () => {
    const hidden = tx({
      id: 'hidden-review',
      note: 'zz-unsearched',
      confirmed: false,
      createdAt: '2026-07-17T10:00:00.000Z',
    })
    const dropped = tx({
      id: 'other-category',
      note: 'mystery debit',
      categoryId: 'cat-other',
      confirmed: false,
      createdAt: '2026-07-16T10:00:00.000Z',
    })
    const shaped = shapeMonthPreview({
      rows: [food, pending, hidden, dropped],
      filters: {
        ...filters,
        filter: { ...filters.filter, categoryIds: ['cat-food'] },
      },
      query: 'coffee',
      budgets: [],
    })
    // Search leaves only coffee. The pill still counts every filtered review
    // row, including ones the query hides — and not ones the category drops.
    // pending and hidden have no category, so a category filter excludes them.
    expect(shaped.rows.map((item) => item.id)).toEqual(['food'])
    expect(shaped.reviewCount).toBe(0)

    const searched = shapeMonthPreview({
      rows: [food, pending, hidden],
      filters,
      query: 'coffee',
      budgets: [],
    })
    expect(searched.rows.map((item) => item.id)).toEqual(['food'])
    expect(searched.reviewCount).toBe(2)
  })

  it('keeps review and ignored rows in the list and out of the totals', () => {
    const shaped = shapeMonthPreview({
      rows: [food, salary, pending, ignored, rent],
      filters,
      query: '',
      budgets: [],
    })
    expect(shaped.rows.map((item) => item.id)).toEqual([
      'rent',
      'ignored',
      'pending',
      'food',
      'salary',
    ])
    expect(shaped.reviewCount).toBe(1)
    expect(shaped.totals).toEqual(activityTotals([food, salary, pending, ignored, rent]))
    expect(shaped.totals.spend).toBe(food.amountPaise + rent.amountPaise)
    expect(shaped.totals.income).toBe(salary.amountPaise)
  })

  it('does not apply the date facet — the loaded rows are already that month', () => {
    const shaped = shapeMonthPreview({
      rows: [food],
      filters: {
        ...filters,
        monthCursor: '2026-08',
        filter: { ...filters.filter, date: { preset: 'month' } },
      },
      query: '',
      budgets: [],
    })
    expect(shaped.rows.map((item) => item.id)).toEqual(['food'])
  })

  it('narrows with the same search and budget Activity uses', () => {
    const foodBudget = budget({
      id: 'b-food',
      categories: [{ id: 'cat-food', name: 'Food', emoji: null }],
    })
    const searched = shapeMonthPreview({
      rows: [food, rent, salary],
      filters,
      query: 'coffee',
      budgets: [foodBudget],
    })
    expect(searched.rows.map((item) => item.id)).toEqual(['food'])

    const budgeted = shapeMonthPreview({
      rows: [food, rent, salary],
      filters: { ...filters, budgetIds: ['b-food'] },
      query: '',
      budgets: [foodBudget],
    })
    expect(budgeted.rows.map((item) => item.id)).toEqual(['food'])
    expect(budgeted.totals.spend).toBe(food.amountPaise)
  })

  it('returns an empty page for no rows', () => {
    expect(shapeMonthPreview({ rows: [], filters, query: 'x', budgets: [] })).toEqual({
      rows: [],
      totals: activityTotals([]),
      reviewCount: 0,
    })
  })
})

describe('month prefetch gate', () => {
  const augustKey = monthRangeFromCursor('2026-08').from.getTime()
  const julyKey = monthRangeFromCursor('2026-07').from.getTime()

  it('loads the live budget window only for the current month', () => {
    expect(budgetViewedMonthForKey(augustKey, now)).toBeUndefined()
    expect(budgetViewedMonthForKey(julyKey, now)).toEqual(new Date(julyKey))
  })

  it('stores rows newest-first and keeps the budget snapshot across a row patch', () => {
    const budgets = { active: [], inactive: [] }
    const older = tx({ id: 'old', createdAt: '2026-07-01T00:00:00.000Z' })
    const newer = tx({ id: 'new', createdAt: '2026-07-03T00:00:00.000Z' })
    const cache = writeMonthCache(emptyMonthCache(), julyKey, [older, newer], [julyKey], budgets)
    expect(readMonthCache(cache, julyKey)?.map((item) => item.id)).toEqual(['new', 'old'])
    expect(readMonthEntry(cache, julyKey)?.budgets).toBe(budgets)
    const mapped = mapMonthCache(cache, (existing) => existing.filter((item) => item.id !== 'old'))
    expect(readMonthEntry(mapped, julyKey)?.budgets).toBe(budgets)
    expect(readMonthCache(mapped, julyKey)?.map((item) => item.id)).toEqual(['new'])
  })

  it('does not re-seed the generation that was on screen when the cache was cleared', () => {
    const gate = invalidatePrefetchGate({ blockedGeneration: 0, epoch: 3 }, 4)
    expect(gate).toEqual({ blockedGeneration: 4, epoch: 4 })
    const stale = {
      enabled: true,
      loaded: { rangeKey: augustKey, generation: 4 },
      budgetsReady: true,
      currentKey: augustKey,
      blockedGeneration: gate.blockedGeneration,
    }
    expect(canSeedMonthCache(stale)).toBe(false)
    expect(canSeedMonthCache({ ...stale, loaded: { rangeKey: augustKey, generation: 5 } })).toBe(
      true,
    )
    expect(
      canSeedMonthCache({
        ...stale,
        budgetsReady: false,
        loaded: { rangeKey: augustKey, generation: 5 },
      }),
    ).toBe(false)
    // A focus that runs before any rows exist must not raise the block.
    expect(invalidatePrefetchGate({ blockedGeneration: 0, epoch: 0 }, null)).toEqual({
      blockedGeneration: 0,
      epoch: 1,
    })
  })

  it('cancels an in-flight neighbour on cursor or epoch, not on a new loaded generation', () => {
    expect(prefetchCancellationKey('2026-08', 2)).toBe(prefetchCancellationKey('2026-08', 2))
    expect(prefetchCancellationKey('2026-08', 2)).not.toBe(prefetchCancellationKey('2026-07', 2))
    expect(prefetchCancellationKey('2026-08', 2)).not.toBe(prefetchCancellationKey('2026-08', 3))
    // The key has no loaded generation in it: a reload must not restart fetches.
    expect(prefetchCancellationKey('2026-08', 2)).toBe('2:2026-08')

    const currentKey = julyKey
    const base = {
      startedEpoch: 2,
      startedCursor: '2026-07',
      epoch: 2,
      cursor: '2026-07',
      enabled: true,
      key: augustKey,
      currentKey,
      now,
    }
    expect(acceptPrefetchResult(base)).toBe(true)
    expect(acceptPrefetchResult({ ...base, epoch: 3 })).toBe(false)
    expect(acceptPrefetchResult({ ...base, cursor: '2026-06' })).toBe(false)
    expect(acceptPrefetchResult({ ...base, enabled: false })).toBe(false)
    expect(
      acceptPrefetchResult({ ...base, key: monthRangeFromCursor('2026-05').from.getTime() }),
    ).toBe(false)

    let cache = emptyMonthCache()
    expect(missingNeighbourKeys('2026-08', cache, now)).toEqual([julyKey])
    cache = writeMonthCache(cache, julyKey, rows(1), [julyKey, augustKey])
    expect(missingNeighbourKeys('2026-08', cache, now)).toEqual([])
    expect(missingNeighbourKeys('2026-06', cache, now)).toEqual([
      monthRangeFromCursor('2026-05').from.getTime(),
    ])
  })

  it('accepts a next-month result only while maxCursor allows that month', () => {
    const key = (cursor: string) => monthRangeFromCursor(cursor).from.getTime()
    const base = {
      startedEpoch: 1,
      startedCursor: '2026-08',
      epoch: 1,
      cursor: '2026-08',
      enabled: true,
      key: key('2026-09'),
      currentKey: key('2026-08'),
      now,
    }
    expect(acceptPrefetchResult({ ...base, maxCursor: '2026-10' })).toBe(true)
    expect(acceptPrefetchResult({ ...base, maxCursor: '2026-09' })).toBe(true)
    // Unset, null, or not after now: no next month.
    expect(acceptPrefetchResult(base)).toBe(false)
    expect(acceptPrefetchResult({ ...base, maxCursor: null })).toBe(false)
    expect(acceptPrefetchResult({ ...base, maxCursor: '2026-08' })).toBe(false)
    // The previous month is always fine.
    expect(acceptPrefetchResult({ ...base, key: key('2026-07'), maxCursor: null })).toBe(true)
  })

  it('lists missing neighbours up to maxCursor, and re-lists when it changes', () => {
    const key = (cursor: string) => monthRangeFromCursor(cursor).from.getTime()
    let cache = emptyMonthCache()
    expect(missingNeighbourKeys('2026-08', cache, now, null)).toEqual([key('2026-07')])
    expect(missingNeighbourKeys('2026-08', cache, now, '2026-09')).toEqual([
      key('2026-07'),
      key('2026-09'),
    ])
    cache = writeMonthCache(cache, key('2026-07'), rows(1), [key('2026-07'), key('2026-08')])
    expect(missingNeighbourKeys('2026-08', cache, now, null)).toEqual([])
    expect(missingNeighbourKeys('2026-08', cache, now, '2026-09')).toEqual([key('2026-09')])
    // Past the limit there is nothing further to fetch.
    expect(missingNeighbourKeys('2026-09', cache, now, '2026-09')).toEqual([key('2026-08')])
  })
})
