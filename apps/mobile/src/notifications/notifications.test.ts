import { describe, expect, it } from 'vitest'
import {
  notificationTextColors,
  parseNotificationOpen,
  shouldNotifyRegistration,
  summaryActions,
  alertAccounts,
  alertLine,
  transactionAlert,
  transactionNotificationId,
  ACTION_TITLES,
  SUMMARY_NOTIFICATION_IDS,
} from './alert'
import {
  DEFAULT_NOTIFICATION_PREFS,
  formatClock,
  notificationPrefsLabel,
  parseNotificationPrefs,
} from './prefs'
import {
  armSchedules,
  filtersCoveringWindow,
  missedSummarySlots,
  nextDaily,
  nextMonthly,
  nextWeekly,
  previousDaily,
  scheduledAlarms,
  summaryWindow,
} from './schedule'
import { summarizeWindow, summaryNotification, type SummaryTxn } from './summary'

function at(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(year, month - 1, day, hour, minute, 0, 0)
}

function sms(partial: Partial<SummaryTxn> & Pick<SummaryTxn, 'receivedAt'>): SummaryTxn {
  return {
    origin: 'sms',
    amountPaise: 100_00,
    kind: 'spend',
    direction: 'debit',
    ignored: false,
    confirmed: true,
    ...partial,
  }
}

describe('notification prefs', () => {
  it('falls back when the stored value is unusable', () => {
    expect(parseNotificationPrefs(null)).toEqual(DEFAULT_NOTIFICATION_PREFS)
    expect(
      parseNotificationPrefs({
        perTransaction: true,
        daily: { enabled: true, hour: 99, minute: 4 },
        weekly: { enabled: true, weekday: 3, hour: 8, minute: 30 },
        monthly: { enabled: true, day: 31, hour: 9, minute: 0 },
        sent: { daily: 5, weekly: -1, monthly: 1.5 },
      }),
    ).toMatchObject({
      perTransaction: true,
      daily: { enabled: true, hour: 21, minute: 4 },
      weekly: { weekday: 3, hour: 8, minute: 30 },
      monthly: { day: 1, hour: 9, minute: 0 },
      sent: { daily: 5, weekly: 0, monthly: 0 },
    })
  })

  it('formats the clock and the customize label', () => {
    expect(formatClock(0, 0)).toBe('12:00 am')
    expect(formatClock(12, 5)).toBe('12:05 pm')
    expect(formatClock(21, 0)).toBe('9:00 pm')
    expect(notificationPrefsLabel(DEFAULT_NOTIFICATION_PREFS)).toBe('Off')
    expect(
      notificationPrefsLabel({
        ...DEFAULT_NOTIFICATION_PREFS,
        perTransaction: true,
        daily: { ...DEFAULT_NOTIFICATION_PREFS.daily, enabled: true },
      }),
    ).toBe('2 on')
    expect(
      notificationPrefsLabel({
        ...DEFAULT_NOTIFICATION_PREFS,
        daily: { ...DEFAULT_NOTIFICATION_PREFS.daily, enabled: true },
      }),
    ).toBe('Daily')
  })
})

