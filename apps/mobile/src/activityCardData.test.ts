import { describe, expect, it } from 'vitest'
import {
  breakdownBy,
  cardLoadWindow,
  cardWindow,
  cashFlow,
  monthTrend,
  rowsForCard,
  spendBreakdown,
  trendBuckets,
  trendMonths,
  trendWindow,
} from './activityCardData'
import { newActivityCard } from './activityCards'
import { FILTER_VERSION, type Filter } from './filter'
import type { ManualTransaction } from './types'

function tx(partial: Partial<ManualTransaction>): ManualTransaction {
  const direction = partial.direction ?? 'debit'
  return {
    id: 't1',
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
    createdAt: new Date(2026, 10, 10).toISOString(),
    ...partial,
    direction,
    kind: partial.kind ?? (direction === 'credit' ? 'income' : 'spend'),
  }
}

const now = new Date(2026, 10, 14, 12)
const ms = (y: number, m: number, d = 1) => new Date(y, m, d).getTime()
const october = { from: ms(2026, 9), to: ms(2026, 10) }

describe('activity card data', () => {
  it('reads the screen, or its own month, last month or year', () => {
    expect(cardWindow('screen', october, now)).toEqual(october)
    expect(cardWindow('month', october, now)).toEqual({ from: ms(2026, 10), to: ms(2026, 11) })
    expect(cardWindow('lastMonth', october, now)).toEqual(october)
    expect(cardWindow('year', october, now)).toEqual({ from: ms(2026, 0), to: ms(2027, 0) })
  })

  it('ends a trend at the month on screen, never past this month', () => {
    expect(trendBuckets(october, 3, now).map((bucket) => bucket.key)).toEqual([
      '2026-08',
      '2026-09',
      '2026-10',
    ])
    const year = cardWindow('year', october, now)
    expect(trendBuckets(year, 2, now).map((bucket) => bucket.key)).toEqual(['2026-10', '2026-11'])
    expect(trendWindow(october, 3, now)).toEqual({ from: ms(2026, 7), to: ms(2026, 10) })
    // Across a year boundary.
    const january = { from: ms(2026, 0), to: ms(2026, 1) }
    expect(trendBuckets(january, 3, now).map((bucket) => bucket.key)).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
    ])
  })

  it('keeps the rows in the window that the list matches, ignoring the list period', () => {
    const rows = [
      tx({ id: 'in', categoryId: 'food', createdAt: new Date(2026, 9, 5).toISOString() }),
      tx({ id: 'other', categoryId: 'fuel', createdAt: new Date(2026, 9, 6).toISOString() }),
      tx({ id: 'late', categoryId: 'food', createdAt: new Date(2026, 10, 1).toISOString() }),
    ]
    const list: Filter = {
      version: FILTER_VERSION,
      date: { preset: 'year' },
      categoryIds: ['food'],
    }
    expect(rowsForCard(rows, october, null).map((row) => row.id)).toEqual(['in', 'other'])
    expect(rowsForCard(rows, october, list).map((row) => row.id)).toEqual(['in'])
  })

  it('sizes the cash flow bars against the larger side', () => {
    const flow = cashFlow([
      tx({ amountPaise: 300_00 }),
      tx({ direction: 'credit', amountPaise: 1200_00 }),
      tx({ amountPaise: 999_00, ignored: true }),
    ])
    expect(flow).toMatchObject({ income: 1200_00, spend: 300_00, net: 900_00 })
    expect([flow.incomeShare, flow.spendShare]).toEqual([1, 0.25])
    expect(cashFlow([])).toMatchObject({ incomeShare: 0, spendShare: 0, net: 0 })
  })

  it('splits spend by category and folds the tail into Other', () => {
    const rows = [
      tx({ category: 'Food', amountPaise: 500_00 }),
      tx({ category: 'food ', amountPaise: 100_00 }),
      tx({ category: 'Fuel', amountPaise: 400_00 }),
      tx({ category: '', amountPaise: 300_00 }),
      tx({ category: 'Rent', amountPaise: 200_00 }),
      tx({ category: 'Gym', amountPaise: 50_00 }),
      tx({ category: 'Tea', amountPaise: 25_00 }),
      tx({ category: 'Pay', direction: 'credit', amountPaise: 9000_00 }),
    ]
    expect(spendBreakdown(rows, 'category', 3)).toEqual([
      { name: 'Food', spendPaise: 600_00, unknown: false },
      { name: 'Fuel', spendPaise: 400_00, unknown: false },
      { name: 'Unknown', spendPaise: 300_00, unknown: true },
      { name: 'Other', spendPaise: 275_00, unknown: false },
    ])
    // One part past the limit is shown as itself rather than as "Other".
    expect(spendBreakdown(rows.slice(0, 5), 'category', 3).map((part) => part.name)).toEqual([
      'Food',
      'Fuel',
      'Unknown',
      'Rent',
    ])
  })

  it('splits spend by label and by account', () => {
    const rows = [
      tx({ labels: ['trip', 'work'], accountName: 'Cash', amountPaise: 100_00 }),
      tx({ labels: [], accountName: '', amountPaise: 40_00 }),
    ]
    expect(spendBreakdown(rows, 'label')).toEqual([
      { name: 'trip', spendPaise: 100_00, unknown: false },
      { name: 'work', spendPaise: 100_00, unknown: false },
      { name: 'No label', spendPaise: 40_00, unknown: true },
    ])
    expect(spendBreakdown(rows, 'account').map((part) => part.name)).toEqual(['Cash', 'No account'])
  })

  it('totals each month of a trend', () => {
    const rows = [
      tx({ amountPaise: 100_00, createdAt: new Date(2026, 8, 3).toISOString() }),
      tx({ amountPaise: 250_00, createdAt: new Date(2026, 9, 3).toISOString() }),
      tx({
        amountPaise: 50_00,
        direction: 'credit',
        createdAt: new Date(2026, 9, 4).toISOString(),
      }),
    ]
    expect(
      monthTrend(rows, trendBuckets(october, 3, now), now).map((point) => [
        point.key,
        point.spendPaise,
        point.incomePaise,
      ]),
    ).toEqual([
      ['2026-08', 0, 0],
      ['2026-09', 100_00, 0],
      ['2026-10', 250_00, 50_00],
    ])
  })

  it('knows which rows each card needs', () => {
    expect(cardLoadWindow(newActivityCard('budgets', 'b'), october, now)).toBe(null)
    expect(cardLoadWindow(newActivityCard('balances', 'a'), october, now)).toBe(null)
    expect(cardLoadWindow(newActivityCard('cashFlow', 'c'), october, now)).toEqual(october)
    expect(
      cardLoadWindow({ ...newActivityCard('trend', 't'), options: { months: 3 } }, october, now),
    ).toEqual({ from: ms(2026, 7), to: ms(2026, 10) })
  })

  it('reads card options with a safe default', () => {
    expect(trendMonths(newActivityCard('trend', 't'))).toBe(6)
    expect(breakdownBy({ ...newActivityCard('breakdown', 'b'), options: { by: 'account' } })).toBe(
      'account',
    )
    expect(breakdownBy({ ...newActivityCard('breakdown', 'b'), options: { by: 'x' } })).toBe(
      'category',
    )
  })
})
