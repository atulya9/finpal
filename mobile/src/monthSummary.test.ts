import { describe, expect, it } from 'vitest'
import {
  UNKNOWN_CATEGORY,
  buildMonthSummaries,
  calendarYear,
  calendarYearsFromTimestamps,
  historyYears,
  monthBucket,
  monthKey,
  monthsThrough,
  summarizeMonth,
  yearBuckets,
} from './monthSummary'
import type { ManualTransaction } from './types'

const now = new Date(2026, 7, 15, 14, 0, 0)

function at(y: number, m: number, d: number, h = 12): string {
  return new Date(y, m, d, h).toISOString()
}

function tx(
  partial: Partial<ManualTransaction> & Pick<ManualTransaction, 'amountPaise' | 'createdAt'>,
): ManualTransaction {
  const direction = partial.direction ?? 'debit'
  return {
    id: partial.id ?? `t-${partial.createdAt}`,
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
    ...partial,
    direction,
    kind: partial.kind ?? (direction === 'credit' ? 'income' : 'spend'),
  }
}

describe('monthsThrough', () => {
  it('lists each calendar month from first to last', () => {
    const months = monthsThrough(new Date(2026, 5, 20), new Date(2026, 7, 2))
    expect(months.map((m) => m.key)).toEqual(['2026-06', '2026-07', '2026-08'])
  })
})

describe('yearBuckets', () => {
  const keys = (year: number, max?: string | null) => yearBuckets(year, now, max).map((m) => m.key)

  it('stops at the current month without a later transaction', () => {
    expect(keys(2026)).toHaveLength(8)
    expect(keys(2026, null).at(-1)).toBe('2026-08')
    expect(keys(2026, '2026-05').at(-1)).toBe('2026-08')
    expect(keys(2025)).toHaveLength(12)
  })

  it('runs through the latest transaction month in the current year', () => {
    expect(keys(2026, '2026-11').at(-1)).toBe('2026-11')
    expect(keys(2026, '2026-11')).toHaveLength(11)
  })

  it('shows a future year up to its latest month, and the years before whole', () => {
    expect(keys(2027, '2027-02')).toEqual(['2027-01', '2027-02'])
    expect(keys(2026, '2027-02')).toHaveLength(12)
  })
})

describe('historyYears', () => {
  it('is newest first and always has the current year', () => {
    expect(historyYears([2025, 2027, 2024], 2026)).toEqual([2027, 2026, 2025, 2024])
    expect(historyYears([2024], 2026)).toEqual([2026, 2024])
    expect(historyYears([], 2026)).toEqual([2026])
  })
})

describe('summarizeMonth in a later month', () => {
  it('counts the whole month for the daily average', () => {
    const [bucket] = yearBuckets(2026, now, '2026-10').slice(-1)
    const summary = summarizeMonth(
      [tx({ amountPaise: 3100_00, createdAt: at(2026, 9, 5) })],
      bucket!,
      now,
    )
    expect(summary.dayCount).toBe(31)
    expect(summary.dailySpendPaise).toBe(100_00)
  })
})

describe('monthKey', () => {
  it('pads the month', () => {
    expect(monthKey(new Date(2026, 0, 5))).toBe('2026-01')
    expect(monthKey(new Date(2026, 7, 1))).toBe('2026-08')
  })
})

