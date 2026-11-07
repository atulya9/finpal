import { describe, expect, it } from 'vitest'
import {
  currentBudgetWindow,
  describeSchedule,
  formatBudgetWhen,
  inferEvery,
  localDayIso,
  monthBudgetWindow,
  presetRange,
  type BudgetSchedule,
} from './budgetSchedule'

const now = new Date(2026, 7, 15, 14, 30, 0) // 15 Aug 2026, local

function iso(year: number, month: number, day: number): string {
  return new Date(year, month, day).toISOString()
}

/** Stored shape a monthly, yearly, or one-off budget has after it is saved. */
function legacy(repeat: string, startsAt: string, endsAt: string | null): BudgetSchedule {
  const start = new Date(startsAt)
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const end = endsAt ? new Date(endsAt) : null
  const endDay = end ? new Date(end.getFullYear(), end.getMonth(), end.getDate()) : null
  if (repeat === 'none') {
    return schedule({
      startsAt: localDayIso(startDay),
      endsAt: localDayIso(endDay ?? startDay),
      every: 'span',
      repeats: false,
    })
  }
  if (repeat === 'yearly') {
    const yearStart = new Date(startDay.getFullYear(), 0, 1)
    return schedule({
      startsAt: localDayIso(yearStart),
      endsAt: localDayIso(new Date(startDay.getFullYear(), 11, 31)),
      every: 'year',
      activeFrom: startDay.getTime() > yearStart.getTime() ? localDayIso(startDay) : null,
      untilAt: endDay ? localDayIso(endDay) : null,
    })
  }
  const monthStart = new Date(startDay.getFullYear(), startDay.getMonth(), 1)
  return schedule({
    startsAt: localDayIso(monthStart),
    endsAt: localDayIso(new Date(startDay.getFullYear(), startDay.getMonth() + 1, 0)),
    every: 'month',
    activeFrom: startDay.getTime() > monthStart.getTime() ? localDayIso(startDay) : null,
    untilAt: endDay ? localDayIso(endDay) : null,
  })
}

function schedule(
  partial: Partial<BudgetSchedule> & Pick<BudgetSchedule, 'startsAt' | 'endsAt' | 'every'>,
): BudgetSchedule {
  return {
    repeats: true,
    activeFrom: null,
    untilAt: null,
    ...partial,
  }
}

