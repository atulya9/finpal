import { describe, expect, it } from 'vitest'
import { SMS_DATE_MAX_AGE_DAYS, smsTransactionAt } from './smsDate'

const arrival = new Date(2026, 2, 20, 9, 15, 30, 250).getTime()
const local = (y: number, m: number, d: number, h = 9, mi = 15, s = 30, ms = 250) =>
  new Date(y, m - 1, d, h, mi, s, ms).getTime()

describe('smsTransactionAt date forms', () => {
  const cases: [string, string][] = [
    ['dd-Mon-yy', 'spent on 05-Mar-26 at CAFE.'],
    ['dd-Mon-yyyy', 'spent on 05-Mar-2026 at CAFE.'],
    ['ddMonyy', 'spent on 05Mar26 at CAFE.'],
    ['ddMonyyyy', 'spent on 05MAR2026 at CAFE.'],
    ['dd Mon yy', 'spent on 05 Mar 26 at CAFE.'],
    ['dd Mon yyyy', 'spent on 05 March 2026 at CAFE.'],
    ['dd Mon, yy', 'spent on 05 Mar, 26 at CAFE.'],
    ['dd-mm-yy', 'spent on 05-03-26 at CAFE.'],
    ['dd-mm-yyyy', 'spent on 05-03-2026 at CAFE.'],
    ['dd/mm/yy', 'spent on 05/03/26 at CAFE.'],
    ['dd/mm/yyyy', 'spent on 05/03/2026 at CAFE.'],
    ['dd.mm.yy', 'spent on 05.03.26 at CAFE.'],
    ['dd.mm.yyyy', 'spent on 05.03.2026 at CAFE.'],
    ['yyyy-mm-dd', 'spent on 2026-03-05 at CAFE.'],
    ['single digit day', 'spent on 5/3/26 at CAFE.'],
  ]
  for (const [name, body] of cases) {
    it(`reads ${name}`, () => {
      expect(smsTransactionAt(body, arrival)).toBe(local(2026, 3, 5))
    })
  }

  it('reads every anchor word', () => {
    for (const anchor of ['on', 'dated', 'dt', 'dt:', 'date', 'date:', 'Date :', 'DT: ']) {
      expect(smsTransactionAt(`Debit ${anchor} 05-03-26 Rs 5`, arrival)).toBe(local(2026, 3, 5))
    }
  })

  it('needs an anchor directly before the date', () => {
    expect(smsTransactionAt('Spent 05-Mar-26 at CAFE', arrival)).toBeNull()
    expect(smsTransactionAt('Spent at CAFE, ref on the 05-Mar-26', arrival)).toBeNull()
    expect(smsTransactionAt('Spent location 05-Mar-26', arrival)).toBeNull()
  })

  it('rejects invalid calendar dates', () => {
    expect(smsTransactionAt('spent on 31-02-26', arrival)).toBeNull()
    expect(smsTransactionAt('spent on 32-01-26', arrival)).toBeNull()
    expect(smsTransactionAt('spent on 05-13-26', arrival)).toBeNull()
    expect(smsTransactionAt('spent on 00-03-26', arrival)).toBeNull()
    expect(smsTransactionAt('spent on 29-Feb-26', arrival)).toBeNull()
  })

  it('does not read amounts, balances or references as dates', () => {
    expect(smsTransactionAt('Rs 1,234.56 debited on 12.50 ref 05-03-26', arrival)).toBeNull()
    expect(smsTransactionAt('Bal on 1,234.56.78 ref 123', arrival)).toBeNull()
    expect(smsTransactionAt('Paid on 05032026 ref 120326', arrival)).toBeNull()
    expect(smsTransactionAt('Sent on 12.05', arrival)).toBeNull()
    expect(smsTransactionAt('Sent on 5 Mar 10:30', arrival)).toBeNull()
    expect(smsTransactionAt('Sent on 05-03-2026.45', arrival)).toBeNull()
  })

  it('uses the first anchored date that passes', () => {
    expect(smsTransactionAt('bill due on 28-03-26. Paid on 05-03-26', arrival)).toBe(
      local(2026, 3, 5),
    )
    expect(smsTransactionAt('Debit on 25-03-26. Paid on 05-03-26', arrival)).toBe(local(2026, 3, 5))
  })
})

