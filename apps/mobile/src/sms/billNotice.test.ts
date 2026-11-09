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

describe('parseBillNotice: statement wording seen in real texts', () => {
  it('reads HSBC with no rupee sign', () => {
    expect(
      parse(
        'HSBC Credit Card ending 1234 : Total due: 9010, minimum due: 100.50; pay by 16-Nov-26. Payment modes- https://example.in/x. Ignore if paid.',
        'VA-HSBCIM-S',
      ),
    ).toMatchObject({
      last4: '1234',
      institution: 'hsbc',
      amountPaise: 901000,
      minDuePaise: 10050,
      dueOn: '2026-11-16',
    })
  })

  it('reads ICICI "Total of … or minimum of … is due by"', () => {
    expect(
      parse(
        'ICICI Bank Credit Card XX1111 Statement is sent to ab****@example.com. Total of Rs 42,000.50 or minimum of Rs 2,100.00 is due by 19-NOV-26.',
        'JX-ICICIT-S',
      ),
    ).toMatchObject({
      last4: '1111',
      amountPaise: 4200050,
      minDuePaise: 210000,
      dueOn: '2026-11-19',
    })
  })

  it('reads SBI Card, whose texts give two digits and a dated statement', () => {
    expect(
      parse(
        'E-statement of SBI Credit Card ending XX42 dated 01/11/2026 has been mailed. If not received, SMS ENRS to 5676791. Total Amt Due Rs 1500; Min Amt Due Rs 75; Payable by 21/11/2026. Click https://example.in to pay your bill',
        'BP-MYSBIC-S',
      ),
    ).toMatchObject({
      last4: '42',
      institution: 'sbi',
      amountPaise: 150000,
      minDuePaise: 7500,
      dueOn: '2026-11-21',
    })
  })

  it('reads Axis "Total amt: INR Dr." and skips a credit balance', () => {
    expect(
      parse(
        'Statement for your Axis Bank Credit Card no. XX2222 has been generated.\nDue on: 21-11-26\nTotal amt: INR  Dr. 7398.37\nMin amt due: INR  Dr. 148.00\nTo pay, visit example.in',
        'AX-AXISBK-S',
      ),
    ).toMatchObject({ last4: '2222', amountPaise: 739837, minDuePaise: 14800, dueOn: '2026-11-21' })
    expect(
      parse(
        'Your statement for Axis Bank Credit Card no. XX2222 is generated.\nDue on: 21-11-26\nTotal amt: INR  Cr. 47.48\nMin amt due: INR   0.00',
        'AX-AXISBK-S',
      ),
    ).toBeNull()
  })

  it('skips a refund that revises the total', () => {
    expect(
      parse(
        'SHOP refund of Rs 984.00 credited to ICICI Bank Credit Card XX1111 on 02-NOV-26. Revised total due Rs 1,000.25, minimum due Rs 50.00',
      ),
    ).toBeNull()
  })
})

describe('parseBillNotice: pre-debit notices', () => {
  it('reads the HDFC e-mandate, ICICI autopay and Paytm wording', () => {
    expect(
      parse(
        'E-Mandate!\nRs.17500.00 will be deducted on 20/11/26, 00:00:00\nFor Indian Clearing Corporation Ltd mandate\nUMN abc@yespay\nMaintain Balance -HDFC Bank',
        'JM-HDFCBK-S',
      ),
    ).toMatchObject({
      merchant: 'Indian Clearing Corporation Ltd',
      amountPaise: 1750000,
      dueOn: '2026-11-20',
    })
    expect(
      parse(
        'ICICI Bank SAVINGS Account XX123 will be debited for Rs 1694.07 on 16-Nov-26 towards Autopay for OpenAI LLC, UPI Mandate, Unique Mandate Number abc@okicici',
        'AX-ICICIT-T',
      ),
    ).toMatchObject({
      last4: '123',
      merchant: 'OpenAI LLC',
      amountPaise: 169407,
      dueOn: '2026-11-16',
    })
    expect(
      parse(
        'Your upcoming automatic payment set for Policybazaar Insurance Brokers, Rs.1781 will be debited from your account on 04-11-2026. https://example.in :PPBL',
        'AXPAYTMB',
      ),
    ).toMatchObject({
      merchant: 'Policybazaar Insurance Brokers',
      amountPaise: 178100,
      dueOn: '2026-11-04',
    })
  })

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

describe('parseSms on investment texts', () => {
  it('names the payer of an HDFC fund transfer credit', () => {
    const parsed = parseSms({
      sender: 'VD-HDFCBK-S',
      body: 'Update! INR 3,10,569.65 deposited in HDFC Bank A/c XX1234 on 30-JAN-26 for FT- 2433325491-XXXXXXXXXX9159 - INDIAN CLEARING CORPORATION LIMITED -.Avl bal INR 3,11,099.90.',
    })
    expect(parsed).toMatchObject({
      outcome: 'movement',
      direction: 'credit',
      merchant: 'INDIAN CLEARING CORPORATION LIMITED',
    })
  })
})