describe('summary schedule', () => {
  const now = at(2026, 10, 16, 18, 0)

  it('picks the next slot after now', () => {
    expect(nextDaily(21, 0, now).getTime()).toBe(at(2026, 10, 16, 21, 0).getTime())
    expect(nextDaily(9, 0, now).getTime()).toBe(at(2026, 10, 17, 9, 0).getTime())
    expect(nextDaily(18, 0, now).getTime()).toBe(at(2026, 10, 17, 18, 0).getTime())
    expect(nextWeekly(now.getDay(), 20, 0, now).getTime()).toBe(at(2026, 10, 16, 20, 0).getTime())
    expect(nextWeekly(now.getDay(), 9, 0, now).getTime()).toBe(at(2026, 10, 23, 9, 0).getTime())
    expect(nextMonthly(28, 9, 0, now).getTime()).toBe(at(2026, 10, 28, 9, 0).getTime())
    expect(nextMonthly(1, 9, 0, now).getTime()).toBe(at(2026, 11, 1, 9, 0).getTime())
  })

  it('covers the time since the previous alert, through this one', () => {
    const daily = summaryWindow('daily', at(2026, 10, 16, 21, 0))
    expect(daily.from.getTime()).toBe(at(2026, 10, 15, 21, 0).getTime())
    expect(daily.to.getTime()).toBe(at(2026, 10, 16, 21, 0).getTime())
    const weekly = summaryWindow('weekly', at(2026, 10, 16, 20, 0))
    expect(weekly.from.getTime()).toBe(at(2026, 10, 9, 20, 0).getTime())
    const monthly = summaryWindow('monthly', at(2026, 10, 1, 9, 0))
    expect(monthly.from.getTime()).toBe(at(2026, 9, 1, 9, 0).getTime())
  })

  it('arms a newly enabled summary so yesterday is not sent immediately', () => {
    const enabled = {
      ...DEFAULT_NOTIFICATION_PREFS,
      daily: { enabled: true, hour: 21, minute: 0 },
    }
    const armed = armSchedules(DEFAULT_NOTIFICATION_PREFS, enabled, now)
    expect(armed.sent.daily).toBe(previousDaily(21, 0, now).getTime())
    expect(missedSummarySlots(armed, now)).toEqual([])
    expect(scheduledAlarms(armed, now)).toEqual([
      { cadence: 'daily', at: at(2026, 10, 16, 21, 0).getTime() },
    ])
  })

  it("starts bill reminders tomorrow when turned on after today's time", () => {
    const evening = at(2026, 10, 16, 20, 0)
    const on = { ...DEFAULT_NOTIFICATION_PREFS.bills, enabled: true, hour: 9, minute: 0 }
    const armed = armSchedules(
      DEFAULT_NOTIFICATION_PREFS,
      { ...DEFAULT_NOTIFICATION_PREFS, bills: on },
      evening,
    )
    expect(armed.sent.bills).toBe(at(2026, 10, 16, 9, 0).getTime())
    // A time still ahead today keeps today's reminder.
    const later = armSchedules(
      DEFAULT_NOTIFICATION_PREFS,
      { ...DEFAULT_NOTIFICATION_PREFS, bills: { ...on, hour: 21 } },
      evening,
    )
    expect(later.sent.bills).toBe(0)
    const off = armSchedules(armed, { ...armed, bills: { ...on, enabled: false } }, evening)
    expect(off.sent.bills).toBe(0)
  })

  it('reports a slot once when its alarm was missed', () => {
    const prefs = {
      ...DEFAULT_NOTIFICATION_PREFS,
      daily: { enabled: true, hour: 21, minute: 0 },
      sent: { ...DEFAULT_NOTIFICATION_PREFS.sent, daily: at(2026, 10, 15, 21, 0).getTime() },
    }
    expect(missedSummarySlots(prefs, at(2026, 10, 16, 22, 0))).toEqual([
      { cadence: 'daily', at: at(2026, 10, 16, 21, 0).getTime() },
    ])
    expect(
      missedSummarySlots(
        {
          ...prefs,
          sent: { ...prefs.sent, daily: at(2026, 10, 16, 21, 0).getTime() },
        },
        at(2026, 10, 16, 22, 0),
      ),
    ).toEqual([])
  })

  it("maps a summary window onto Activity's inclusive custom range", () => {
    const filters = filtersCoveringWindow(
      at(2026, 10, 10).toISOString(),
      at(2026, 10, 16, 20, 0).toISOString(),
    )
    expect(filters?.filter.date).toEqual({
      preset: 'custom',
      from: '2026-10-10',
      to: '2026-10-16',
    })
  })
})

