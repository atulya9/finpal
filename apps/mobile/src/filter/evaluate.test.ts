import { describe, expect, it } from 'vitest'
import type { ManualTransaction } from '../types'
import {
  emptyFilter,
  isEmptyFilter,
  matchesFilter,
  parseFilter,
  resolveDateRange,
  type Filter,
} from './index'
import { budgetFilter } from './budget'
import type { BudgetRecord } from '../db/budgets'

function filter(partial: Partial<Filter> = {}): Filter {
  return { version: 1, ...partial }
}

function tx(partial: Partial<ManualTransaction> = {}): ManualTransaction {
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
    createdAt: new Date(2026, 7, 15, 12).toISOString(),
    ...partial,
    direction,
    kind: partial.kind ?? (direction === 'credit' ? 'income' : 'spend'),
  }
}

function at(year: number, month: number, day: number, hour = 12, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute).toISOString()
}

describe('resolveDateRange', () => {
  const august = new Date(2026, 7, 15, 14)

  it('resolves month, last month, and year', () => {
    expect(resolveDateRange({ preset: 'month' }, august)).toEqual({
      from: new Date(2026, 7, 1),
      to: new Date(2026, 8, 1),
    })
    expect(resolveDateRange({ preset: 'lastMonth' }, august)).toEqual({
      from: new Date(2026, 6, 1),
      to: new Date(2026, 7, 1),
    })
    expect(resolveDateRange({ preset: 'year' }, august)).toEqual({
      from: new Date(2026, 0, 1),
      to: new Date(2027, 0, 1),
    })
  })

  it('resolves a tax year to 1 April through 31 March, whatever the clock', () => {
    const range = { from: new Date(2026, 3, 1), to: new Date(2027, 3, 1) }
    expect(resolveDateRange({ preset: 'taxYear', year: '2026-27' }, august)).toEqual(range)
    expect(resolveDateRange({ preset: 'taxYear', year: '2026-27' }, new Date(2030, 0, 1))).toEqual(
      range,
    )
    expect(resolveDateRange({ preset: 'taxYear', year: '2025-26' }, august)).toEqual({
      from: new Date(2025, 3, 1),
      to: new Date(2026, 3, 1),
    })
  })

  it('matches nothing for a malformed tax year that bypassed parsing', () => {
    const bad = { preset: 'taxYear', year: '2026-28' } as unknown as Parameters<
      typeof resolveDateRange
    >[0]
    expect(resolveDateRange(bad)).toEqual({ from: new Date(0), to: new Date(0) })
  })

  it('keeps a custom end day and swaps a reversed range', () => {
    const forward = { preset: 'custom' as const, from: '2026-08-10', to: '2026-08-12' }
    const reversed = { preset: 'custom' as const, from: '2026-08-12', to: '2026-08-10' }
    const range = {
      from: new Date(2026, 7, 10),
      to: new Date(2026, 7, 13),
    }
    expect(resolveDateRange(forward)).toEqual(range)
    expect(resolveDateRange(reversed)).toEqual(range)
    expect(resolveDateRange({ preset: 'custom', from: '2026-08-10', to: '2026-08-10' })).toEqual({
      from: new Date(2026, 7, 10),
      to: new Date(2026, 7, 11),
    })
  })

  it('crosses the year boundary for month, last month, and year', () => {
    const newYear = new Date(2026, 0, 1, 0, 30)
    expect(resolveDateRange({ preset: 'month' }, newYear)).toEqual({
      from: new Date(2026, 0, 1),
      to: new Date(2026, 1, 1),
    })
    expect(resolveDateRange({ preset: 'lastMonth' }, newYear)).toEqual({
      from: new Date(2025, 11, 1),
      to: new Date(2026, 0, 1),
    })
    expect(resolveDateRange({ preset: 'year' }, newYear)).toEqual({
      from: new Date(2026, 0, 1),
      to: new Date(2027, 0, 1),
    })

    const nye = new Date(2025, 11, 31, 23, 30)
    expect(resolveDateRange({ preset: 'month' }, nye)).toEqual({
      from: new Date(2025, 11, 1),
      to: new Date(2026, 0, 1),
    })
    expect(resolveDateRange({ preset: 'lastMonth' }, nye)).toEqual({
      from: new Date(2025, 10, 1),
      to: new Date(2025, 11, 1),
    })
    expect(resolveDateRange({ preset: 'year' }, nye)).toEqual({
      from: new Date(2025, 0, 1),
      to: new Date(2026, 0, 1),
    })
  })
})

