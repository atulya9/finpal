import { describe, expect, it } from 'vitest'
import {
  cadenceLabel,
  dueDays,
  historyStart,
  nextDue,
  nthDue,
  recurringMonth,
  recurringMonthLine,
  seriesCycles,
  seriesHistory,
  type CycleTxn,
  type RecurringData,
  type RecurringSeries,
} from '.'

function series(patch: Partial<RecurringSeries> = {}): RecurringSeries {
  return {
    id: 'rec:netflix',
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
    amountPaise: 64900,
    status: 'active',
    source: 'manual',
    remindDays: [2],
    keptChanges: [],
    role: 'bill',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...patch,
  }
}

let seq = 0
function txn(day: string, amountPaise: number, patch: Partial<CycleTxn> = {}): CycleTxn {
  seq += 1
  return {
    id: `tx:${seq}`,
    ref: `sms:${seq}`,
    day,
    amountPaise,
    direction: 'debit',
    note: 'Netflix',
    merchantKey: 'netflix',
    accountId: null,
    counterpartyAccountId: null,
    counts: true,
    ...patch,
  }
}

describe('schedule', () => {
  it('keeps the day of month and clamps short months', () => {
    const s = series({ startsOn: '2026-01-31' })
    expect([0, 1, 2, 3].map((n) => nthDue(s, n))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ])
  })

  it('handles quarterly, yearly on 29 Feb, and weekly', () => {
    expect(nthDue(series({ every: 3, startsOn: '2026-11-15' }), 1)).toBe('2027-02-15')
    expect(nthDue(series({ cadence: 'year', startsOn: '2028-02-29' }), 1)).toBe('2029-02-28')
    expect(nthDue(series({ cadence: 'week', every: 2, startsOn: '2026-12-28' }), 1)).toBe(
      '2027-01-11',
    )
  })

  it('lists due days in a window, within start and end', () => {
    const s = series({ startsOn: '2026-03-05', endsOn: '2026-06-05' })
    expect(dueDays(s, '2026-01-01', '2026-12-31')).toEqual([
      '2026-03-05',
      '2026-04-05',
      '2026-05-05',
      '2026-06-05',
    ])
    expect(dueDays(s, '2026-04-06', '2026-05-04')).toEqual([])
  })

  it('labels cadences', () => {
    expect(cadenceLabel(series())).toBe('Monthly on the 8th')
    expect(cadenceLabel(series({ every: 3, startsOn: '2026-01-22' }))).toBe('Quarterly on the 22nd')
    expect(cadenceLabel(series({ cadence: 'year', startsOn: '2026-07-11' }))).toBe(
      'Yearly on 11 Jul',
    )
    expect(cadenceLabel(series({ cadence: 'week', startsOn: '2026-11-08' }))).toBe(
      'Weekly on Sunday',
    )
  })
})

describe('seriesCycles', () => {
  it('pays the nearest cycle, a few days early or late', () => {
    const s = series()
    const rows = [txn('2026-08-06', 64900), txn('2026-09-11', 64900)]
    const cycles = seriesCycles(s, rows, [], [], '2026-08-01', '2026-10-31', '2026-10-07')
    expect(cycles.map((c) => [c.dueOn, c.status, c.paidOn])).toEqual([
      ['2026-08-08', 'paid', '2026-08-06'],
      ['2026-09-08', 'paid', '2026-09-11'],
      ['2026-10-08', 'due', null],
    ])
  })

  it('marks an unpaid past cycle overdue, and a short payment partial', () => {
    const s = series()
    const cycles = seriesCycles(
      s,
      [txn('2026-09-08', 30000)],
      [],
      [],
      '2026-09-01',
      '2026-10-31',
      '2026-10-20',
    )
    expect(cycles.map((c) => c.status)).toEqual(['partial', 'overdue'])
  })

  it('ignores other merchants, other directions and ignored rows; matches by name too', () => {
    const s = series({ merchantKey: null })
    const rows = [
      txn('2026-10-08', 64900, { merchantKey: 'spotify', note: 'Spotify' }),
      txn('2026-10-08', 64900, { direction: 'credit' }),
      txn('2026-10-08', 64900, { counts: false }),
      txn('2026-10-09', 64900, { merchantKey: null, note: '  netflix ' }),
    ]
    const [cycle] = seriesCycles(s, rows, [], [], '2026-10-01', '2026-10-31', '2026-10-20')
    expect(cycle!.txnIds).toEqual([rows[3]!.id])
  })

  it("lists a cycle's payments oldest first, newest rows first in", () => {
    const s = series({ amountMode: 'variable', amountPaise: null })
    const late = txn('2026-10-12', 30000)
    const early = txn('2026-10-05', 30000)
    const [cycle] = seriesCycles(s, [late, early], [], [], '2026-10-01', '2026-10-31', '2026-10-20')
    expect(cycle!.txnIds).toEqual([early.id, late.id])
  })

  it('respects links and marks', () => {
    const s = series()
    const odd = txn('2026-10-07', 64900, { merchantKey: 'nf-sg', note: 'NETFLIX.COM SG' })
    const wrong = txn('2026-09-08', 64900)
    const cycles = seriesCycles(
      s,
      [odd, wrong],
      [{ seriesId: s.id, dueOn: '2026-08-08', status: 'skipped' }],
      [
        { seriesId: s.id, ref: odd.ref, linked: true },
        { seriesId: s.id, ref: wrong.ref, linked: false },
      ],
      '2026-08-01',
      '2026-10-31',
      '2026-10-20',
    )
    expect(cycles.map((c) => [c.status, c.txnIds])).toEqual([
      ['skipped', []],
      ['overdue', []],
      ['paid', [odd.id]],
    ])
  })

  it('never guesses an amount for a bill without one', () => {
    const s = series({ amountMode: 'variable', amountPaise: null, name: 'Electricity' })
    const rows = ['2026-06-18', '2026-07-18', '2026-08-18', '2026-09-18'].map((day, i) =>
      txn(day, [80000, 90000, 120000, 95000][i]!),
    )
    const [sep, oct] = seriesCycles(
      { ...s, startsOn: '2026-01-18' },
      rows,
      [],
      [],
      '2026-09-01',
      '2026-10-31',
      '2026-10-10',
    )
    expect(sep).toMatchObject({ status: 'paid', paidPaise: 95000, expectedPaise: null })
    expect(oct).toMatchObject({ status: 'due', expectedPaise: null })
  })

  it('splits two payments in one cycle and sums them', () => {
    const s = series({ name: 'HDFC card', merchantKey: 'hdfc-card', amountPaise: 594000 })
    const rows = [
      txn('2026-10-01', 300000, { merchantKey: 'hdfc-card' }),
      txn('2026-10-04', 294000, { merchantKey: 'hdfc-card' }),
    ]
    const [cycle] = seriesCycles(
      { ...s, startsOn: '2026-01-03' },
      rows,
      [],
      [],
      '2026-10-01',
      '2026-10-31',
      '2026-10-20',
    )
    expect(cycle).toMatchObject({ status: 'paid', paidPaise: 594000, paidOn: '2026-10-04' })
  })
})