describe('summary copy', () => {
  const window = summaryWindow('daily', at(2026, 10, 16, 21, 0))

  it('counts parsed spend and income, and skips manual and ignored rows', () => {
    const totals = summarizeWindow(
      [
        sms({ receivedAt: at(2026, 10, 16, 12).toISOString(), amountPaise: 240_00 }),
        sms({
          receivedAt: at(2026, 10, 16, 13).toISOString(),
          amountPaise: 80_00,
          kind: 'income',
          direction: 'credit',
        }),
        sms({ receivedAt: at(2026, 10, 16, 14).toISOString(), ignored: true, amountPaise: 999_00 }),
        sms({
          receivedAt: at(2026, 10, 16, 15).toISOString(),
          origin: 'manual',
          amountPaise: 50_00,
        }),
        sms({
          receivedAt: at(2026, 10, 15, 12).toISOString(),
          amountPaise: 10_00,
        }),
        sms({
          receivedAt: at(2026, 10, 16, 16).toISOString(),
          kind: 'unknown',
          confirmed: false,
          amountPaise: 20_00,
        }),
      ],
      window,
    )
    expect(totals).toEqual({
      spendPaise: 240_00,
      incomePaise: 80_00,
      reviewCount: 1,
      transferCount: 0,
    })
    expect(summaryNotification('daily', window, totals!)).toEqual({
      title: 'Last 24 hours',
      body: '15–16 Oct · −₹240.00 · +₹80.00 · Needs Review',
      spans: [
        { text: '−₹240.00', light: '#9E3D3D', dark: '#F0A8A8' },
        { text: '+₹80.00', light: '#1C6B48', dark: '#9AD4B4' },
      ],
    })
  })

  it('titles each summary for the period that just ended', () => {
    const totals = { spendPaise: 100, incomePaise: 0, reviewCount: 0, transferCount: 0 }
    const end = at(2026, 11, 1, 9, 0)
    const titleFor = (cadence: 'daily' | 'weekly' | 'monthly') =>
      summaryNotification(cadence, summaryWindow(cadence, end), totals).title
    expect(titleFor('daily')).toBe('Last 24 hours')
    expect(titleFor('weekly')).toBe('Last 7 days')
    expect(titleFor('monthly')).toBe('Last month')
  })

  it('includes a text after the previous alert and leaves out one before it', () => {
    const window = summaryWindow('daily', at(2026, 10, 16, 21, 0))
    const totals = summarizeWindow(
      [
        sms({ receivedAt: at(2026, 10, 15, 21, 30).toISOString(), amountPaise: 50_00 }),
        sms({ receivedAt: at(2026, 10, 15, 20, 0).toISOString(), amountPaise: 70_00 }),
      ],
      window,
    )
    expect(totals).toEqual({
      spendPaise: 50_00,
      incomePaise: 0,
      reviewCount: 0,
      transferCount: 0,
    })
  })

  it('stays quiet when the period has no parsed texts to report', () => {
    expect(
      summarizeWindow(
        [
          sms({ receivedAt: at(2026, 10, 16, 12).toISOString(), ignored: true }),
          sms({ receivedAt: at(2026, 10, 16, 13).toISOString(), origin: 'manual' }),
        ],
        window,
      ),
    ).toBeNull()
  })

  it('names a transfer-only week', () => {
    const week = summaryWindow('weekly', at(2026, 10, 16, 20, 0))
    const totals = summarizeWindow(
      [
        sms({
          receivedAt: at(2026, 10, 12, 9).toISOString(),
          kind: 'transfer',
          amountPaise: 1_000_00,
        }),
      ],
      week,
    )
    expect(summaryNotification('weekly', week, totals!).body).toBe('9–16 Oct · 1 transfer')
  })
})