describe('matchesFilter', () => {
  it('ignores empty facets', () => {
    const row = tx({ category: 'Dining', labels: ['weekend'] })
    expect(matchesFilter(row, emptyFilter())).toBe(true)
    expect(
      matchesFilter(
        row,
        filter({
          kinds: [],
          accountIds: [],
          categoryIds: [],
          labelIds: [],
          merchants: [],
          instruments: [],
          ignored: [],
          review: [],
          amount: {},
        }),
      ),
    ).toBe(true)
  })

  it('ORs values inside a facet and ANDs facets', () => {
    const dining = tx({
      category: 'Dining',
      categoryId: 'cat-dining',
      labels: ['weekend'],
      labelIds: ['lab-weekend'],
      accountId: 'a1',
      amountPaise: 200,
    })
    expect(matchesFilter(dining, filter({ kinds: ['spend', 'income'] }))).toBe(true)
    expect(matchesFilter(tx({ kind: 'transfer' }), filter({ kinds: ['spend', 'income'] }))).toBe(
      false,
    )
    expect(
      matchesFilter(
        dining,
        filter({ categoryIds: ['cat-fuel', 'cat-dining'], labelIds: ['lab-work', 'lab-weekend'] }),
      ),
    ).toBe(true)
    expect(
      matchesFilter(dining, filter({ categoryIds: ['cat-dining'], labelIds: ['lab-work'] })),
    ).toBe(false)
    const narrow = filter({
      kinds: ['spend'],
      categoryIds: ['cat-dining'],
      accountIds: ['a1'],
      ignored: ['active'],
      review: ['confirmed'],
      amount: { minPaise: 100, maxPaise: 500 },
    })
    expect(matchesFilter(dining, narrow)).toBe(true)
    expect(matchesFilter(tx({ ...dining, amountPaise: 50 }), narrow)).toBe(false)
    expect(matchesFilter(tx({ ...dining, category: 'Fuel', categoryId: 'cat-fuel' }), narrow)).toBe(
      false,
    )
    expect(matchesFilter(tx({ ...dining, direction: 'credit', kind: 'income' }), narrow)).toBe(
      false,
    )
  })

  it('falls back unknown kind from direction', () => {
    expect(
      matchesFilter(tx({ kind: 'unknown', direction: 'credit' }), filter({ kinds: ['income'] })),
    ).toBe(true)
    expect(
      matchesFilter(tx({ kind: 'unknown', direction: 'credit' }), filter({ kinds: ['spend'] })),
    ).toBe(false)
    expect(
      matchesFilter(tx({ kind: 'unknown', direction: 'debit' }), filter({ kinds: ['spend'] })),
    ).toBe(true)
    expect(
      matchesFilter(tx({ kind: 'unknown', direction: 'debit' }), filter({ kinds: ['transfer'] })),
    ).toBe(false)
  })

  it('matches either side of a transfer only, category and label ids, and no category as a miss', () => {
    expect(
      matchesFilter(
        tx({ kind: 'transfer', counterpartyAccountId: 'acct-hdfc' }),
        filter({ accountIds: ['acct-hdfc'] }),
      ),
    ).toBe(true)
    // A spend paid from another account must not count for HDFC because of a stray counterparty.
    expect(
      matchesFilter(
        tx({ kind: 'spend', accountId: 'other', counterpartyAccountId: 'acct-hdfc' }),
        filter({ accountIds: ['acct-hdfc'] }),
      ),
    ).toBe(false)
    expect(matchesFilter(tx({ accountId: 'other' }), filter({ accountIds: ['acct-hdfc'] }))).toBe(
      false,
    )
    expect(
      matchesFilter(
        tx({ category: 'Meals', categoryId: 'cat-dining' }),
        filter({ categoryIds: ['cat-dining'] }),
      ),
    ).toBe(true)
    expect(matchesFilter(tx({ categoryId: null }), filter({ categoryIds: ['cat-dining'] }))).toBe(
      false,
    )
    expect(
      matchesFilter(tx({ categoryId: 'cat-fuel' }), filter({ categoryIds: ['cat-dining'] })),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ labels: ['Weekend'], labelIds: ['lab-weekend'] }),
        filter({ labelIds: ['lab-weekend', 'lab-work'] }),
      ),
    ).toBe(true)
    expect(matchesFilter(tx({ labelIds: [] }), filter({ labelIds: ['lab-weekend'] }))).toBe(false)
  })

  it('matches merchants case-insensitively and skips a null merchant', () => {
    expect(
      matchesFilter(
        tx({ merchant: ' Swiggy ' }),
        filter({ merchants: [{ op: 'is', value: 'swiggy' }] }),
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ merchant: 'Indian Oil' }),
        filter({ merchants: [{ op: 'is', value: 'swiggy' }] }),
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ merchant: 'Indian Oil' }),
        filter({ merchants: [{ op: 'contains', value: 'OIL' }] }),
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ merchant: 'Cafe Coffee' }),
        filter({
          merchants: [
            { op: 'is', value: 'nope' },
            { op: 'contains', value: 'coffee' },
          ],
        }),
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ merchant: null }),
        filter({ merchants: [{ op: 'contains', value: 'a' }] }),
      ),
    ).toBe(false)
  })

  it('drops blank merchant values and folds only ASCII, like SQLite', () => {
    expect(
      matchesFilter(tx({ merchant: null }), filter({ merchants: [{ op: 'is', value: '' }] })),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ merchant: 'Swiggy' }),
        filter({
          merchants: [
            { op: 'contains', value: '   ' },
            { op: 'is', value: 'zomato' },
          ],
        }),
      ),
    ).toBe(false)
    expect(isEmptyFilter(filter({ merchants: [{ op: 'contains', value: ' ' }] }))).toBe(true)
    expect(
      matchesFilter(tx({ merchant: 'CAFÉ' }), filter({ merchants: [{ op: 'is', value: 'café' }] })),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ merchant: 'Swiggy\t' }),
        filter({ merchants: [{ op: 'is', value: 'swiggy' }] }),
      ),
    ).toBe(false)
  })

  it('requires every amount bound', () => {
    expect(matchesFilter(tx({ amountPaise: 100 }), filter({ amount: { minPaise: 100 } }))).toBe(
      true,
    )
    expect(matchesFilter(tx({ amountPaise: 99 }), filter({ amount: { minPaise: 100 } }))).toBe(
      false,
    )
    expect(matchesFilter(tx({ amountPaise: 100 }), filter({ amount: { maxPaise: 100 } }))).toBe(
      true,
    )
    expect(matchesFilter(tx({ amountPaise: 101 }), filter({ amount: { maxPaise: 100 } }))).toBe(
      false,
    )
    expect(
      matchesFilter(tx({ amountPaise: 100 }), filter({ amount: { lessThanPaise: 100 } })),
    ).toBe(false)
    expect(matchesFilter(tx({ amountPaise: 99 }), filter({ amount: { lessThanPaise: 100 } }))).toBe(
      true,
    )
    expect(
      matchesFilter(tx({ amountPaise: 100 }), filter({ amount: { greaterThanPaise: 100 } })),
    ).toBe(false)
    expect(
      matchesFilter(tx({ amountPaise: 101 }), filter({ amount: { greaterThanPaise: 100 } })),
    ).toBe(true)
    expect(matchesFilter(tx({ amountPaise: 100 }), filter({ amount: { isPaise: 100 } }))).toBe(true)
    expect(matchesFilter(tx({ amountPaise: 100 }), filter({ amount: { isPaise: 101 } }))).toBe(
      false,
    )
    expect(matchesFilter(tx({ amountPaise: 0 }), filter({ amount: { minPaise: 0 } }))).toBe(true)
    expect(
      matchesFilter(
        tx({ amountPaise: 15 }),
        filter({
          amount: { minPaise: 10, maxPaise: 20, greaterThanPaise: 10, lessThanPaise: 20 },
        }),
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ amountPaise: 10 }),
        filter({ amount: { minPaise: 10, greaterThanPaise: 10 } }),
      ),
    ).toBe(false)
  })

  it('matches an instrument only when the row has one', () => {
    expect(matchesFilter(tx(), filter({ instruments: ['upi'] }))).toBe(false)
    expect(matchesFilter(tx({ instrument: null }), filter({ instruments: ['upi'] }))).toBe(false)
    expect(matchesFilter(tx({ instrument: 'upi' }), filter({ instruments: ['card', 'upi'] }))).toBe(
      true,
    )
  })

  it('treats both ignored or review values as no constraint', () => {
    expect(matchesFilter(tx({ ignored: false }), filter({ ignored: ['active'] }))).toBe(true)
    expect(matchesFilter(tx({ ignored: true }), filter({ ignored: ['active'] }))).toBe(false)
    expect(matchesFilter(tx({ ignored: true }), filter({ ignored: ['ignored'] }))).toBe(true)
    expect(matchesFilter(tx({ ignored: true }), filter({ ignored: ['active', 'ignored'] }))).toBe(
      true,
    )
    expect(matchesFilter(tx({ ignored: false }), filter({ ignored: ['active', 'ignored'] }))).toBe(
      true,
    )
    expect(matchesFilter(tx({ confirmed: false }), filter({ review: ['pending'] }))).toBe(true)
    expect(matchesFilter(tx({ confirmed: false }), filter({ review: ['confirmed'] }))).toBe(false)
    expect(matchesFilter(tx(), filter({ review: ['confirmed'] }))).toBe(true)
    expect(matchesFilter(tx(), filter({ review: ['pending'] }))).toBe(false)
    expect(
      matchesFilter(tx({ confirmed: true }), filter({ review: ['confirmed', 'pending'] })),
    ).toBe(true)
    expect(
      matchesFilter(tx({ confirmed: false }), filter({ review: ['confirmed', 'pending'] })),
    ).toBe(true)
  })

  it('includes a custom end day and excludes the next midnight', () => {
    const window = filter({
      date: { preset: 'custom', from: '2026-08-10', to: '2026-08-12' },
    })
    const reversed = filter({
      date: { preset: 'custom', from: '2026-08-12', to: '2026-08-10' },
    })
    expect(matchesFilter(tx({ createdAt: at(2026, 8, 10, 0, 0) }), window)).toBe(true)
    expect(matchesFilter(tx({ createdAt: at(2026, 8, 12, 23, 59) }), window)).toBe(true)
    expect(matchesFilter(tx({ createdAt: at(2026, 8, 13, 0, 0) }), window)).toBe(false)
    expect(matchesFilter(tx({ createdAt: at(2026, 8, 9, 23, 59) }), window)).toBe(false)
    expect(matchesFilter(tx({ createdAt: at(2026, 8, 12, 23, 59) }), reversed)).toBe(true)
    expect(matchesFilter(tx({ createdAt: at(2026, 8, 13, 0, 0) }), reversed)).toBe(false)
  })

  it('applies a tax year at 1 April local midnight', () => {
    const fy = filter({ date: { preset: 'taxYear', year: '2026-27' } })
    expect(matchesFilter(tx({ createdAt: at(2026, 3, 31, 23, 59) }), fy)).toBe(false)
    expect(matchesFilter(tx({ createdAt: at(2026, 4, 1, 0, 0) }), fy)).toBe(true)
    expect(matchesFilter(tx({ createdAt: at(2027, 3, 31, 23, 59) }), fy)).toBe(true)
    expect(matchesFilter(tx({ createdAt: at(2027, 4, 1, 0, 0) }), fy)).toBe(false)
  })

  it('applies month, last month, and year at the year boundary', () => {
    const january = new Date(2026, 0, 15)
    expect(
      matchesFilter(
        tx({ createdAt: at(2026, 1, 1, 0, 0) }),
        filter({ date: { preset: 'month' } }),
        january,
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ createdAt: at(2025, 12, 31, 23, 59) }),
        filter({ date: { preset: 'month' } }),
        january,
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ createdAt: at(2026, 2, 1, 0, 0) }),
        filter({ date: { preset: 'month' } }),
        january,
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ createdAt: at(2025, 12, 1, 0, 0) }),
        filter({ date: { preset: 'lastMonth' } }),
        january,
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ createdAt: at(2025, 11, 30, 23, 59) }),
        filter({ date: { preset: 'lastMonth' } }),
        january,
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ createdAt: at(2026, 1, 1, 0, 0) }),
        filter({ date: { preset: 'lastMonth' } }),
        january,
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ createdAt: at(2026, 12, 31, 23, 59) }),
        filter({ date: { preset: 'year' } }),
        january,
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ createdAt: at(2025, 12, 31, 23, 59) }),
        filter({ date: { preset: 'year' } }),
        january,
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ createdAt: at(2027, 1, 1, 0, 0) }),
        filter({ date: { preset: 'year' } }),
        january,
      ),
    ).toBe(false)

    const nye = new Date(2025, 11, 31, 23)
    expect(
      matchesFilter(
        tx({ createdAt: at(2025, 12, 31, 23, 0) }),
        filter({ date: { preset: 'month' } }),
        nye,
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ createdAt: at(2026, 1, 1, 0, 0) }),
        filter({ date: { preset: 'year' } }),
        nye,
      ),
    ).toBe(false)
  })
})

