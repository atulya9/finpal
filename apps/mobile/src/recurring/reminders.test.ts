import { describe, expect, it } from 'vitest'
import {
  nextReminderDay,
  reminderCopy,
  reminderNotificationId,
  remindersOn,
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
    remindDays: [1],
    keptChanges: [],
    role: 'bill',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...patch,
  }
}

function paid(day: string, amountPaise = 64900): CycleTxn {
  return {
    id: `tx:${day}`,
    ref: `sms:${day}`,
    day,
    amountPaise,
    direction: 'debit',
    note: 'Netflix',
    merchantKey: 'netflix',
    accountId: null,
    counterpartyAccountId: null,
    counts: true,
  }
}

function data(list: RecurringSeries[], txns: CycleTxn[] = []): RecurringData {
  return { series: list, marks: [], links: [], txns }
}

const format = (paise: number) => `₹${paise / 100}`

describe('bill reminders', () => {
  it('reminds on lead days and once the day after an unpaid due day', () => {
    const d = data([series({ remindDays: [3, 0] })])
    expect(remindersOn(d, '2026-11-05', '2026-11-05').map((r) => r.daysLeft)).toEqual([3])
    expect(remindersOn(d, '2026-11-06', '2026-11-06')).toEqual([])
    expect(remindersOn(d, '2026-11-08', '2026-11-08').map((r) => r.daysLeft)).toEqual([0])
    expect(remindersOn(d, '2026-11-09', '2026-11-09').map((r) => r.daysLeft)).toEqual([-1])
    expect(remindersOn(d, '2026-11-10', '2026-11-10')).toEqual([])
  })

  it('stays quiet once paid, when paused, or with no lead days', () => {
    expect(remindersOn(data([series()], [paid('2026-11-06')]), '2026-11-07', '2026-11-07')).toEqual(
      [],
    )
    expect(remindersOn(data([series({ status: 'paused' })]), '2026-11-07', '2026-11-07')).toEqual(
      [],
    )
    expect(remindersOn(data([series({ remindDays: [] })]), '2026-11-09', '2026-11-09')).toEqual([])
  })

  it('shows a snoozed cycle again on its day', () => {
    const d = data([series()])
    const snoozes = [{ seriesId: 'rec:netflix', dueOn: '2026-11-08', until: '2026-11-11' }]
    expect(remindersOn(d, '2026-11-11', '2026-11-11', snoozes).map((r) => r.daysLeft)).toEqual([-3])
  })

  it('finds the next day with something to send', () => {
    const d = data([series({ remindDays: [2] })], [paid('2026-11-07')])
    expect(nextReminderDay(d, '2026-11-08', '2026-11-08')).toBe('2026-12-06')
    expect(nextReminderDay(data([]), '2026-11-08', '2026-11-08')).toBeNull()
  })

  it('writes the shade copy, hiding amounts when asked', () => {
    const [tomorrow] = remindersOn(data([series()]), '2026-11-07', '2026-11-07')
    expect(reminderCopy(tomorrow!, false, format)).toEqual({
      title: 'Netflix due tomorrow',
      body: '₹649 · Sun 8 Nov',
    })
    expect(reminderCopy(tomorrow!, true, format).body).toBe('Sun 8 Nov')
    const [late] = remindersOn(data([series()]), '2026-11-09', '2026-11-09')
    expect(reminderCopy(late!, false, format)).toEqual({
      title: 'Netflix is overdue',
      body: '₹649 · Due yesterday, no payment seen yet',
    })
    const card = series({
      name: 'HDFC card',
      amountMode: 'variable',
      amountPaise: null,
      remindDays: [0],
    })
    const [today] = remindersOn(data([card]), '2026-11-08', '2026-11-08')
    expect(reminderCopy(today!, false, format)).toEqual({
      title: 'HDFC card due today',
      body: 'Due today',
    })
  })

  it('gives each cycle a stable id in its own range', () => {
    const id = reminderNotificationId('rec:netflix', '2026-11-08')
    expect(id).toBe(reminderNotificationId('rec:netflix', '2026-11-08'))
    expect(id).not.toBe(reminderNotificationId('rec:netflix', '2026-12-08'))
    expect(id).toBeGreaterThanOrEqual(5_000_000)
    expect(id).toBeLessThan(6_000_000)
  })
})

describe('bill reminders from a statement', () => {
  it('remind on the statement due day with the amount and minimum', () => {
    const card = series({
      id: 'card',
      name: 'ICICI card',
      merchantKey: 'unnamed:ICICI:0790:debit',
      amountMode: 'variable',
      amountPaise: null,
      startsOn: '2026-01-15',
      remindDays: [1],
    })
    const d: RecurringData = {
      ...data([card]),
      bills: [
        {
          ref: 'sms:1',
          kind: 'card_bill',
          last4: '0790',
          institution: 'icici',
          merchant: null,
          amountPaise: 1234500,
          minDuePaise: 62000,
          dueOn: '2026-11-18',
          receivedOn: '2026-11-01',
        },
      ],
    }
    expect(remindersOn(d, '2026-11-14', '2026-11-14')).toEqual([])
    const [due] = remindersOn(d, '2026-11-17', '2026-11-17')
    expect(reminderCopy(due!, false, format)).toEqual({
      title: 'ICICI card due tomorrow',
      body: '₹12345 · min ₹620 · Wed 18 Nov',
    })
  })
})