describe('per-transaction alert line', () => {
  const base = {
    id: 't1',
    amountPaise: 240_00,
    kind: 'spend' as const,
    direction: 'debit' as const,
    note: 'Swiggy',
    merchant: null,
    confirmed: true,
    ignored: false,
  }

  it('splits the account off so the shade can draw its mark', () => {
    const row = { ...base, accountLabel: '1234', accounts: [{ iconKey: 'hdfc', label: '1234' }] }
    expect(transactionAlert(row)?.body).toBe('Swiggy · 1234')
    expect(alertLine(row)).toEqual({
      lead: 'Swiggy',
      accounts: [{ iconKey: 'hdfc', label: '1234' }],
    })
  })

  it('keeps both sides of a transfer in order', () => {
    const row = {
      ...base,
      kind: 'transfer' as const,
      note: '',
      accountLabel: '1234 → 5678',
      accounts: [
        { iconKey: 'hdfc', label: '1234' },
        { iconKey: null, label: '5678' },
      ],
    }
    expect(alertLine(row)).toEqual({
      lead: 'Transfer',
      accounts: [
        { iconKey: 'hdfc', label: '1234' },
        { iconKey: null, label: '5678' },
      ],
    })
  })

  it('shows the counterparty only on a transfer, and skips a side with no caption', () => {
    const from = { iconKey: 'hdfc', label: '1234' }
    const to = { iconKey: 'icici', label: '5678' }
    expect(alertAccounts('transfer', from, to)).toEqual([from, to])
    expect(alertAccounts('spend', from, to)).toEqual([from])
    expect(alertAccounts('transfer', { iconKey: null, label: null }, to)).toEqual([
      { iconKey: null, label: 'No account' },
      to,
    ])
    expect(alertAccounts('transfer', from, { iconKey: null, label: null })).toEqual([
      from,
      { iconKey: null, label: 'No account' },
    ])
    expect(
      alertAccounts('transfer', { iconKey: null, label: null }, { iconKey: null, label: null }),
    ).toEqual([])
    expect(alertAccounts('income', { iconKey: 'sbi', label: null }, to)).toEqual([])
  })

  it('drops blank sides and leaves a line with no account plain', () => {
    expect(alertLine({ ...base, accounts: [{ iconKey: 'sbi', label: '  ' }] })).toEqual({
      lead: 'Swiggy',
      accounts: [],
    })
    expect(alertLine({ ...base, confirmed: false })).toEqual({
      lead: 'Needs Review · Swiggy',
      accounts: [],
    })
  })
})

describe('per-transaction alerts', () => {
  it('alerts only for a new live registration', () => {
    expect(
      shouldNotifyRegistration({
        source: 'live',
        booked: true,
        originRef: 'sms-1',
        messageId: 'sms-1',
        ignored: false,
      }),
    ).toBe(true)
    expect(
      shouldNotifyRegistration({
        source: 'inbox',
        booked: true,
        originRef: 'sms-1',
        messageId: 'sms-1',
        ignored: false,
      }),
    ).toBe(false)
    expect(
      shouldNotifyRegistration({
        source: 'live',
        booked: true,
        originRef: 'sms-1',
        messageId: 'sms-2',
        ignored: false,
      }),
    ).toBe(false)
    expect(
      shouldNotifyRegistration({
        source: 'live',
        booked: false,
        originRef: 'sms-1',
        messageId: 'sms-1',
        ignored: false,
      }),
    ).toBe(false)
  })

  it('offers Mark as ignored on a booked row and Confirm on a review', () => {
    expect(
      transactionAlert({
        id: 't1',
        amountPaise: 240_00,
        kind: 'spend',
        direction: 'debit',
        note: 'Swiggy',
        merchant: 'SWIGGY',
        confirmed: true,
        ignored: false,
      }),
    ).toEqual({
      title: '−₹240.00',
      body: 'Swiggy',
      actions: ['ignore'],
    })
    expect(
      transactionAlert({
        id: 't4',
        amountPaise: 85_000_00,
        kind: 'income',
        direction: 'credit',
        note: 'Salary',
        merchant: null,
        confirmed: true,
        ignored: false,
      }),
    ).toMatchObject({ title: '+₹85,000.00', body: 'Salary' })
    expect(
      transactionAlert({
        id: 't5',
        amountPaise: 25_000_00,
        kind: 'transfer',
        direction: 'debit',
        note: '',
        merchant: null,
        confirmed: true,
        ignored: false,
      }),
    ).toMatchObject({ title: '₹25,000.00', body: 'Transfer' })
    expect(
      transactionAlert({
        id: 't7',
        amountPaise: 240_00,
        kind: 'spend',
        direction: 'debit',
        note: 'Swiggy',
        merchant: 'SWIGGY',
        confirmed: true,
        ignored: false,
        accountLabel: '0460',
      }),
    ).toMatchObject({ body: 'Swiggy · 0460' })
    expect(
      transactionAlert({
        id: 't8',
        amountPaise: 25_000_00,
        kind: 'transfer',
        direction: 'debit',
        note: '',
        merchant: null,
        confirmed: true,
        ignored: false,
        accountLabel: '5544 → 6321',
      }),
    ).toMatchObject({ body: 'Transfer · 5544 → 6321' })
    expect(notificationTextColors({ kind: 'income', direction: 'credit' })).toEqual({
      light: '#1C6B48',
      dark: '#9AD4B4',
    })
    expect(notificationTextColors({ kind: 'spend', direction: 'debit' })).toEqual({
      light: '#9E3D3D',
      dark: '#F0A8A8',
    })
    expect(notificationTextColors({ kind: 'transfer', direction: 'debit' })).toEqual({
      light: '#1C2430',
      dark: '#F4F0E6',
    })
    expect(notificationTextColors('summary')).toBeNull()
    expect(
      transactionAlert({
        id: 't2',
        amountPaise: 20_00,
        kind: 'unknown',
        direction: 'debit',
        note: '',
        merchant: null,
        confirmed: false,
        ignored: false,
      }),
    ).toMatchObject({ title: '−₹20.00', body: 'Needs Review', actions: ['confirm', 'ignore'] })
    expect(
      transactionAlert({
        id: 't6',
        amountPaise: 640_00,
        kind: 'unknown',
        direction: 'debit',
        note: '',
        merchant: 'Uber',
        confirmed: false,
        ignored: false,
      }),
    ).toMatchObject({ body: 'Needs Review · Uber', actions: ['confirm', 'ignore'] })
    expect(
      transactionAlert({
        id: 't3',
        amountPaise: 20_00,
        kind: 'spend',
        direction: 'debit',
        note: '',
        merchant: null,
        confirmed: true,
        ignored: true,
      }),
    ).toBeNull()
  })

  it('does not put a ledger action on a summary', () => {
    expect(summaryActions('daily')).toEqual([])
    expect(summaryActions('weekly')).toEqual([])
    expect(summaryActions('monthly')).toEqual([])
    expect(ACTION_TITLES.ignore).toBe('Mark as ignored')
  })

  it('keeps summary notification ids out of the per-transaction range', () => {
    const id = transactionNotificationId('txn-123')
    expect(id).toBeGreaterThanOrEqual(80_000)
    expect(id).toBe(transactionNotificationId('txn-123'))
    expect(Object.values(SUMMARY_NOTIFICATION_IDS)).not.toContain(id)
  })

  it('reads an open request', () => {
    expect(parseNotificationOpen({ openKind: 'transaction', transactionId: 't1' })).toEqual({
      kind: 'transaction',
      id: 't1',
    })
    expect(parseNotificationOpen({ openKind: 'range', from: 'a', to: 'b' })).toEqual({
      kind: 'range',
      from: 'a',
      to: 'b',
    })
    expect(parseNotificationOpen({ openKind: 'transaction' })).toBeNull()
  })
})

