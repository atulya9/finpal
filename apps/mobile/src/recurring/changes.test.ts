import { describe, expect, it } from 'vitest'
import {
  changeCopy,
  cyclesPaidAtOldAmount,
  seriesChange,
  type Cycle,
  type CycleTxn,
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
      later: true,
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

  it('says earlier for a payment before the due day across a month end', () => {
    const s = series({ startsOn: '2026-01-02' })
    const cycles = [
      paid('2026-10-02', 49900, '2026-09-27'),
      paid('2026-11-02', 49900, '2026-10-28'),
    ]
    const change = seriesChange(s, cycles, TODAY)!
    expect(changeCopy(change, (p) => `₹${p}`).body).toBe(
      'Due on the 2nd; the last two came earlier.',
    )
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
      body: 'Due on the 8th; the last two came later.',
      update: 'Move to the 12th',
    })
    expect(changeCopy({ kind: 'missed', key: 'k', count: 2, since: '2026-09-08' }, inr).title).toBe(
      'No payment seen the last 2 times',
    )
  })
})

function rowFor(
  id: string,
  day: string,
  accountId: string | null,
  patch: Partial<CycleTxn> = {},
): CycleTxn {
  return {
    id,
    ref: `tx:${id}`,
    day,
    amountPaise: 49900,
    direction: 'debit',
    note: '',
    merchantKey: 'netflix',
    accountId,
    counterpartyAccountId: null,
    counts: true,
    ...patch,
  }
}

describe('account, schedule and payee changes', () => {
  it('sees the last two payments come from a new account', () => {
    const cycles = ['2026-08-08', '2026-09-08', '2026-10-08', '2026-11-08'].map((day, i) => ({
      ...paid(day, 49900),
      txnIds: [`t${i}`],
    }))
    const rows = [
      rowFor('t0', '2026-08-08', 'acct:hdfc'),
      rowFor('t1', '2026-09-08', 'acct:hdfc'),
      rowFor('t2', '2026-10-08', 'acct:icici'),
      rowFor('t3', '2026-11-08', 'acct:icici'),
    ]
    expect(seriesChange(series(), cycles, TODAY, { rows })).toEqual({
      kind: 'account',
      key: 'account:acct:icici',
      fromAccountId: 'acct:hdfc',
      toAccountId: 'acct:icici',
      since: '2026-10-08',
    })
    // A series tied to one account already says where it is paid from.
    expect(seriesChange(series({ accountId: 'acct:hdfc' }), cycles, TODAY, { rows })).toBeNull()
  })

  it('sees a monthly bill paid yearly, ahead of the missed card', () => {
    const rows = [
      rowFor('a', '2024-07-08', null),
      rowFor('b', '2025-07-09', null),
      rowFor('c', '2026-07-08', null),
    ]
    const cycles = [overdue('2026-09-08'), overdue('2026-10-08')]
    expect(seriesChange(series(), cycles, TODAY, { rows })).toEqual({
      kind: 'cadence',
      key: 'cadence:year:1',
      cadence: 'year',
      every: 1,
      latestPaidOn: '2026-07-08',
    })
  })

  it('asks about a new payee paid around both missed due days', () => {
    const cycles = [paid('2026-08-08', 49900), overdue('2026-09-08'), overdue('2026-10-08')]
    const other = { merchantKey: 'raw:NETFLIX.COM SG', label: 'NETFLIX.COM SG' }
    const nearby = [
      { ...rowFor('n1', '2026-09-09', null, other), label: other.label },
      { ...rowFor('n2', '2026-10-08', null, other), label: other.label },
      {
        ...rowFor('n3', '2026-10-07', null, { merchantKey: 'swiggy', amountPaise: 30000 }),
        label: 'Swiggy',
      },
    ]
    expect(seriesChange(series(), cycles, '2026-10-30', { nearby })).toEqual({
      kind: 'merchant',
      key: 'merchant:raw:NETFLIX.COM SG',
      merchantKey: 'raw:NETFLIX.COM SG',
      name: 'NETFLIX.COM SG',
    })
    expect(
      changeCopy(seriesChange(series(), cycles, '2026-10-30', { nearby })!, (p) => `₹${p / 100}`)
        .title,
    ).toBe('Same bill as "NETFLIX.COM SG"?')
    // A newer cycle still inside its grace days doesn't hide the two before it.
    const recent = [...cycles, overdue('2026-11-08')]
    expect(seriesChange(series(), recent, '2026-11-12', { nearby })?.kind).toBe('merchant')
    // Only around one of the two: not enough.
    expect(seriesChange(series(), cycles, '2026-10-30', { nearby: nearby.slice(1) })?.kind).toBe(
      'missed',
    )
  })
})