describe('currentBudgetWindow', () => {
  it('uses this calendar month for an active monthly budget', () => {
    const window = currentBudgetWindow(legacy('monthly', iso(2026, 7, 1), null), now)
    expect(window?.label).toBe('This month')
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('still says this month when the series started in a previous month', () => {
    const window = currentBudgetWindow(legacy('monthly', iso(2026, 0, 1), null), now)
    expect(window?.label).toBe('This month')
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('applies a recurring monthly budget before its reference month', () => {
    expect(currentBudgetWindow(legacy('monthly', iso(2026, 8, 1), null), now)).toMatchObject({
      from: new Date(2026, 7, 1),
      to: new Date(2026, 8, 1),
      label: 'This month',
    })
  })

  it('respects an explicit first active day even with repeating windows', () => {
    const stored = legacy('monthly', iso(2026, 8, 12), null)
    expect(currentBudgetWindow(stored, now)).toBeNull()
    expect(monthBudgetWindow(stored, new Date(2026, 7, 1), now)).toBeNull()
  })

  it('omits a monthly budget after its end date', () => {
    expect(
      currentBudgetWindow(legacy('monthly', iso(2026, 7, 1), iso(2026, 7, 10)), now),
    ).toBeNull()
  })

  it('includes the end date of a monthly series', () => {
    const window = currentBudgetWindow(legacy('monthly', iso(2026, 7, 1), iso(2026, 7, 20)), now)
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 7, 21))
    expect(window?.label).toBe('1 Aug – 20 Aug')
  })

  it('clips a mid-month start, then uses the whole next month', () => {
    const stored = legacy('monthly', iso(2026, 7, 12), null)
    const first = currentBudgetWindow(stored, now)
    expect(first?.from).toEqual(new Date(2026, 7, 12))
    expect(first?.to).toEqual(new Date(2026, 8, 1))
    expect(first?.label).toBe('12 Aug – 31 Aug')
    const next = currentBudgetWindow(stored, new Date(2026, 8, 15))
    expect(next?.from).toEqual(new Date(2026, 8, 1))
    expect(next?.to).toEqual(new Date(2026, 9, 1))
    expect(next?.label).toBe('This month')
  })

  it('uses the calendar year for an active yearly budget', () => {
    const window = currentBudgetWindow(legacy('yearly', iso(2026, 0, 1), null), now)
    expect(window?.label).toBe('2026')
    expect(window?.from).toEqual(new Date(2026, 0, 1))
    expect(window?.to).toEqual(new Date(2027, 0, 1))
  })

  it('clips a yearly start, then uses the whole next year', () => {
    const stored = legacy('yearly', iso(2026, 2, 15), null)
    const first = currentBudgetWindow(stored, now)
    expect(first?.from).toEqual(new Date(2026, 2, 15))
    expect(first?.to).toEqual(new Date(2027, 0, 1))
    expect(first?.label).toBe('15 Mar – 31 Dec')
    const next = currentBudgetWindow(stored, new Date(2027, 0, 10))
    expect(next?.from).toEqual(new Date(2027, 0, 1))
    expect(next?.to).toEqual(new Date(2028, 0, 1))
    expect(next?.label).toBe('2027')
  })

  it('uses one custom range', () => {
    const window = currentBudgetWindow(legacy('none', iso(2026, 7, 1), iso(2026, 11, 31)), now)
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2027, 0, 1))
    expect(window?.label).toBe('1 Aug – 31 Dec')
  })

  it('omits a range that has not started or has ended', () => {
    expect(currentBudgetWindow(legacy('none', iso(2026, 8, 1), iso(2026, 8, 30)), now)).toBeNull()
    expect(currentBudgetWindow(legacy('none', iso(2026, 6, 1), iso(2026, 6, 31)), now)).toBeNull()
  })

  it('includes the last day of a range', () => {
    const window = currentBudgetWindow(
      legacy('none', iso(2026, 7, 1), iso(2026, 7, 31)),
      new Date(2026, 7, 31, 23, 0, 0),
    )
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('returns null for an unreadable start', () => {
    expect(
      currentBudgetWindow(
        schedule({
          startsAt: 'not-a-date',
          endsAt: iso(2026, 7, 31),
          every: 'month',
        }),
        now,
      ),
    ).toBeNull()
  })

  it('keeps a February month active through the last day of March', () => {
    const range = presetRange('month', new Date(2026, 1, 10))
    expect(range.startsAt).toEqual(new Date(2026, 1, 1))
    expect(range.endsAt).toEqual(new Date(2026, 1, 28))
    const stored = schedule({
      startsAt: iso(2026, 1, 1),
      endsAt: iso(2026, 1, 28),
      every: 'month',
    })
    const march = currentBudgetWindow(stored, new Date(2026, 2, 31, 23, 0, 0))
    expect(march?.from).toEqual(new Date(2026, 2, 1))
    expect(march?.to).toEqual(new Date(2026, 3, 1))
    expect(march?.label).toBe('This month')
  })

  it('keeps a migrated September month active on 31 October', () => {
    const stored = legacy('monthly', iso(2026, 8, 1), null)
    expect(new Date(stored.endsAt)).toEqual(new Date(2026, 8, 30))
    const october = currentBudgetWindow(stored, new Date(2026, 9, 31, 23, 0, 0))
    expect(october?.from).toEqual(new Date(2026, 9, 1))
    expect(october?.to).toEqual(new Date(2026, 10, 1))
    expect(october?.label).toBe('This month')
    const viewed = monthBudgetWindow(stored, new Date(2026, 9, 1), new Date(2026, 9, 31))
    expect(viewed?.to).toEqual(new Date(2026, 10, 1))
  })

  it('does not stretch a 1st–28th budget across a longer month', () => {
    const stored = schedule({
      startsAt: iso(2026, 0, 1),
      endsAt: iso(2026, 0, 28),
      every: 'month',
    })
    expect(currentBudgetWindow(stored, new Date(2026, 2, 28))).toMatchObject({
      from: new Date(2026, 2, 1),
      to: new Date(2026, 2, 29),
    })
    expect(currentBudgetWindow(stored, new Date(2026, 2, 29))).toBeNull()
  })

  it('repeats a partial month on those days, clamping a short month', () => {
    const stored = schedule({
      startsAt: iso(2026, 0, 1),
      endsAt: iso(2026, 0, 20),
      every: 'month',
    })
    const february = currentBudgetWindow(stored, new Date(2026, 1, 10))
    expect(february?.from).toEqual(new Date(2026, 1, 1))
    expect(february?.to).toEqual(new Date(2026, 1, 21))
    const thirtyFirst = schedule({
      startsAt: iso(2026, 0, 31),
      endsAt: iso(2026, 0, 31),
      every: 'month',
    })
    expect(currentBudgetWindow(thirtyFirst, new Date(2026, 1, 15))).toBeNull()
    const leapDay = currentBudgetWindow(thirtyFirst, new Date(2026, 1, 28))
    expect(leapDay?.from).toEqual(new Date(2026, 1, 28))
    expect(leapDay?.to).toEqual(new Date(2026, 2, 1))
  })

  it('steps a span by its length in days', () => {
    const stored = schedule({
      startsAt: iso(2026, 7, 1),
      endsAt: iso(2026, 7, 10),
      every: 'span',
    })
    const second = currentBudgetWindow(stored, new Date(2026, 7, 12))
    expect(second?.from).toEqual(new Date(2026, 7, 11))
    expect(second?.to).toEqual(new Date(2026, 7, 21))
  })

  it('uses the Monday–Sunday week that contains today', () => {
    const range = presetRange('week', now)
    expect(range.startsAt.getDay()).toBe(1)
    expect(range.endsAt.getDay()).toBe(0)
    const stored = schedule({
      startsAt: iso(
        range.startsAt.getFullYear(),
        range.startsAt.getMonth(),
        range.startsAt.getDate(),
      ),
      endsAt: iso(range.endsAt.getFullYear(), range.endsAt.getMonth(), range.endsAt.getDate()),
      every: 'week',
    })
    const window = currentBudgetWindow(stored, now)
    expect(window?.from).toEqual(range.startsAt)
    expect(window?.to).toEqual(
      new Date(range.endsAt.getFullYear(), range.endsAt.getMonth(), range.endsAt.getDate() + 1),
    )
    const next = currentBudgetWindow(stored, new Date(2026, 7, 22))
    expect(next?.from).toEqual(
      new Date(
        range.startsAt.getFullYear(),
        range.startsAt.getMonth(),
        range.startsAt.getDate() + 7,
      ),
    )
  })
})

describe('recurring budgets before their reference dates', () => {
  it.each([
    {
      name: 'whole month before a February reference',
      every: 'month' as const,
      start: iso(2026, 1, 1),
      end: iso(2026, 1, 28),
      day: new Date(2026, 0, 31),
      from: new Date(2026, 0, 1),
      to: new Date(2026, 1, 1),
    },
    {
      name: 'leap February two years earlier',
      every: 'month' as const,
      start: iso(2026, 9, 1),
      end: iso(2026, 9, 31),
      day: new Date(2024, 1, 29),
      from: new Date(2024, 1, 1),
      to: new Date(2024, 2, 1),
    },
    {
      name: 'partial monthly pattern',
      every: 'month' as const,
      start: iso(2026, 9, 10),
      end: iso(2026, 9, 20),
      day: new Date(2025, 8, 15),
      from: new Date(2025, 8, 10),
      to: new Date(2025, 8, 21),
    },
    {
      name: 'calendar year in a past leap year',
      every: 'year' as const,
      start: iso(2026, 0, 1),
      end: iso(2026, 11, 31),
      day: new Date(2024, 1, 29),
      from: new Date(2024, 0, 1),
      to: new Date(2025, 0, 1),
    },
    {
      name: 'weekly pattern',
      every: 'week' as const,
      start: iso(2026, 9, 12),
      end: iso(2026, 9, 18),
      day: new Date(2026, 9, 6),
      from: new Date(2026, 9, 5),
      to: new Date(2026, 9, 12),
    },
    {
      name: 'six-day custom pattern',
      every: 'span' as const,
      start: iso(2026, 9, 10),
      end: iso(2026, 9, 15),
      day: new Date(2026, 9, 9),
      from: new Date(2026, 9, 4),
      to: new Date(2026, 9, 10),
    },
  ])('applies the $name backwards', ({ every, start, end, day, from, to }) => {
    expect(
      currentBudgetWindow(schedule({ every, startsAt: start, endsAt: end }), day),
    ).toMatchObject({ from, to })
  })

  it('keeps gaps in a partial monthly pattern when looking backwards', () => {
    expect(
      currentBudgetWindow(
        schedule({ every: 'month', startsAt: iso(2026, 9, 10), endsAt: iso(2026, 9, 20) }),
        new Date(2026, 8, 5),
      ),
    ).toBeNull()
  })

  it('respects a stop date even when it is earlier than the reference dates', () => {
    const stored = schedule({
      every: 'month',
      startsAt: iso(2026, 9, 1),
      endsAt: iso(2026, 9, 31),
      untilAt: iso(2026, 5, 15),
    })
    expect(monthBudgetWindow(stored, new Date(2026, 5, 1), now)).toMatchObject({
      from: new Date(2026, 5, 1),
      to: new Date(2026, 5, 16),
    })
    expect(monthBudgetWindow(stored, new Date(2026, 6, 1), now)).toBeNull()
  })

  it('uses the selected past year for yearly progress', () => {
    const stored = schedule({ every: 'year', startsAt: iso(2026, 0, 1), endsAt: iso(2026, 11, 31) })
    expect(monthBudgetWindow(stored, new Date(2024, 8, 1), now)).toMatchObject({
      from: new Date(2024, 0, 1),
      to: new Date(2024, 9, 1),
    })
  })
})

describe('monthBudgetWindow', () => {
  const august = new Date(2026, 7, 1)

  it('uses the calendar month for a monthly budget', () => {
    const window = monthBudgetWindow(legacy('monthly', iso(2026, 0, 1), null), august, now)
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
    expect(window?.label).toBe('This month')
  })

  it('names a past month instead of saying this month', () => {
    const window = monthBudgetWindow(
      legacy('monthly', iso(2026, 0, 1), null),
      new Date(2026, 6, 1),
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 6, 1))
    expect(window?.to).toEqual(new Date(2026, 7, 1))
    expect(window?.label).toBe('Jul 2026')
  })

  it('applies a recurring monthly budget to an earlier selected month', () => {
    expect(monthBudgetWindow(legacy('monthly', iso(2026, 8, 1), null), august, now)).toMatchObject({
      from: august,
      to: new Date(2026, 8, 1),
      label: 'This month',
    })
  })

  it('clips a mid-month start', () => {
    const window = monthBudgetWindow(legacy('monthly', iso(2026, 7, 12), null), august, now)
    expect(window?.from).toEqual(new Date(2026, 7, 12))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('includes a yearly budget as year-to-date through that month', () => {
    const window = monthBudgetWindow(legacy('yearly', iso(2026, 0, 1), null), august, now)
    expect(window?.from).toEqual(new Date(2026, 0, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
    expect(window?.label).toBe('1 Jan – 31 Aug')
  })

  it('includes a custom range that overlaps the month', () => {
    const window = monthBudgetWindow(
      legacy('none', iso(2026, 6, 15), iso(2026, 8, 10)),
      august,
      now,
    )
    expect(window?.from).toEqual(new Date(2026, 7, 1))
    expect(window?.to).toEqual(new Date(2026, 8, 1))
  })

  it('omits a custom range that ended before the month', () => {
    expect(
      monthBudgetWindow(legacy('none', iso(2026, 5, 1), iso(2026, 6, 31)), august, now),
    ).toBeNull()
  })
})

describe('inferEvery', () => {
  it('recognises a week, a month, a year, and a span', () => {
    const week = presetRange('week', now)
    expect(inferEvery(week.startsAt, week.endsAt)).toBe('week')
    const month = presetRange('month', now)
    expect(inferEvery(month.startsAt, month.endsAt)).toBe('month')
    expect(inferEvery(new Date(2026, 7, 1), new Date(2026, 7, 20))).toBe('month')
    const year = presetRange('year', now)
    expect(inferEvery(year.startsAt, year.endsAt)).toBe('year')
    expect(inferEvery(new Date(2026, 2, 15), new Date(2027, 2, 14))).toBe('year')
    expect(inferEvery(new Date(2026, 9, 1), new Date(2026, 10, 15))).toBe('span')
    const tuesday = new Date(2026, 7, 11)
    expect(tuesday.getDay()).toBe(2)
    expect(inferEvery(new Date(2026, 7, 28), new Date(2026, 8, 3))).toBe('span')
  })
})

describe('schedule copy', () => {
  it('describes presets, a partial month, a span, and a migrated clip', () => {
    const month = presetRange('month', now)
    expect(describeSchedule(month.startsAt, month.endsAt, true)).toBe(
      'Repeats each month. Also applies to past periods.',
    )
    expect(describeSchedule(month.startsAt, month.endsAt, false)).toBe(
      'One window from start to end.',
    )
    expect(describeSchedule(new Date(2026, 7, 1), new Date(2026, 7, 20), true)).toBe(
      'Repeats each month, from the 1st to the 20th. Also applies to past periods.',
    )
    expect(describeSchedule(new Date(2026, 7, 20), new Date(2026, 8, 4), true)).toBe(
      'Repeats every 16 days. Also applies to past periods.',
    )
    const migrated = legacy('monthly', iso(2026, 7, 12), iso(2026, 8, 10))
    expect(
      describeSchedule(new Date(migrated.startsAt), new Date(migrated.endsAt), true, {
        activeFrom: migrated.activeFrom,
        untilAt: migrated.untilAt,
      }),
    ).toBe('Repeats each month. The first month starts 12 Aug 2026. Stops 10 Sept 2026.')
  })

  it('summarises a budget for the list', () => {
    expect(formatBudgetWhen(legacy('monthly', iso(2026, 9, 1), null))).toBe('Each month')
    expect(formatBudgetWhen(legacy('monthly', iso(2026, 7, 12), null))).toBe(
      'Each month · from 12 Aug 2026',
    )
    expect(
      formatBudgetWhen(
        schedule({
          startsAt: iso(2026, 7, 1),
          endsAt: iso(2026, 7, 20),
          every: 'month',
        }),
      ),
    ).toBe('Each month · 1st–20th')
    expect(formatBudgetWhen(legacy('none', iso(2026, 7, 1), iso(2026, 7, 31)))).toBe(
      '1 Aug 2026 – 31 Aug 2026',
    )
  })
})