describe('smsTransactionAt other kinds of date', () => {
  const phrases = [
    'Balance as on',
    'Bill due on',
    'Your due date',
    'Due date:',
    'Bill dated',
    'Statement dated',
    'Card statement date:',
    'Valid till date',
    'Valid upto on',
    'Valid until date',
    'Validity date',
    'Policy expiry date',
    'Card expires on',
    'Expiry dt',
    'Deposit maturity date',
    'FD matures on',
    'Plan will renew on',
    'Renewal date',
    'Next debit on',
    'Pay by date',
    'Pay before date',
    'Offer from date',
    'Amount will be debited on',
    'Payment scheduled on',
  ]
  for (const phrase of phrases) {
    it(`skips "${phrase}"`, () => {
      expect(smsTransactionAt(`${phrase} 05-03-26.`, arrival)).toBeNull()
    })
  }

  it('skips a future-tense auto-debit or mandate date, keeps a past one', () => {
    expect(smsTransactionAt('Auto-debit of Rs 500 will be done on 05-03-26', arrival)).toBeNull()
    expect(
      smsTransactionAt('Mandate for Rs 500 is scheduled for execution on 05-03-26', arrival),
    ).toBeNull()
    expect(smsTransactionAt('Auto-debit of Rs 500 done on 05-03-26', arrival)).toBe(
      local(2026, 3, 5),
    )
  })

  it('still reads an ordinary date after unrelated words', () => {
    expect(smsTransactionAt('Paid by UPI on 05-03-26 from A/c XX1111', arrival)).toBe(
      local(2026, 3, 5),
    )
  })
})