describe('buildMonthSummaries', () => {
  it('returns nothing when every row is ignored or missing', () => {
    expect(buildMonthSummaries([], now)).toEqual([])
    expect(
      buildMonthSummaries(
        [tx({ amountPaise: 500_00, createdAt: at(2026, 7, 2), ignored: true })],
        now,
      ),
    ).toEqual([])
  })

  it('fills months from the first txn through now, newest first', () => {
    const summaries = buildMonthSummaries(
      [
        tx({
          id: 'jun',
          amountPaise: 100_00,
          createdAt: at(2026, 5, 10),
        }),
        tx({
          id: 'aug-in',
          amountPaise: 1_000_00,
          direction: 'credit',
          createdAt: at(2026, 7, 3),
        }),
        tx({
          id: 'aug-out',
          amountPaise: 200_00,
          createdAt: at(2026, 7, 4),
        }),
      ],
      now,
    )
    expect(summaries.map((s) => s.bucket.key)).toEqual(['2026-08', '2026-07', '2026-06'])
    const august = summaries[0]!
    expect(august.incomePaise).toBe(1_000_00)
    expect(august.spendPaise).toBe(200_00)
    expect(august.netPaise).toBe(800_00)
    expect(august.txnCount).toBe(2)
    expect(summaries[1]!.txnCount).toBe(0)
    expect(summaries[2]!.spendPaise).toBe(100_00)
  })

  it('skips an unconfirmed review in totals', () => {
    const [august] = buildMonthSummaries(
      [
        tx({ amountPaise: 300_00, createdAt: at(2026, 7, 2) }),
        tx({
          id: 'review',
          amountPaise: 900_00,
          createdAt: at(2026, 7, 3),
          kind: 'unknown',
          confirmed: false,
        }),
      ],
      now,
    )
    expect(august?.spendPaise).toBe(300_00)
    expect(august?.txnCount).toBe(1)
  })

  it('skips ignored rows in totals', () => {
    const [august] = buildMonthSummaries(
      [
        tx({ amountPaise: 300_00, createdAt: at(2026, 7, 2) }),
        tx({
          id: 'ign',
          amountPaise: 900_00,
          createdAt: at(2026, 7, 3),
          ignored: true,
        }),
      ],
      now,
    )
    expect(august?.spendPaise).toBe(300_00)
    expect(august?.txnCount).toBe(1)
  })

  it('rolls spend by category, label, and account', () => {
    const [august] = buildMonthSummaries(
      [
        tx({
          id: 'food',
          amountPaise: 400_00,
          category: 'food',
          categoryEmoji: '🍽️',
          labels: ['weekend', 'goa'],
          accountId: 'a1',
          accountName: 'HDFC Bank',
          accountInstitution: 'HDFC',
          accountIconKey: 'hdfc',
          accountType: 'bank',
          createdAt: at(2026, 7, 2),
        }),
        tx({
          id: 'salary',
          amountPaise: 5_000_00,
          direction: 'credit',
          category: 'salary',
          accountId: 'a1',
          accountName: 'HDFC Bank',
          accountInstitution: 'HDFC',
          accountIconKey: 'hdfc',
          accountType: 'bank',
          createdAt: at(2026, 7, 1),
        }),
        tx({
          id: 'cash',
          amountPaise: 50_00,
          createdAt: at(2026, 7, 5),
        }),
      ],
      now,
    )
    expect(august?.uncategorizedSpendPaise).toBe(50_00)
    expect(august?.categories.map((c) => c.name)).toEqual(['salary', 'food', UNKNOWN_CATEGORY])
    expect(august?.categories[1]).toMatchObject({
      name: 'food',
      emoji: '🍽️',
      spendPaise: 400_00,
    })
    expect(august?.labels).toEqual([
      { name: 'goa', spendPaise: 400_00, incomePaise: 0 },
      { name: 'weekend', spendPaise: 400_00, incomePaise: 0 },
    ])
    expect(august?.accounts).toEqual([
      expect.objectContaining({
        id: 'a1',
        name: 'HDFC Bank',
        incomePaise: 5_000_00,
        spendPaise: 400_00,
      }),
      expect.objectContaining({
        id: null,
        name: 'No account',
        spendPaise: 50_00,
      }),
    ])
  })

  it('keeps transfers out of spend, income, and net', () => {
    const [august] = buildMonthSummaries(
      [
        tx({
          id: 'food',
          amountPaise: 200_00,
          createdAt: at(2026, 7, 2),
        }),
        tx({
          id: 'sip',
          amountPaise: 5_000_00,
          kind: 'transfer',
          category: 'mutual fund',
          createdAt: at(2026, 7, 3),
        }),
        tx({
          id: 'move',
          amountPaise: 1_000_00,
          kind: 'transfer',
          createdAt: at(2026, 7, 4),
        }),
      ],
      now,
    )
    expect(august?.spendPaise).toBe(200_00)
    expect(august?.incomePaise).toBe(0)
    expect(august?.netPaise).toBe(-200_00)
    expect(august?.transferredPaise).toBe(6_000_00)
    expect(august?.txnCount).toBe(3)
    expect(august?.categories.map((c) => c.name)).toEqual([UNKNOWN_CATEGORY])
  })

  it('always keeps an Unknown category at the end', () => {
    const [august] = buildMonthSummaries(
      [
        tx({
          amountPaise: 250_00,
          category: 'food',
          createdAt: at(2026, 7, 4),
        }),
      ],
      now,
    )
    expect(august?.categories.map((c) => c.name)).toEqual(['food', UNKNOWN_CATEGORY])
    expect(august?.categories.at(-1)).toMatchObject({
      name: UNKNOWN_CATEGORY,
      spendPaise: 0,
    })
  })
})

describe('monthBucket', () => {
  it('names the month', () => {
    const bucket = monthBucket(new Date(2026, 7, 20))
    expect(bucket.key).toBe('2026-08')
    expect(bucket.from).toEqual(new Date(2026, 7, 1))
    expect(bucket.to).toEqual(new Date(2026, 8, 1))
    expect(bucket.title).toMatch(/August/i)
  })
})

describe('calendarYearsFromTimestamps', () => {
  it('uses the local calendar year, not the UTC prefix', () => {
    const local = new Date(2026, 0, 1, 0, 30, 0)
    const iso = local.toISOString()
    expect(calendarYear(iso)).toBe(2026)
    const utcYear = Number(iso.slice(0, 4))
    if (utcYear !== 2026) expect(calendarYear(iso)).not.toBe(utcYear)
  })

  it('returns unique years, newest first', () => {
    const early = new Date(2024, 0, 2, 1).toISOString()
    const late = new Date(2026, 11, 31, 23).toISOString()
    expect(calendarYearsFromTimestamps([early, late, early, 'not-a-date'])).toEqual([2026, 2024])
  })
})
