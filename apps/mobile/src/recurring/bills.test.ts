import { describe, expect, it } from 'vitest'
import {
  billMatchesSeries,
  seriesCycles,
  type BillText,
  type CycleTxn,
  type RecurringSeries,
} from '.'

function series(patch: Partial<RecurringSeries> = {}): RecurringSeries {
  return {
    id: 's',
    name: 'ICICI card bill',
    merchantKey: 'unnamed:ICICI:2222:debit',
    direction: 'debit',
    kind: 'transfer',
    accountId: null,
    categoryId: null,
    cadence: 'month',
    every: 1,
    startsOn: '2026-01-18',
    endsOn: null,
    amountMode: 'variable',
    amountPaise: null,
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

function bill(patch: Partial<BillText> = {}): BillText {
  return {
    ref: 'sms:1',
    kind: 'card_bill',
    last4: '2222',
    institution: 'icici',
    merchant: null,
    amountPaise: 1234500,
    minDuePaise: 62000,
    dueOn: '2026-11-18',
    receivedOn: '2026-11-01',
    ...patch,
  }
}

function pay(day: string, amountPaise: number): CycleTxn {
  return {
    id: day,
    ref: `tx:${day}`,
    day,
    amountPaise,
    direction: 'debit',
    note: '',
    merchantKey: 'unnamed:ICICI:2222:debit',
    accountId: null,
    counterpartyAccountId: null,
    counts: true,
  }
}

describe('billMatchesSeries', () => {
  it('matches a statement by card number or by bank and "card" in the name', () => {
    expect(billMatchesSeries(series(), bill())).toBe(true)
    expect(billMatchesSeries(series({ merchantKey: null, name: 'ICICI ••2222' }), bill())).toBe(
      true,
    )
    expect(billMatchesSeries(series({ merchantKey: null }), bill({ last4: '1111' }))).toBe(true)
    expect(
      billMatchesSeries(series({ merchantKey: null, name: 'HDFC card' }), bill({ last4: '1111' })),
    ).toBe(false)
  })

  it('matches a notice to a bill with the payee the catalogue resolved', () => {
    const cult = series({ name: 'cult.fit', merchantKey: 'merchant:cult-fit' })
    const notice = bill({
      kind: 'upcoming',
      merchant: 'Curefit Healthcare Pvt Ltd',
      payeeKey: 'merchant:cult-fit',
      last4: null,
    })
    expect(billMatchesSeries(cult, notice)).toBe(true)
    expect(billMatchesSeries(cult, { ...notice, payeeKey: null })).toBe(false)
  })

  it('matches a statement with fewer digits only at the same bank', () => {
    const sbi = series({ name: 'SBI Card', merchantKey: 'unnamed:SBI:1244:credit' })
    const short = bill({ last4: '44', institution: 'sbi' })
    expect(billMatchesSeries(sbi, short)).toBe(true)
    expect(billMatchesSeries(sbi, { ...short, institution: 'hdfc' })).toBe(false)
    expect(billMatchesSeries(sbi, { ...short, last4: '45' })).toBe(false)
  })

  it('matches a pre-debit notice by who it pays', () => {
    const netflix = series({ name: 'Netflix', merchantKey: 'merchant:netflix' })
    const notice = bill({ kind: 'upcoming', merchant: 'NETFLIX', last4: '1111', minDuePaise: null })
    expect(billMatchesSeries(netflix, notice)).toBe(true)
    expect(billMatchesSeries(series(), notice)).toBe(false)
    const emi = series({ name: 'Loan EMI', merchantKey: 'raw:union bank of india umrn' })
    expect(billMatchesSeries(emi, { ...notice, merchant: 'UNION BANK OF INDIA' })).toBe(true)
  })
})

describe('seriesCycles with a bill', () => {
  it('gives the cycle the statement amount, and part paid below it', () => {
    const [nov] = seriesCycles(
      series(),
      [pay('2026-11-16', 62000)],
      [],
      [],
      '2026-11-01',
      '2026-11-30',
      '2026-11-17',
      [bill()],
    )
    expect(nov).toMatchObject({
      dueOn: '2026-11-18',
      expectedPaise: 1234500,
      status: 'partial',
      bill: { totalPaise: 1234500, minDuePaise: 62000, dueOn: '2026-11-18', ref: 'sms:1' },
    })
  })

  it('is paid once the total is covered, and the latest text wins', () => {
    const [nov] = seriesCycles(
      series(),
      [pay('2026-11-17', 1000000)],
      [],
      [],
      '2026-11-01',
      '2026-11-30',
      '2026-11-20',
      [bill(), bill({ ref: 'sms:2', amountPaise: 1000000, receivedOn: '2026-11-03' })],
    )
    expect(nov).toMatchObject({ status: 'paid', expectedPaise: 1000000 })
  })

  it('shows an unpaid bill as due even before the series has history', () => {
    const [nov] = seriesCycles(
      series({ createdAt: '2026-11-25T00:00:00.000Z' }),
      [],
      [],
      [],
      '2026-11-01',
      '2026-11-30',
      '2026-11-10',
      [bill()],
    )
    expect(nov).toMatchObject({ status: 'due', expectedPaise: 1234500 })
  })
})

describe('a statement due after the schedule', () => {
  it('keeps the cycle due until the statement date, not the schedule day', () => {
    // Scheduled on the 10th; this month's statement says the 22nd.
    const s = series({ startsOn: '2026-01-10' })
    const late = bill({ dueOn: '2026-11-22' })
    const at = (today: string) =>
      seriesCycles(s, [], [], [], '2026-11-01', '2026-11-30', today, [late])[0]?.status
    expect(at('2026-11-15')).toBe('due')
    expect(at('2026-11-23')).toBe('overdue')
  })
})

describe('several pre-debit notices for one due day', () => {
  it('add up, one per mandate', () => {
    const sip = series({ name: 'Indian Clearing Corpor', merchantKey: null, kind: 'transfer' })
    const notice = bill({
      kind: 'upcoming',
      last4: null,
      institution: 'hdfc',
      merchant: 'Indian Clearing Corporation Ltd',
      amountPaise: 1000000,
      minDuePaise: null,
      dueOn: '2026-11-20',
      receivedOn: '2026-11-19',
    })
    const [nov] = seriesCycles(sip, [], [], [], '2026-11-01', '2026-11-30', '2026-11-19', [
      notice,
      { ...notice, ref: 'sms:2' },
    ])
    expect(nov?.expectedPaise).toBe(2000000)
  })
})
