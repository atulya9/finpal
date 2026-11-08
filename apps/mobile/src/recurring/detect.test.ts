import { describe, expect, it } from 'vitest'
import { investmentRole, detectRecurring, type DetectTxn, type RecurringSeries } from '.'

let seq = 0
function row(day: string, amountPaise: number, patch: Partial<DetectTxn> = {}): DetectTxn {
  seq += 1
  return {
    id: `tx:${seq}`,
    ref: `sms:${seq}`,
    day,
    amountPaise,
    direction: 'debit',
    note: '',
    label: 'Netflix',
    merchantKey: 'merchant:netflix',
    accountId: null,
    counterpartyAccountId: null,
    counts: true,
    kind: 'spend',
    categoryId: 'cat:subs',
    ...patch,
  }
}

const monthly = (days: string[], amounts: number | number[], patch: Partial<DetectTxn> = {}) =>
  days.map((day, i) => row(day, Array.isArray(amounts) ? amounts[i]! : amounts, patch))

const today = '2026-10-20'

describe('detectRecurring', () => {
  it('finds a fixed monthly bill paid a day or two either side', () => {
    const [found] = detectRecurring(
      monthly(['2026-06-25', '2026-07-24', '2026-08-26', '2026-09-25'], 1712200, {
        merchantKey: 'raw:UNION BANK OF INDIA UMRN: HDFC70126',
        label: 'UNION BANK OF INDIA UMRN: HDFC70126',
        kind: 'transfer',
      }),
      [],
      today,
    )
    expect(found).toMatchObject({
      name: 'Union Bank Of India',
      cadence: 'month',
      startsOn: '2026-09-25',
      amountPaise: 1712200,
      hits: 4,
      kind: 'transfer',
    })
  })

  it('finds a card bill whose amount varies, counting a split payment once', () => {
    const rows = monthly(
      ['2026-05-10', '2026-06-03', '2026-06-09', '2026-07-10', '2026-08-10', '2026-09-09'],
      [4200000, 1000000, 3000000, 9000000, 5500000, 4255720],
      { merchantKey: 'unnamed:ICICI:8006:credit', label: 'Transfer', kind: 'transfer' },
    )
    const [found] = detectRecurring(rows, [], today)
    expect(found).toMatchObject({ name: 'ICICI ••8006', amountPaise: null, hits: 5 })
  })

  it('handles month ends: the 30th, 31st and 28 Feb are the same day', () => {
    const rows = monthly(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'], 50000)
    const [found] = detectRecurring(rows, [], '2026-05-10')
    expect(found?.hits).toBe(4)
  })

  it('leaves out several transfers a month, and a shop paid now and then', () => {
    const transfers = ['2026-07', '2026-08', '2026-09', '2026-10'].flatMap((m) =>
      ['01', '01', '02'].map((d) => `${m}-${d}`),
    )
    expect(detectRecurring(monthly(transfers, 1000000), [], today)).toEqual([])
    const shop = monthly(
      ['2026-06-01', '2026-06-26', '2026-07-04', '2026-08-01', '2026-08-08', '2026-09-15'],
      30000,
    )
    expect(detectRecurring(shop, [], today)).toEqual([])
  })

  it('leaves out shops paid all through the month', () => {
    const days = ['01', '06', '11', '15', '20', '27'].flatMap((d) =>
      ['2026-06', '2026-07', '2026-08', '2026-09'].map((m) => `${m}-${d}`),
    )
    expect(
      detectRecurring(monthly(days, 30000, { merchantKey: 'merchant:zomato' }), [], today),
    ).toEqual([])
  })

  it('needs three months, recent payment, and few gaps', () => {
    expect(detectRecurring(monthly(['2026-08-08', '2026-09-08'], 64900), [], today)).toEqual([])
    expect(
      detectRecurring(
        monthly(['2026-02-08', '2026-03-08', '2026-04-08', '2026-05-08'], 64900),
        [],
        today,
      ),
    ).toEqual([])
    expect(
      detectRecurring(
        monthly(['2026-01-08', '2026-04-08', '2026-07-08', '2026-10-08'], 64900),
        [],
        today,
      ),
    ).toEqual([])
  })

  it('skips merchants already tracked or dismissed, and ignored or credit rows', () => {
    const rows = monthly(['2026-07-08', '2026-08-08', '2026-09-08', '2026-10-08'], 64900)
    const dismissed = {
      name: 'Netflix',
      merchantKey: 'merchant:netflix',
      status: 'dismissed',
    } as RecurringSeries
    expect(detectRecurring(rows, [dismissed], today)).toEqual([])
    expect(
      detectRecurring(
        rows.map((r) => ({ ...r, counts: false })),
        [],
        today,
      ),
    ).toEqual([])
    expect(
      detectRecurring(
        rows.map((r) => ({ ...r, direction: 'credit' as const })),
        [],
        today,
      ),
    ).toEqual([])
  })

  it('groups rows without a merchant key by their title, never by a generic one', () => {
    const rent = monthly(['2026-07-05', '2026-08-05', '2026-09-04', '2026-10-05'], 2500000, {
      merchantKey: null,
      label: 'Rent',
      note: 'Rent',
    })
    expect(detectRecurring(rent, [], today)[0]).toMatchObject({ name: 'Rent', merchantKey: null })
    const generic = rent.map((r) => ({ ...r, label: 'Spend', note: '' }))
    expect(detectRecurring(generic, [], today)).toEqual([])
  })
})

describe('investments', () => {
  it('suggests a SIP as an investment, a bill as a bill', () => {
    const [sip] = detectRecurring(
      monthly(['2026-07-20', '2026-08-20', '2026-09-20', '2026-10-20'], 1750000, {
        merchantKey: 'raw:Indian Clearing Corpor',
        label: 'Indian Clearing Corpor',
        kind: 'transfer',
      }),
      [],
      today,
    )
    expect(sip?.role).toBe('investment')
    const [bill] = detectRecurring(
      monthly(['2026-07-08', '2026-08-08', '2026-09-08', '2026-10-08'], 64900),
      [],
      today,
    )
    expect(bill?.role).toBe('bill')
  })

  it('reads investment words in a payee or note', () => {
    expect(investmentRole(['HDFC Mutual Fund'])).toBe('investment')
    expect(investmentRole(['Zerodha Coin SIP'])).toBe('investment')
    expect(investmentRole(['Netflix', 'merchant:netflix'])).toBe('bill')
    expect(investmentRole(['Coinbase'])).toBe('bill')
  })
})