describe('bill reminder prefs', () => {
  it('defaults to off at 9 am, following App lock for amounts', () => {
    const prefs = parseNotificationPrefs(null)
    expect(prefs.bills).toEqual({ enabled: false, hour: 9, minute: 0, hideAmounts: null })
    expect(prefs.billSnoozes).toEqual([])
    expect(prefs.billPaid).toEqual([])
    expect(prefs.sent.bills).toBe(0)
  })

  it('keeps valid bill settings and snoozes, dropping bad ones', () => {
    const prefs = parseNotificationPrefs({
      bills: { enabled: true, hour: 20, minute: 30, hideAmounts: false },
      billSnoozes: [
        { seriesId: 'rec:1', dueOn: '2026-11-08', until: '2026-11-10' },
        { seriesId: 'rec:2', dueOn: 'soon', until: '2026-11-10' },
        { seriesId: '', dueOn: '2026-11-08', until: '2026-11-10' },
      ],
      billPaid: [
        { seriesId: 'rec:1', dueOn: '2026-11-08' },
        { seriesId: 'rec:1', dueOn: 'x' },
      ],
      sent: { bills: 1_700_000_000_000 },
    })
    expect(prefs.billPaid).toEqual([{ seriesId: 'rec:1', dueOn: '2026-11-08' }])
    expect(prefs.bills).toEqual({ enabled: true, hour: 20, minute: 30, hideAmounts: false })
    expect(prefs.billSnoozes).toEqual([
      { seriesId: 'rec:1', dueOn: '2026-11-08', until: '2026-11-10' },
    ])
    expect(prefs.sent.bills).toBe(1_700_000_000_000)
    expect(notificationPrefsLabel(prefs)).toBe('Bills')
  })
})