describe('recurringMonth', () => {
  const rent = series({
    id: 'rec:rent',
    name: 'Rent',
    merchantKey: null,
    startsOn: '2026-01-05',
    amountPaise: 2500000,
  })
  const card = series({
    id: 'rec:card',
    name: 'HDFC card',
    merchantKey: 'hdfc-card',
    startsOn: '2026-01-03',
    amountMode: 'variable',
    amountPaise: null,
    kind: 'transfer',
  })
  const salary = series({
    id: 'rec:salary',
    name: 'Salary',
    merchantKey: null,
    direction: 'credit',
    kind: 'income',
    startsOn: '2026-01-01',
    amountPaise: 12000000,
  })
  const paused = series({ id: 'rec:gym', name: 'Gym', merchantKey: null, status: 'paused' })
  const data: RecurringData = {
    series: [rent, card, salary, paused, series({ id: 'rec:sugg', status: 'suggested' })],
    marks: [],
    links: [],
    txns: [
      txn('2026-10-05', 2500000, { merchantKey: null, note: 'Rent' }),
      txn('2026-09-03', 594000, { merchantKey: 'hdfc-card', note: 'HDFC' }),
      txn('2026-10-01', 12000000, { merchantKey: null, note: 'Salary', direction: 'credit' }),
    ],
  }

  it('groups due and paid bills and totals them', () => {
    const month = recurringMonth(data, '2026-10', '2026-10-06')
    expect(month.due.map((row) => [row.series.id, row.cycle.status])).toEqual([
      ['rec:card', 'overdue'],
    ])
    expect(month.paid.map((row) => row.series.id)).toEqual(['rec:rent'])
    expect(month).toMatchObject({
      paidPaise: 2500000,
      duePaise: 0,
      paidCount: 1,
      totalCount: 2,
    })
    expect(recurringMonthLine(month)).toEqual({
      left: 'Bills: 1 of 2 paid',
      right: null,
      attention: true,
    })
  })

  it('has no line for a month without bills', () => {
    expect(
      recurringMonthLine(recurringMonth({ ...data, series: [] }, '2026-10', '2026-10-06')),
    ).toBeNull()
  })
})

describe('seriesHistory', () => {
  it('lists the next cycle then past ones, with a yearly cost', () => {
    const s = series({ startsOn: '2026-07-08' })
    const data: RecurringData = {
      series: [s],
      marks: [],
      links: [],
      txns: [txn('2026-07-08', 49900), txn('2026-08-08', 64900), txn('2026-09-08', 64900)],
    }
    const history = seriesHistory(data, s, '2026-10-01')
    expect(history.cycles.map((c) => [c.dueOn, c.status, c.paidPaise])).toEqual([
      ['2026-10-08', 'due', 0],
      ['2026-09-08', 'paid', 64900],
      ['2026-08-08', 'paid', 64900],
      ['2026-07-08', 'partial', 49900],
    ])
    expect(history.yearlyPaise).toBe(778800)
  })
})

