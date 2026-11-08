import { describe, expect, it } from 'vitest'
import {
  changeCopy,
  cyclesPaidAtOldAmount,
  seriesChange,
  type Cycle,
  type RecurringSeries,
} from '.'

function series(patch: Partial<RecurringSeries> = {}): RecurringSeries {
  return {
    id: 's',
    name: 'Netflix',
    merchantKey: 'netflix',
    direction: 'debit',
    kind: 'spend',
    accountId: null,
    categoryId: null,
    cadence: 'month',
    every: 1,
    startsOn: '2026-01-08',
    endsOn: null,
    amountMode: 'fixed',
    amountPaise: 49900,
    status: 'active',
    source: 'manual',
    remindDays: [1],
    keptChanges: [],
    role: 'bill',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  }
}

function paid(dueOn: string, paidPaise: number, paidOn = dueOn): Cycle {
  return {
    seriesId: 's',
    dueOn,
    status: 'paid',
    expectedPaise: 49900,
    paidPaise,
    paidOn,
    txnIds: ['t'],
    marked: false,
  }
}

function overdue(dueOn: string): Cycle {
  return { ...paid(dueOn, 0), status: 'overdue', paidOn: null, txnIds: [] }
}

const TODAY = '2026-11-20'

describe('seriesChange', () => {
  it('stays quiet when payments match', () => {
    const cycles = [paid('2026-09-08', 49900), paid('2026-10-08', 49900), paid('2026-11-08', 49900)]
    expect(seriesChange(series(), cycles, TODAY)).toBeNull()
  })

  it('finds a new amount after two payments, dated from the first', () => {
    const cycles = [
      paid('2026-08-08', 49900),
      paid('2026-09-08', 64900),
      paid('2026-10-08', 64900),
      paid('2026-11-08', 64900),
    ]
    expect(seriesChange(series(), cycles, TODAY)).toEqual({
      kind: 'amount',
      key: 'amount:64900',
      fromPaise: 49900,
      toPaise: 64900,
      since: '2026-09-08',
    })
  })

  it('needs two payments at the new amount', () => {
    const cycles = [paid('2026-10-08', 49900), paid('2026-11-08', 64900)]
    expect(seriesChange(series(), cycles, TODAY)).toBeNull()
  })

  it('ignores small differences and bills with no fixed amount', () => {
    const near = [paid('2026-10-08', 50500), paid('2026-11-08', 50500)]
    expect(seriesChange(series(), near, TODAY)).toBeNull()
    const moved = [paid('2026-10-08', 64900), paid('2026-11-08', 64900)]
    expect(
      seriesChange(series({ amountMode: 'variable', amountPaise: null }), moved, TODAY),
    ).toBeNull()
  })

  it('does not count hand marks as payments', () => {
    const cycles = [
      { ...paid('2026-10-08', 0), marked: true, paidOn: null },
      { ...paid('2026-11-08', 0), marked: true, paidOn: null },
    ]
    expect(seriesChange(series(), cycles, TODAY)).toBeNull()
  })

  it('finds a new day of the month', () => {
    const cycles = [
      paid('2026-09-08', 49900, '2026-09-08'),
      paid('2026-10-08', 49900, '2026-10-13'),
      paid('2026-11-08', 49900, '2026-11-12'),
    ]
    expect(seriesChange(series(), cycles, TODAY)).toEqual({
      kind: 'date',
      key: 'date:12',
      fromDate: 8,
      toDate: 12,
      latestPaidOn: '2026-11-12',
    })
  })

  it('reads a payment across a month end as a few days, not weeks', () => {
    const s = series({ startsOn: '2026-01-02' })
    const cycles = [
      paid('2026-10-02', 49900, '2026-09-27'),
      paid('2026-11-02', 49900, '2026-10-28'),
    ]
    expect(seriesChange(s, cycles, TODAY)).toMatchObject({ kind: 'date', toDate: 28 })
  })

  it('leaves alone payments that are late one way then early the other', () => {
    const cycles = [
      paid('2026-10-08', 49900, '2026-10-03'),
      paid('2026-11-08', 49900, '2026-11-13'),
    ]
    expect(seriesChange(series(), cycles, TODAY)).toBeNull()
  })

  it('asks whether a bill stopped after two missed cycles', () => {
    const cycles = [paid('2026-08-08', 49900), overdue('2026-09-08'), overdue('2026-10-08')]
    expect(seriesChange(series(), cycles, '2026-10-30')).toEqual({
      kind: 'missed',
      key: 'missed:2026-09-08',
      count: 2,
      since: '2026-09-08',
    })
  })

  it('waits while the latest payment can still come late', () => {
    const cycles = [overdue('2026-09-08'), overdue('2026-10-08')]
    expect(seriesChange(series(), cycles, '2026-10-12')).toBeNull()
  })

  it('puts missed first and skips kept changes', () => {
    const cycles = [
      paid('2026-07-08', 64900),
      paid('2026-08-08', 64900),
      overdue('2026-09-08'),
      overdue('2026-10-08'),
    ]
    expect(seriesChange(series(), cycles, '2026-11-01')?.kind).toBe('missed')
    expect(
      seriesChange(series({ keptChanges: ['missed:2026-09-08'] }), cycles, '2026-11-01')?.kind,
    ).toBe('amount')
  })

  it('says nothing for a paused bill', () => {
    const cycles = [paid('2026-10-08', 64900), paid('2026-11-08', 64900)]
    expect(seriesChange(series({ status: 'paused' }), cycles, TODAY)).toBeNull()
  })
})

describe('cyclesPaidAtOldAmount', () => {
  it('lists earlier full payments that the new amount would show as part paid', () => {
    const cycles = [
      paid('2026-07-08', 49900),
      paid('2026-08-08', 20000),
      paid('2026-09-08', 64900),
      paid('2026-10-08', 64900),
    ]
    const change = seriesChange(series(), cycles, TODAY)
    expect(change?.kind).toBe('amount')
    if (change?.kind !== 'amount') return
    expect(cyclesPaidAtOldAmount(cycles, change)).toEqual(['2026-07-08'])
  })
})

describe('changeCopy', () => {
  const inr = (paise: number) => `₹${paise / 100}`
  it('words each change', () => {
    expect(
      changeCopy(
        { kind: 'amount', key: 'k', fromPaise: 49900, toPaise: 64900, since: '2026-09-08' },
        inr,
      ),
    ).toEqual({
      title: 'Amount changed',
      body: '₹499 → ₹649 since Sep 2026',
      update: 'Update to ₹649',
    })
    expect(
      changeCopy(
        { kind: 'date', key: 'k', fromDate: 8, toDate: 12, latestPaidOn: '2026-11-12' },
        inr,
      ),
    ).toEqual({
      title: 'Now paid around the 12th',
      body: 'Due on the 8th, but the last two payments came later.',
      update: 'Move to the 12th',
    })
    expect(changeCopy({ kind: 'missed', key: 'k', count: 2, since: '2026-09-08' }, inr).title).toBe(
      'No payment seen the last 2 times',
    )
  })
})
