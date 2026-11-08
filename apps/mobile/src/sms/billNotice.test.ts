import { describe, expect, it } from 'vitest'
import { parseBillNotice } from './billNotice'
import { parseSms } from './parseSms'

/** 1 Nov 2026, 10:00 local. */
const RECEIVED = new Date(2026, 10, 1, 10, 0).getTime()

function parse(body: string, sender = 'AX-ICICIB-S') {
  return parseBillNotice({ sender, body, receivedAt: RECEIVED })
}

describe('parseBillNotice: card statements', () => {
  it('reads total, minimum and due date', () => {
    expect(
      parse(
        'Statement for ICICI Bank Credit Card XX0790 has been generated. Total Amount Due: INR 12,345.67. Minimum Amount Due: INR 620.00. Payment Due Date: 18-NOV-26.',
      ),
    ).toEqual({
      kind: 'card_bill',
      last4: '0790',
      institution: 'icici',
      merchant: null,
      amountPaise: 1234567,
      minDuePaise: 62000,
      dueOn: '2026-11-18',
      receivedOn: '2026-11-01',
    })
  })

  it('reads the short forms other banks use', () => {
    const hdfc = parse(
      'HDFC Bank Credit Card ending 4421 statement: Total due Rs.8,210.00, Min. due Rs.410.00, payment due by 05/12/2026.',
      'VM-HDFCBK-S',
    )
    expect(hdfc).toMatchObject({
      last4: '4421',
      institution: 'hdfc',
      amountPaise: 821000,
      minDuePaise: 41000,
      dueOn: '2026-12-05',
    })
    const sbi = parse(
      'Your SBI Card statement for card ending 1234 is sent. Total Amt Due Rs 5,000; Min Amt Due Rs 250; Payable by 20 Nov 2026.',
      'AD-SBICRD-S',
    )
    expect(sbi).toMatchObject({
      last4: '1234',
      amountPaise: 500000,
      minDuePaise: 25000,
      dueOn: '2026-11-20',
    })
  })

  it('takes a due date with no year as the next one', () => {
    expect(
      parse('Card XX0790: Total amount due Rs 2,000. Due date: 18 Nov. Pay on time.')?.dueOn,
    ).toBe('2026-11-18')
  })

  it('needs a due date that makes sense', () => {
    expect(parse('Total amount due Rs 2,000 on your card XX0790.')).toBeNull()
    expect(parse('Total amount due Rs 2,000. Due date: 18-NOV-24.')).toBeNull()
  })
})

describe('parseBillNotice: pre-debit notices', () => {
  it('reads a UPI autopay notice', () => {
    expect(
      parse(
        'Dear Customer, Rs.649.00 will be debited from your A/c XX9212 on 08-Nov-26 towards NETFLIX for UPI-Mandate. UMN: abc@icici',
      ),
    ).toEqual({
      kind: 'upcoming',
      last4: '9212',
      institution: 'icici',
      merchant: 'NETFLIX',
      amountPaise: 64900,
      minDuePaise: null,
      dueOn: '2026-11-08',
      receivedOn: '2026-11-01',
    })
  })

  it('reads an e-mandate presentation notice', () => {
    expect(
      parse(
        'ACH debit of Rs 17,122.00 towards UNION BANK OF INDIA will be presented on 25/11/2026 to your account ending 9212.',
      ),
    ).toMatchObject({
      merchant: 'UNION BANK OF INDIA',
      amountPaise: 1712200,
      dueOn: '2026-11-25',
      last4: '9212',
    })
  })

  it('leaves out requests for money, credits and texts with no date', () => {
    expect(
      parse(
        'IGP has requested money from you. Rs.2034 will be debited from your account on approving the request',
      ),
    ).toBeNull()
    expect(parse('Rs 500 will be credited to your A/c XX1234 on 05-Nov-26')).toBeNull()
    expect(parse('Rs 649 will be debited from your A/c XX9212 for NETFLIX')).toBeNull()
  })

  it('ignores a debit that already happened', () => {
    expect(parse('Rs 649 debited from A/c XX9212 on 01-Nov-26 towards NETFLIX')).toBeNull()
  })
})

describe('parseSms on bill texts', () => {
  it('never books a pre-debit notice as a payment', () => {
    expect(
      parseSms({
        sender: 'UNIONB',
        body: 'ACH debit of Rs 17,122.00 towards UNION BANK OF INDIA will be presented on 25/11/2026 to your account ending 9212.',
      }),
    ).toEqual({ outcome: 'ignore', reason: 'upcoming' })
  })
})