describe('historyStart and nextDue', () => {
  const today = '2026-11-08'
  const google = series({
    name: 'Google',
    merchantKey: 'google',
    amountMode: 'variable',
    amountPaise: null,
    startsOn: '2026-12-07',
    createdAt: '2026-11-08T10:00:00Z',
  })
  const paid = (days: string[]) => days.map((day) => txn(day, 1101400, { merchantKey: 'google' }))

  it('walks back over earlier payments, allowing one missed cycle', () => {
    const rows = paid(['2026-03-06', '2026-05-07', '2026-07-08', '2026-08-07', '2026-10-07'])
    expect(historyStart(google, rows, [], today)).toBe('2026-03-07')
  })

  it('stops at two missed cycles between payments', () => {
    const rows = paid(['2026-04-07', '2026-07-07', '2026-08-07', '2026-10-07'])
    expect(historyStart(google, rows, [], today)).toBe('2026-07-07')
  })

  it('ignores a merchant last paid long ago', () => {
    const rows = paid(['2026-04-07', '2026-05-07'])
    expect(historyStart(google, rows, [], today)).toBe('2026-12-07')
  })

  it('keeps the anchor when nothing matches', () => {
    expect(historyStart(google, [], [], today)).toBe('2026-12-07')
  })

  it('keeps a month-end anchor by starting on a long month', () => {
    const card = { ...google, startsOn: '2026-12-31' }
    const rows = paid(['2026-09-30', '2026-10-31', '2026-11-30'])
    expect(historyStart(card, rows, [], '2026-12-05')).toBe('2026-08-31')
  })

  it('does not show unpaid cycles before the first payment as overdue', () => {
    const start = { ...google, startsOn: '2026-08-31' }
    const cycles = seriesCycles(
      start,
      paid(['2026-09-30', '2026-10-31']),
      [],
      [],
      '2026-08-01',
      '2026-11-30',
      today,
    )
    expect(cycles.map((c) => [c.dueOn, c.status])).toEqual([
      ['2026-09-30', 'paid'],
      ['2026-10-31', 'paid'],
      ['2026-11-30', 'due'],
    ])
  })

  it('finds the next due day', () => {
    expect(nextDue({ ...google, startsOn: '2026-03-07' }, today)).toBe('2026-12-07')
    expect(nextDue({ ...google, startsOn: '2026-03-08' }, today)).toBe('2026-11-08')
    expect(nextDue(google, today)).toBe('2026-12-07')
  })
})

describe('recurringMonth with investments', () => {
  it('lists a SIP apart and keeps it out of bill totals', () => {
    const rent = series({
      id: 'rec:rent',
      name: 'Rent',
      merchantKey: null,
      startsOn: '2026-01-05',
      amountPaise: 2500000,
    })
    const sip = series({
      id: 'rec:sip',
      name: 'Index fund SIP',
      merchantKey: 'iccl',
      startsOn: '2026-01-20',
      amountPaise: 1000000,
      kind: 'transfer',
      role: 'investment',
    })
    const data: RecurringData = {
      series: [rent, sip],
      marks: [],
      links: [],
      txns: [txn('2026-11-20', 1000000, { merchantKey: 'iccl', note: '' })],
    }
    const month = recurringMonth(data, '2026-11', '2026-11-21')
    expect(month.totalCount).toBe(1)
    expect(month.duePaise).toBe(2500000)
    expect(month.paidPaise).toBe(0)
    expect(month.investments.map((row) => [row.series.id, row.cycle.status])).toEqual([
      ['rec:sip', 'paid'],
    ])
    expect(month.investedPaise).toBe(1000000)
  })
})

describe('an SMS reload', () => {
  it('keeps hand links, keep-outs and marks: they are keyed by message, not row id', () => {
    const rent = series({
      id: 'rec:rent',
      name: 'Rent',
      merchantKey: null,
      startsOn: '2026-01-05',
      amountPaise: 2500000,
    })
    const before = [
      txn('2026-09-05', 2500000, { ref: 'sms:a', note: 'UPI to landlord' }),
      txn('2026-10-04', 2500000, { ref: 'sms:b', note: 'Rent' }),
    ]
    const links = [
      { seriesId: rent.id, ref: 'sms:a', linked: true },
      { seriesId: rent.id, ref: 'sms:b', linked: false },
    ]
    const marks = [{ seriesId: rent.id, dueOn: '2026-10-05', status: 'paid' as const }]
    // The reload rebuilds every SMS row with a new id; the message ids stay.
    const after = before.map((row, i) => ({ ...row, id: `tx:new-${i}` }))
    const run = (txns: CycleTxn[]) =>
      seriesCycles(rent, txns, marks, links, '2026-09-01', '2026-10-31', '2026-11-01').map(
        (cycle) => [cycle.dueOn, cycle.status, cycle.paidPaise, cycle.marked],
      )
    expect(run(after)).toEqual(run(before))
    expect(run(after)).toEqual([
      ['2026-09-05', 'paid', 2500000, false],
      ['2026-10-05', 'paid', 0, true],
    ])
  })
})
