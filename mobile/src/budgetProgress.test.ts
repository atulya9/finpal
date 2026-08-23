import { describe, expect, it } from 'vitest'
import {
  currentBudgetWindow,
  monthBudgetWindow,
  progressFromSpend,
} from './budgetProgress'

const now = new Date(2026, 7, 15, 14, 30, 0) // 15 Aug 2026, local

function iso(y: number, m: number, d: number): string {
  return new Date(y, m, d).toISOString()
}

describe('currentBudgetWindow', () => {
  it('uses this calendar month for an active monthly budget', () => {
    const window = currentBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 7, 1), endsAt: null },
      now,
    )
    expect(window?.label).toBe('This month')
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('still says this month when the series started in a previous month', () => {
    const window = currentBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 0, 1), endsAt: null },
      now,
    )
    expect(window?.label).toBe('This month')
    expect(window?.from).toEqual(new Date(2026, 7, 1))
  })

  it('omits a monthly budget that has not started', () => {
    expect(
      currentBudgetWindow(
        { repeat: 'monthly', startsAt: iso(2026, 8, 1), endsAt: null },
        now,
      ),
    ).toBeNull()
  })

  it('omits a monthly budget after its end date', () => {
    expect(
      currentBudgetWindow(
        { repeat: 'monthly', startsAt: iso(2026, 7, 1), endsAt: iso(2026, 7, 10) },
        now,
      ),
    ).toBeNull()
  })

  it('includes the end date of a monthly series', () => {
    const window = currentBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 7, 1), endsAt: iso(2026, 7, 20) },
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 7, 21))
    expect(window?.label).toBe('1 Aug – 20 Aug')
  })

  it('clamps a mid-month start to that day', () => {
    const window = currentBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 7, 12), endsAt: null },
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 12))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
    expect(window?.label).toBe('12 Aug – 31 Aug')
  })

  it('uses the calendar year for an active yearly budget', () => {
    const window = currentBudgetWindow(
      { repeat: 'yearly', startsAt: iso(2026, 0, 1), endsAt: null },
      now,
    )
    expect(window?.label).toBe('2026')
    expect(window?.from).toEqual(new Date(2026, 0, 1))
    expect(window?.to).toEqual(new Date(2027, 0, 1))
  })

  it('clamps a yearly start after 1 Jan', () => {
    const window = currentBudgetWindow(
      { repeat: 'yearly', startsAt: iso(2026, 2, 15), endsAt: null },
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 2, 15))
    expect(window?.to).toEqual(new Date(2027, 0, 1))
    expect(window?.label).toBe('15 Mar – 31 Dec')
  })

  it('uses the custom start–end range', () => {
    const window = currentBudgetWindow(
      {
        repeat: 'none',
        startsAt: iso(2026, 7, 1),
        endsAt: iso(2026, 11, 31),
      },
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2027, 0, 1))
    expect(window?.label).toBe('1 Aug – 31 Dec')
  })

  it('omits a custom range that has not started', () => {
    expect(
      currentBudgetWindow(
        {
          repeat: 'none',
          startsAt: iso(2026, 8, 1),
          endsAt: iso(2026, 8, 30),
        },
        now,
      ),
    ).toBeNull()
  })

  it('omits a custom range that has ended', () => {
    expect(
      currentBudgetWindow(
        {
          repeat: 'none',
          startsAt: iso(2026, 6, 1),
          endsAt: iso(2026, 6, 31),
        },
        now,
      ),
    ).toBeNull()
  })

  it('includes the last day of a custom range', () => {
    const onLastDay = new Date(2026, 7, 31, 23, 0, 0)
    const window = currentBudgetWindow(
      { repeat: 'none', startsAt: iso(2026, 7, 1), endsAt: iso(2026, 7, 31) },
      onLastDay,
    )
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('rejects a custom budget without an end', () => {
    expect(
      currentBudgetWindow(
        { repeat: 'none', startsAt: iso(2026, 7, 1), endsAt: null },
        now,
      ),
    ).toBeNull()
  })

  it('returns null for an unreadable start', () => {
    expect(
      currentBudgetWindow(
        { repeat: 'monthly', startsAt: 'not-a-date', endsAt: null },
        now,
      ),
    ).toBeNull()
  })
})

describe('monthBudgetWindow', () => {
  const august = new Date(2026, 7, 1)

  it('uses the calendar month for a monthly budget', () => {
    const window = monthBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 0, 1), endsAt: null },
      august,
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
    expect(window?.label).toBe('This month')
  })

  it('names a past month instead of saying this month', () => {
    const window = monthBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 0, 1), endsAt: null },
      new Date(2026, 6, 1),
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 6, 1))
    expect(window?.to).toEqual(new Date(2026, 7, 1))
    expect(window?.label).toBe('Jul 2026')
  })

  it('omits a monthly budget that starts after the month', () => {
    expect(
      monthBudgetWindow(
        { repeat: 'monthly', startsAt: iso(2026, 8, 1), endsAt: null },
        august,
        now,
      ),
    ).toBeNull()
  })

  it('clips a mid-month start', () => {
    const window = monthBudgetWindow(
      { repeat: 'monthly', startsAt: iso(2026, 7, 12), endsAt: null },
      august,
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 12))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('includes a yearly budget as year-to-date through that month', () => {
    const window = monthBudgetWindow(
      { repeat: 'yearly', startsAt: iso(2026, 0, 1), endsAt: null },
      august,
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 0, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
    expect(window?.label).toBe('1 Jan – 31 Aug')
  })

  it('includes a custom range that overlaps the month', () => {
    const window = monthBudgetWindow(
      {
        repeat: 'none',
        startsAt: iso(2026, 6, 15),
        endsAt: iso(2026, 8, 10),
      },
      august,
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('omits a custom range that ended before the month', () => {
    expect(
      monthBudgetWindow(
        {
          repeat: 'none',
          startsAt: iso(2026, 5, 1),
          endsAt: iso(2026, 6, 31),
        },
        august,
        now,
      ),
    ).toBeNull()
  })
})

describe('progressFromSpend', () => {
  it('computes remaining and fill ratio', () => {
    expect(progressFromSpend(800_000, 380_000)).toEqual({
      spentPaise: 380_000,
      remainingPaise: 420_000,
      over: false,
      ratio: 380_000 / 800_000,
    })
  })

  it('marks overspend and clamps the bar to 100%', () => {
    expect(progressFromSpend(100_000, 150_000)).toEqual({
      spentPaise: 150_000,
      remainingPaise: -50_000,
      over: true,
      ratio: 1,
    })
  })

  it('treats a zero limit with spend as full', () => {
    expect(progressFromSpend(0, 50)).toMatchObject({ over: true, ratio: 1 })
  })
})