describe('smsTransactionAt range', () => {
  it('keeps arrival time for today and the future', () => {
    expect(smsTransactionAt('spent on 20-03-26', arrival)).toBeNull()
    expect(smsTransactionAt('spent on 21-03-26', arrival)).toBeNull()
    expect(smsTransactionAt('spent on 20-03-27', arrival)).toBeNull()
  })

  it('uses yesterday, even just after midnight', () => {
    const early = new Date(2026, 2, 20, 0, 5).getTime()
    expect(smsTransactionAt('spent on 19-03-26', early)).toBe(local(2026, 3, 19, 0, 5, 0, 0))
  })

  it('accepts day 30 and rejects day 31', () => {
    expect(SMS_DATE_MAX_AGE_DAYS).toBe(30)
    expect(smsTransactionAt('spent on 18-02-26', arrival)).toBe(local(2026, 2, 18))
    expect(smsTransactionAt('spent on 17-02-26', arrival)).toBeNull()
  })

  it('crosses a month boundary', () => {
    const at = new Date(2026, 3, 2, 8, 0).getTime()
    expect(smsTransactionAt('spent on 31-03-26', at)).toBe(local(2026, 3, 31, 8, 0, 0, 0))
  })

  it('crosses a year boundary', () => {
    const at = new Date(2027, 0, 3, 8, 0).getTime()
    expect(smsTransactionAt('spent on 31-12-26', at)).toBe(local(2026, 12, 31, 8, 0, 0, 0))
    expect(smsTransactionAt('spent on 04-12-26', at)).toBe(local(2026, 12, 4, 8, 0, 0, 0))
    expect(smsTransactionAt('spent on 03-12-26', at)).toBeNull()
  })

  it('counts calendar days across a daylight saving change', () => {
    // Whatever the zone does, 30 calendar days back is accepted and 31 is not.
    for (const month of [2, 9, 10]) {
      const at = new Date(2026, month, 28, 1, 30).getTime()
      const back = (n: number) => {
        const d = new Date(2026, month, 28 - n)
        const p = (v: number) => String(v).padStart(2, '0')
        return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`
      }
      expect(smsTransactionAt(`spent on ${back(30)}`, at)).not.toBeNull()
      expect(smsTransactionAt(`spent on ${back(31)}`, at)).toBeNull()
    }
  })

  it('returns null for an unusable arrival time', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(smsTransactionAt('spent on 05-03-26', bad)).toBeNull()
    }
  })
})

describe('smsTransactionAt time of day', () => {
  it('keeps the arrival clock without a written time', () => {
    expect(smsTransactionAt('spent on 05-03-26 at CAFE', arrival)).toBe(
      local(2026, 3, 5, 9, 15, 30, 250),
    )
  })

  it('reads HH:MM and HH:MM:SS', () => {
    expect(smsTransactionAt('spent on 05-03-26 18:30', arrival)).toBe(
      local(2026, 3, 5, 18, 30, 0, 0),
    )
    expect(smsTransactionAt('spent on 05-03-26 18:30:45', arrival)).toBe(
      local(2026, 3, 5, 18, 30, 45, 0),
    )
    expect(smsTransactionAt('spent on 05-Mar-26, at 07:05 IST', arrival)).toBe(
      local(2026, 3, 5, 7, 5, 0, 0),
    )
  })

  it('reads am and pm, with 12am and 12pm right', () => {
    const at = (t: string) => smsTransactionAt(`spent on 05-03-26 ${t}`, arrival)
    expect(at('6:30 pm')).toBe(local(2026, 3, 5, 18, 30, 0, 0))
    expect(at('6:30PM')).toBe(local(2026, 3, 5, 18, 30, 0, 0))
    expect(at('06:30 am')).toBe(local(2026, 3, 5, 6, 30, 0, 0))
    expect(at('12:10 am')).toBe(local(2026, 3, 5, 0, 10, 0, 0))
    expect(at('12:10 pm')).toBe(local(2026, 3, 5, 12, 10, 0, 0))
  })

  it('ignores an invalid clock and keeps the arrival clock', () => {
    const kept = local(2026, 3, 5)
    expect(smsTransactionAt('spent on 05-03-26 25:10', arrival)).toBe(kept)
    expect(smsTransactionAt('spent on 05-03-26 10:75', arrival)).toBe(kept)
    expect(smsTransactionAt('spent on 05-03-26 10:30:99', arrival)).toBe(kept)
    expect(smsTransactionAt('spent on 05-03-26 13:30 pm', arrival)).toBe(kept)
    expect(smsTransactionAt('spent on 05-03-26 0:30 am', arrival)).toBe(kept)
  })

  it('ignores a time far from the date', () => {
    expect(
      smsTransactionAt('spent on 05-03-26 at a very long merchant name here 18:30', arrival),
    ).toBe(local(2026, 3, 5))
    expect(smsTransactionAt('spent on 05-03-26 Rs 12 bal 4:30', arrival)).toBe(local(2026, 3, 5))
  })
})

describe('review regressions', () => {
  const arrival = new Date(2026, 2, 20, 11, 0, 0).getTime()

  it('reads a clock time joined to the date with a colon', () => {
    const at = smsTransactionAt('Sent Rs.5 On 2026-03-16:09:40:54 To X', arrival)
    expect(new Date(at!).getHours()).toBe(9)
    expect(new Date(at!).getDate()).toBe(16)
    const numeric = smsTransactionAt('Sent Rs.5 on 16-03-26:09:40 to X', arrival)
    expect(new Date(numeric!).getMinutes()).toBe(40)
  })

  it('stops at a transaction dated today, ignoring a later older date', () => {
    expect(
      smsTransactionAt('Rs.5 credited on 20-03-26 for order dated 05-03-26', arrival),
    ).toBeNull()
  })

  it('does not read a clock from another sentence or a longer number', () => {
    const next = smsTransactionAt('Rs.5 debited on 16-03-26. Call 10:15 for help', arrival)
    expect(new Date(next!).getHours()).toBe(11)
    const long = smsTransactionAt('Rs.5 debited on 16-03-26 Ref 12:3456', arrival)
    expect(new Date(long!).getHours()).toBe(11)
  })
})

it('keeps the arrival date on a refund that names the purchase date', () => {
  const arrival = new Date(2026, 2, 20, 11, 0, 0).getTime()
  expect(smsTransactionAt('Refund of Rs 500 for order dated 05-03-26 credited', arrival)).toBeNull()
})