describe('parseFilter', () => {
  const original: Filter = {
    version: 1,
    date: { preset: 'custom', from: '2024-02-29', to: '2024-03-01' },
    kinds: ['spend', 'transfer'],
    accountIds: ['acct-hdfc'],
    categoryIds: ['cat-food', 'cat-fuel'],
    labelIds: ['lab-weekend'],
    merchants: [
      { op: 'is', value: 'Swiggy' },
      { op: 'contains', value: 'oil' },
    ],
    amount: {
      minPaise: 0,
      maxPaise: 100,
      lessThanPaise: 101,
      greaterThanPaise: -1,
      isPaise: 50,
    },
    instruments: ['upi', 'card'],
    ignored: ['active'],
    review: ['pending'],
  }

  it('round-trips through JSON and drops unknown keys', () => {
    expect(parseFilter(JSON.parse(JSON.stringify(original)))).toEqual(original)
    expect(parseFilter({ version: 1, kinds: [] })).toEqual({ version: 1, kinds: [] })
    expect(parseFilter({ version: 1, extra: { nope: true }, kinds: ['spend'] })).toEqual({
      version: 1,
      kinds: ['spend'],
    })
    expect(parseFilter({ version: 1, categoryNames: ['Food'], labelNames: ['weekend'] })).toEqual({
      version: 1,
    })
    expect(
      parseFilter({ version: 1, date: { preset: 'month', from: 'nope' }, leftover: 1 }),
    ).toEqual({ version: 1, date: { preset: 'month' } })
    expect(parseFilter({ version: 1, amount: { minPaise: 10, foo: 1 } })).toEqual({
      version: 1,
      amount: { minPaise: 10 },
    })
    expect(
      parseFilter({
        version: 1,
        merchants: [{ op: 'contains', value: 'oil', extra: true }],
      }),
    ).toEqual({ version: 1, merchants: [{ op: 'contains', value: 'oil' }] })
    expect(parseFilter({ version: 1, match: () => false })).toEqual({ version: 1 })
  })

  it('reads a tax-year date and drops extra keys', () => {
    const stored = { version: 1, date: { preset: 'taxYear', year: '2026-27', from: 'x' } }
    expect(parseFilter(JSON.parse(JSON.stringify(stored)))).toEqual({
      version: 1,
      date: { preset: 'taxYear', year: '2026-27' },
    })
  })

  it('still reads every date shape stored before the tax-year preset', () => {
    for (const date of [
      { preset: 'month' },
      { preset: 'lastMonth' },
      { preset: 'year' },
      { preset: 'custom', from: '2026-08-10', to: '2026-08-12' },
    ]) {
      expect(parseFilter(JSON.parse(JSON.stringify({ version: 1, date })))).toEqual({
        version: 1,
        date,
      })
    }
  })

  it('rejects a bad shape', () => {
    expect(parseFilter(undefined)).toBeNull()
    expect(parseFilter(null)).toBeNull()
    expect(parseFilter('1')).toBeNull()
    expect(parseFilter([])).toBeNull()
    expect(parseFilter({})).toBeNull()
    expect(parseFilter({ version: 2 })).toBeNull()
    expect(parseFilter({ version: '1' })).toBeNull()
    expect(parseFilter({ version: 1, kinds: ['unknown'] })).toBeNull()
    expect(parseFilter({ version: 1, kinds: 'spend' })).toBeNull()
    expect(parseFilter({ version: 1, accountIds: [1] })).toBeNull()
    // eslint-disable-next-line no-sparse-arrays
    expect(parseFilter({ version: 1, accountIds: ['a', , 'b'] })).toBeNull()
    expect(
      parseFilter({
        version: 1,
        merchants: [
          { op: 'is', value: '  ' },
          { op: 'contains', value: 'oil' },
        ],
      }),
    ).toEqual({ version: 1, merchants: [{ op: 'contains', value: 'oil' }] })
    expect(parseFilter({ version: 1, date: { preset: 'week' } })).toBeNull()
    expect(parseFilter({ version: 1, date: { preset: 'taxYear' } })).toBeNull()
    expect(parseFilter({ version: 1, date: { preset: 'taxYear', year: '2026-28' } })).toBeNull()
    expect(parseFilter({ version: 1, date: { preset: 'taxYear', year: 2026 } })).toBeNull()
    expect(parseFilter({ version: 1, date: { preset: 'taxYear', year: 'FY27' } })).toBeNull()
    expect(parseFilter({ version: 1, date: null })).toBeNull()
    expect(
      parseFilter({
        version: 1,
        date: { preset: 'custom', from: '2026-02-31', to: '2026-03-01' },
      }),
    ).toBeNull()
    expect(
      parseFilter({
        version: 1,
        date: { preset: 'custom', from: '2026-01-01' },
      }),
    ).toBeNull()
    expect(
      parseFilter({
        version: 1,
        date: { preset: 'custom', from: '2026-08-01', to: '08-02' },
      }),
    ).toBeNull()
    expect(parseFilter({ version: 1, amount: { minPaise: '1' } })).toBeNull()
    expect(parseFilter({ version: 1, amount: { minPaise: 1.5 } })).toBeNull()
    expect(parseFilter({ version: 1, amount: { minPaise: Number.NaN } })).toBeNull()
    expect(parseFilter({ version: 1, merchants: [{ op: 'regex', value: 'a' }] })).toBeNull()
    expect(parseFilter({ version: 1, merchants: [{ op: 'is', value: 1 }] })).toBeNull()
    expect(parseFilter({ version: 1, instruments: ['bitcoin'] })).toBeNull()
    expect(parseFilter({ version: 1, ignored: ['hidden'] })).toBeNull()
    expect(parseFilter({ version: 1, review: ['done'] })).toBeNull()
  })
})

describe('isEmptyFilter', () => {
  it('is empty only when nothing constrains', () => {
    expect(isEmptyFilter(emptyFilter())).toBe(true)
    expect(isEmptyFilter(filter({ kinds: [] }))).toBe(true)
    expect(isEmptyFilter(filter({ ignored: ['active', 'ignored'] }))).toBe(true)
    expect(isEmptyFilter(filter({ review: ['confirmed', 'pending'] }))).toBe(true)
    expect(isEmptyFilter(filter({ amount: {} }))).toBe(true)
    expect(isEmptyFilter(filter({ date: { preset: 'month' } }))).toBe(false)
    expect(isEmptyFilter(filter({ ignored: ['active'] }))).toBe(false)
    expect(isEmptyFilter(filter({ amount: { isPaise: 0 } }))).toBe(false)
    expect(isEmptyFilter(filter({ merchants: [{ op: 'is', value: '' }] }))).toBe(true)
    expect(isEmptyFilter(filter({ merchants: [{ op: 'is', value: 'swiggy' }] }))).toBe(false)
  })
})

describe('budgetFilter', () => {
  function budget(partial: Partial<BudgetRecord> & Pick<BudgetRecord, 'id'>): BudgetRecord {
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
      filter:
        partial.filter ??
        filter({
          kinds: ['spend'],
          ignored: ['active'],
          review: ['confirmed'],
          ...(categories.length > 0
            ? { categoryIds: categories.map((category) => category.id) }
            : {}),
          ...(accounts.length > 0 ? { accountIds: accounts.map((account) => account.id) } : {}),
          ...(labels.length > 0 ? { labelIds: labels.map((label) => label.id) } : {}),
        }),
    }
  }

  const overall = budget({ id: 'b-all' })
  const dining = budget({
    id: 'b-food',
    categories: [{ id: 'c1', name: 'Dining', emoji: null }],
  })
  const tagged = budget({ id: 'b-tag', labels: [{ id: 'l1', name: 'weekend' }] })

  it('builds spend that is active and confirmed, without a date', () => {
    expect(budgetFilter(overall)).toEqual({
      version: 1,
      kinds: ['spend'],
      ignored: ['active'],
      review: ['confirmed'],
    })
    expect(budgetFilter(dining).categoryIds).toEqual(['c1'])
    expect(budgetFilter(tagged).labelIds).toEqual(['l1'])
    expect(budgetFilter(overall).date).toBeUndefined()
  })

  it('matches any of several categories and any of several accounts, ANDed', () => {
    const needs = budget({
      id: 'b-needs',
      categories: [
        { id: 'c-rent', name: 'Rent', emoji: null },
        { id: 'c-bills', name: 'Bills', emoji: null },
      ],
      accounts: [
        {
          id: 'a-hdfc',
          name: 'HDFC',
          institution: null,
          last4: null,
          type: 'bank',
          iconKey: null,
          emoji: null,
        },
        {
          id: 'a-card',
          name: 'Card',
          institution: null,
          last4: null,
          type: 'credit_card',
          iconKey: null,
          emoji: null,
        },
      ],
    })
    const hit = (partial: Partial<ManualTransaction>) =>
      matchesFilter(tx(partial), budgetFilter(needs))
    expect(hit({ categoryId: 'c-rent', accountId: 'a-hdfc' })).toBe(true)
    expect(hit({ categoryId: 'c-bills', accountId: 'a-card' })).toBe(true)
    expect(hit({ categoryId: 'c-rent', accountId: 'a-cash' })).toBe(false)
    expect(hit({ categoryId: 'c-food', accountId: 'a-hdfc' })).toBe(false)
    expect(hit({ categoryId: null, accountId: 'a-hdfc' })).toBe(false)
    expect(hit({ categoryId: 'c-rent', accountId: null })).toBe(false)
  })

  it('matches the same rows a budget used to count', () => {
    expect(
      matchesFilter(
        tx({ category: 'Dining', categoryId: 'c1', confirmed: false }),
        budgetFilter(dining),
      ),
    ).toBe(false)
    expect(
      matchesFilter(
        tx({ category: 'Dining', categoryId: 'c1', ignored: true }),
        budgetFilter(dining),
      ),
    ).toBe(false)
    expect(matchesFilter(tx({ direction: 'credit' }), budgetFilter(overall))).toBe(false)
    expect(
      matchesFilter(tx({ category: 'Fuel', categoryId: 'c-fuel' }), budgetFilter(overall)),
    ).toBe(true)
    expect(matchesFilter(tx({ kind: 'transfer' }), budgetFilter(overall))).toBe(false)
    expect(matchesFilter(tx({ category: 'Dining', categoryId: 'c1' }), budgetFilter(dining))).toBe(
      true,
    )
    expect(matchesFilter(tx({ category: 'Meals', categoryId: 'c1' }), budgetFilter(dining))).toBe(
      true,
    )
    expect(
      matchesFilter(tx({ category: 'Fuel', categoryId: 'c-fuel' }), budgetFilter(dining)),
    ).toBe(false)
    expect(matchesFilter(tx({ labels: ['weekend'], labelIds: ['l1'] }), budgetFilter(tagged))).toBe(
      true,
    )
    expect(
      matchesFilter(tx({ labels: ['work'], labelIds: ['l-work'] }), budgetFilter(tagged)),
    ).toBe(false)
    expect(matchesFilter(tx({ kind: 'unknown', direction: 'debit' }), budgetFilter(overall))).toBe(
      true,
    )
    expect(matchesFilter(tx({ kind: 'unknown', direction: 'credit' }), budgetFilter(overall))).toBe(
      false,
    )
    const both = budget({
      id: 'b-both',
      categories: [{ id: 'c1', name: 'Dining', emoji: null }],
      labels: [{ id: 'l1', name: 'weekend' }],
    })
    expect(
      matchesFilter(
        tx({ category: 'Dining', categoryId: 'c1', labels: ['weekend'], labelIds: ['l1'] }),
        budgetFilter(both),
      ),
    ).toBe(true)
    expect(
      matchesFilter(
        tx({ category: 'Dining', categoryId: 'c1', labels: ['work'], labelIds: ['l-work'] }),
        budgetFilter(both),
      ),
    ).toBe(false)
  })
})
