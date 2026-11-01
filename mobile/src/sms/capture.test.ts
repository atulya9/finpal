import { describe, expect, it } from 'vitest'
import { decideSmsCapture, type OpenSms } from './capture'
import type { SavedAccountRef } from './draft'

const hdfc: SavedAccountRef = { id: 'hdfc-1', last4: '1111', iconKey: 'hdfc' }
const icici: SavedAccountRef = { id: 'icici-1', last4: '2222', iconKey: 'icici' }
const accounts = [hdfc, icici]

function row(overrides: Partial<OpenSms> & Pick<OpenSms, 'id'>): OpenSms {
  return {
    originRef: null,
    kind: 'spend',
    direction: 'debit',
    amountPaise: 0,
    accountLast4: null,
    institution: null,
    counterpartyLast4: null,
    upiRef: null,
    instrument: null,
    ignored: false,
    ...overrides,
  }
}

describe('decideSmsCapture', () => {
  it('books a bank debit as one expense', () => {
    const decision = decideSmsCapture(
      {
        id: 'm1',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from a/c XX1111 and credited to swiggy@ybl. UPI Ref 210987654321.',
      },
      accounts,
      [],
    )
    expect(decision).toMatchObject({
      type: 'insert',
      originRef: 'm1',
      book: {
        kind: 'spend',
        accountId: 'hdfc-1',
        merchant: 'swiggy@ybl',
        amountPaise: 10000,
        upiRef: '210987654321',
      },
    })
  })

  it('books a two-account text as one transfer', () => {
    const decision = decideSmsCapture(
      {
        id: 'm2',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS Ref 123456789012.',
      },
      accounts,
      [],
    )
    expect(decision).toMatchObject({
      type: 'insert',
      book: {
        kind: 'transfer',
        direction: 'debit',
        accountId: 'hdfc-1',
        counterpartyAccountId: 'icici-1',
        merchant: null,
      },
    })
  })

  it('drops codes, wallets, and amounts it cannot place', () => {
    expect(
      decideSmsCapture(
        {
          id: 'otp',
          receivedAt: 1_800_000_000_000,
          sender: 'VM-HDFCBK-S',
          body: '654321 is your OTP for payment of Rs.500.00. Do not share it.',
        },
        accounts,
        [],
      ),
    ).toEqual({ type: 'skip' })
    expect(
      decideSmsCapture(
        {
          id: 'wallet',
          receivedAt: 1_800_000_000_000,
          sender: 'VM-PHONEPE-S',
          body: 'Rs.500.00 debited from A/c XX1111 to swiggy@ybl.',
        },
        accounts,
        [],
      ),
    ).toEqual({ type: 'skip' })
    expect(
      decideSmsCapture(
        {
          id: 'cap',
          receivedAt: 1_800_000_000_000,
          sender: 'VM-HDFCBK-S',
          body: 'Rs.50,00,00,000.00 debited from A/c XX1111.',
        },
        accounts,
        [],
      ),
    ).toMatchObject({
      type: 'review',
      review: { institution: 'hdfc', amountPaise: null, accountLast4: '1111' },
    })
  })

  it('does not pair a booked text with an unconfirmed review', () => {
    const decision = decideSmsCapture(
      {
        id: 'credit-1',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.',
      },
      accounts,
      [
        row({
          id: 'review-1',
          kind: 'unknown',
          direction: 'debit',
          amountPaise: 500000,
          accountLast4: '1111',
          counterpartyLast4: '2222',
          confirmed: false,
          messages: [
            {
              id: 'debit-review',
              sender: 'VM-HDFCBK-S',
              body: 'Your A/c XX1111 is debited by Rs.5,000.00 and credited to A/c XX2222.',
              receivedAt: 1_800_000_000_000,
              source: 'live',
            },
          ],
        }),
      ],
    )
    expect(decision.type).toBe('insert')
  })

  it('turns the later credit text into the same transfer', () => {
    const open = [
      row({
        id: 'row-1',
        originRef: 'debit-1',
        kind: 'spend',
        direction: 'debit',
        amountPaise: 500000,
        accountLast4: '1111',
        upiRef: '123456789012',
        instrument: 'imps',
      }),
    ]
    const decision = decideSmsCapture(
      {
        id: 'credit-1',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS Ref 123456789012.',
      },
      accounts,
      open,
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'row-1',
      book: {
        kind: 'transfer',
        accountId: 'hdfc-1',
        counterpartyAccountId: 'icici-1',
        upiRef: '123456789012',
      },
    })
  })

  it('keeps a second transfer when the amount and endings match but there is no reference', () => {
    const decision = decideSmsCapture(
      {
        id: 'debit-later',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS.',
      },
      accounts,
      [
        row({
          id: 'credit-first',
          kind: 'transfer',
          direction: 'debit',
          amountPaise: 500000,
          accountLast4: '1111',
          counterpartyLast4: '2222',
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'insert',
      originRef: 'debit-later',
      book: { kind: 'transfer', amountPaise: 500000 },
    })
  })

  it('pairs the later text using the transfer’s original debit alert', () => {
    const decision = decideSmsCapture(
      {
        id: 'credit-2',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.',
      },
      accounts,
      [
        row({
          id: 'row-transfer',
          receivedAt: 1_800_000_000_000,
          messages: [
            {
              id: 'debit-leg',
              sender: 'VM-HDFCBK-S',
              body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS.',
              receivedAt: 1_800_000_000_000,
              source: 'live',
            },
          ],
          kind: 'transfer',
          direction: 'debit',
          amountPaise: 500000,
          accountLast4: '1111',
          counterpartyLast4: '2222',
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'row-transfer',
      book: { kind: 'transfer' },
    })
  })

  it('does not attach a same-reference text that contradicts the transfer', () => {
    const saved = [
      row({
        id: 'row-transfer',
        kind: 'transfer',
        direction: 'debit',
        amountPaise: 50000,
        accountLast4: '1111',
        counterpartyLast4: '2222',
        upiRef: '210987654321',
      }),
    ]
    const differentAmount = decideSmsCapture(
      {
        id: 'fee',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Rs.499.00 debited from A/c XX1111. UPI Ref 210987654321.',
      },
      accounts,
      saved,
    )
    const differentAccount = decideSmsCapture(
      {
        id: 'other-account',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX9999. UPI Ref 210987654321.',
      },
      accounts,
      saved,
    )
    expect(differentAmount).toEqual({ type: 'skip' })
    expect(differentAccount).toEqual({ type: 'skip' })
  })

  it('does not pair a Swiggy debit with a salary of the same amount', () => {
    const decision = decideSmsCapture(
      {
        id: 'salary',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.500.00 credited to A/c XX2222 by NEFT. Ref N186212345678.',
      },
      accounts,
      [
        row({
          id: 'swiggy',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 50000,
          accountLast4: '1111',
          upiRef: '111111111111',
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'insert',
      book: { kind: 'income', accountId: 'icici-1', amountPaise: 50000 },
    })
  })

  it('turns two texts that share a reference into one transfer', () => {
    const decision = decideSmsCapture(
      {
        id: 'credit-ref',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.500.00 credited to A/c XX2222. UPI Ref 210987654321.',
      },
      accounts,
      [
        row({
          id: 'debit-ref',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 50000,
          accountLast4: '1111',
          upiRef: '210987654321',
          instrument: 'upi',
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'debit-ref',
      book: {
        kind: 'transfer',
        direction: 'debit',
        accountId: 'hdfc-1',
        counterpartyAccountId: 'icici-1',
        accountLast4: '1111',
        counterpartyLast4: '2222',
        upiRef: '210987654321',
        merchant: null,
      },
    })
  })

  it('pairs a shared reference when two banks use the same last-4', () => {
    const sameSuffix = [
      { id: 'hdfc-1', last4: '1234', iconKey: 'hdfc' as const },
      { id: 'icici-1', last4: '1234', iconKey: 'icici' as const },
    ]
    const decision = decideSmsCapture(
      {
        id: 'credit-same-suffix',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.500.00 credited to A/c XX1234. UPI Ref 210987654321.',
      },
      sameSuffix,
      [
        row({
          id: 'debit-same-suffix',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 50000,
          accountLast4: '1234',
          institution: 'hdfc',
          upiRef: '210987654321',
          instrument: 'upi',
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'debit-same-suffix',
      book: {
        kind: 'transfer',
        accountId: 'hdfc-1',
        counterpartyAccountId: 'icici-1',
        accountLast4: '1234',
        counterpartyLast4: '1234',
        upiRef: '210987654321',
      },
    })
  })

  it('pairs a three-digit mask with the other bank account from the debit', () => {
    const decision = decideSmsCapture(
      {
        id: 'credit-short',
        receivedAt: 1_800_000_000_000,
        sender: 'JX-ICICIT-S',
        body: 'ICICI Bank Account XX222 is credited with Rs 95,000.00 on 02-Oct-26. IMPS Ref. no. 123456789012.',
      },
      [
        { id: 'hdfc-1', last4: '1111', iconKey: 'hdfc', type: 'bank' },
        { id: 'icici-1', last4: '2222', iconKey: 'icici', type: 'bank' },
      ],
      [
        row({
          id: 'hdfc-debit',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 9_500_000,
          accountLast4: '1111',
          institution: 'hdfc',
          counterpartyLast4: '2222',
          upiRef: '123456789012',
          instrument: 'imps',
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'hdfc-debit',
      book: {
        kind: 'transfer',
        accountId: 'hdfc-1',
        counterpartyAccountId: 'icici-1',
        accountLast4: '1111',
        counterpartyLast4: '2222',
      },
    })
  })

  it('skips a text that repeats a reference', () => {
    const decision = decideSmsCapture(
      {
        id: 'again',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from a/c XX1111 to swiggy@ybl. UPI Ref 210987654321.',
      },
      accounts,
      [row({ id: 'first', upiRef: '210987654321', amountPaise: 10000, accountLast4: '1111' })],
    )
    expect(decision).toEqual({ type: 'skip' })
  })

  it('does not merge a same reference when the amount differs', () => {
    const decision = decideSmsCapture(
      {
        id: 'credit-fee',
        receivedAt: 1_800_000_000_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.499.00 credited to A/c XX2222. UPI Ref 210987654321.',
      },
      accounts,
      [
        row({
          id: 'debit-fee',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 50000,
          accountLast4: '1111',
          upiRef: '210987654321',
        }),
      ],
    )
    expect(decision).toEqual({ type: 'skip' })
  })

  it('voids the booked row when a reversal quotes its reference', () => {
    const decision = decideSmsCapture(
      {
        id: 'rev',
        receivedAt: 1_800_000_000_000,
        sender: 'VM-HDFCBK-S',
        body: 'Your UPI transaction of 50.00 has been reversed. UPI Ref 210987654321.',
      },
      accounts,
      [row({ id: 'spent', upiRef: '210987654321', amountPaise: 5000 })],
    )
    expect(decision).toEqual({ type: 'void', ids: ['spent'] })
    expect(
      decideSmsCapture(
        {
          id: 'rev-miss',
          receivedAt: 1_800_000_000_000,
          sender: 'VM-HDFCBK-S',
          body: 'Your UPI transaction of 50.00 has been reversed. UPI Ref 999999999999.',
        },
        accounts,
        [row({ id: 'spent', upiRef: '210987654321' })],
      ),
    ).toEqual({ type: 'skip' })
  })

  const at = 1_800_000_000_000
  const canaraPaid = `Rs.250.00 paid thru A/C XX4321 on 3-2-26 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank`
  const canaraPlain = `An amount of INR 250.00 has been DEBITED to your account XXXX4321 on 03/02/2026. Total Avail.bal INR 12,345.67. - Canara Bank`

  it('attaches a plain credit to the referenced credit', () => {
    const decision = decideSmsCapture(
      {
        id: 'plain-cr',
        receivedAt: at + 60_000,
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 250.00 has been CREDITED to your account XXXXX54321 on 03/02/2026. Total Avail.bal INR 12,345.67. - Canara Bank',
      },
      [],
      [
        row({
          id: 'ref-cr',
          kind: 'income',
          direction: 'credit',
          amountPaise: 25_000,
          accountLast4: '4321',
          institution: 'canara',
          upiRef: '612345678903',
          instrument: 'upi',
          receivedAt: at,
          messages: [
            {
              id: 'ref-msg',
              sender: 'VM-CANBNK-S',
              body: 'Your a/c no. XX4321 has been credited with Rs.250.00 on 3/2/26 9:15 PM from a/c no. XX8765 (UPI Ref no 612345678903)-Canara Bank',
              receivedAt: at,
              source: 'live',
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'attach',
      id: 'ref-cr',
      balanceAfterPaise: 1_234_567,
    })
  })

  it('does not merge a plain alert on a different rail', () => {
    const decision = decideSmsCapture(
      {
        id: 'plain-imps',
        receivedAt: at + 60_000,
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 250.00 has been DEBITED to your account XXXXX54321 on 03/02/2026 by IMPS. Total Avail.bal INR 100.00. - Canara Bank',
      },
      [],
      [
        row({
          id: 'upi-pay',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          institution: 'canara',
          upiRef: '612345678901',
          instrument: 'upi',
          receivedAt: at,
          messages: [
            {
              id: 'paid',
              sender: 'VM-CANBNK-S',
              receivedAt: at,
              source: 'live',
              body: canaraPaid,
            },
          ],
        }),
      ],
    )
    expect(decision.type).toBe('insert')
  })

  it('does not fold another payee or a transfer row into a duplicate alert', () => {
    const transfer = row({
      id: 'xfer',
      kind: 'transfer',
      direction: 'debit',
      amountPaise: 25_000,
      accountLast4: '4321',
      counterpartyLast4: '2222',
      institution: 'canara',
      upiRef: '612345678901',
      instrument: 'upi',
      receivedAt: at,
      messages: [
        {
          id: 'paid',
          sender: 'VM-CANBNK-S',
          receivedAt: at,
          source: 'live',
          body: canaraPaid,
        },
      ],
    })
    expect(
      decideSmsCapture(
        {
          id: 'other-payee',
          receivedAt: at + 30_000,
          sender: 'VM-CANBNK-S',
          body: 'Rs.250.00 paid thru A/C XX4321 on 3-2-26 to OTHER SHOP, UPI Ref 612345678999. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
        },
        [],
        [transfer],
      ).type,
    ).toBe('insert')
    expect(
      decideSmsCapture(
        {
          id: 'shop',
          receivedAt: at + 30_000,
          sender: 'VM-CANBNK-S',
          body: 'Rs.250.00 debited from A/c XX4321 at SHOP.',
        },
        [],
        [transfer],
      ).type,
    ).toBe('insert')
  })

  it('does not replace a user-edited row that names another account', () => {
    const decision = decideSmsCapture(
      {
        id: 'paid',
        receivedAt: at + 60_000,
        sender: 'VM-CANBNK-S',
        body: canaraPaid,
      },
      [],
      [
        row({
          id: 'edited',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          counterpartyLast4: '9999',
          institution: 'canara',
          instrument: 'other',
          receivedAt: at,
        }),
      ],
    )
    expect(decision.type).toBe('insert')
  })

  it('keeps the fuller account tail when a referenced alert replaces the plain one', () => {
    const decision = decideSmsCapture(
      {
        id: 'short-mask',
        receivedAt: at + 60_000,
        sender: 'VM-CANBNK-S',
        body: 'Rs.250.00 paid thru A/C XX321 on 3-2-26 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
      },
      [],
      [
        row({
          id: 'plain',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          institution: 'canara',
          instrument: 'other',
          receivedAt: at,
          messages: [
            {
              id: 'debited',
              sender: 'VM-CANBNK-S',
              receivedAt: at,
              source: 'live',
              body: canaraPlain,
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'plain',
      promote: true,
      book: { accountLast4: '4321', upiRef: '612345678901', merchant: 'RAMESH KUMAR' },
    })
  })

  it('does not copy a credit-leg balance onto a transfer', () => {
    const decision = decideSmsCapture(
      {
        id: 'plain-credit',
        receivedAt: at + 60_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.5,000.00 credited to A/c XX2222. Avl Bal Rs.20,000.00.',
      },
      accounts,
      [
        row({
          id: 'xfer',
          kind: 'transfer',
          direction: 'debit',
          amountPaise: 500_000,
          accountLast4: '1111',
          counterpartyLast4: '2222',
          institution: 'hdfc',
          upiRef: '123456789012',
          instrument: 'imps',
          receivedAt: at,
          messages: [
            {
              id: 'debit-leg',
              sender: 'VM-HDFCBK-S',
              receivedAt: at,
              source: 'live',
              body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS Ref 123456789012.',
            },
            {
              id: 'credit-leg',
              sender: 'JD-ICICIB-T',
              receivedAt: at,
              source: 'live',
              body: 'Rs.5,000.00 credited to A/c XX2222. IMPS Ref 123456789012.',
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({ type: 'attach', id: 'xfer', balanceAfterPaise: null })
  })

  it('keeps a source-account balance when a plain debit joins a transfer', () => {
    const decision = decideSmsCapture(
      {
        id: 'plain-debit',
        receivedAt: at + 60_000,
        sender: 'VM-CANBNK-S',
        body: canaraPlain,
      },
      [],
      [
        row({
          id: 'xfer',
          kind: 'transfer',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          counterpartyLast4: '2222',
          institution: 'canara',
          upiRef: '612345678901',
          instrument: 'upi',
          receivedAt: at,
          messages: [
            {
              id: 'paid',
              sender: 'VM-CANBNK-S',
              receivedAt: at,
              source: 'live',
              body: canaraPaid,
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({ type: 'attach', id: 'xfer', balanceAfterPaise: 1_234_567 })
  })

  it('pairs a plain-and-referenced debit with the later credit leg', () => {
    const decision = decideSmsCapture(
      {
        id: 'credit-leg',
        receivedAt: at + 90_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.250.00 credited to A/c XX2222 from A/c XX4321. UPI Ref 612345678901.',
      },
      [
        { id: 'canara', last4: '4321', iconKey: 'canara', type: 'bank' },
        { id: 'icici', last4: '2222', iconKey: 'icici', type: 'bank' },
      ],
      [
        row({
          id: 'spend',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          institution: 'canara',
          upiRef: '612345678901',
          instrument: 'upi',
          receivedAt: at,
          messages: [
            {
              id: 'plain',
              sender: 'VM-CANBNK-S',
              receivedAt: at,
              source: 'live',
              body: canaraPlain,
            },
            {
              id: 'paid',
              sender: 'VM-CANBNK-S',
              receivedAt: at + 30_000,
              source: 'live',
              body: canaraPaid,
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'spend',
      book: { kind: 'transfer', accountLast4: '4321', counterpartyLast4: '2222' },
    })
  })

  for (const paidFirst of [true, false]) {
    it(`combines both debit alerts before pairing the credit leg (${paidFirst ? 'paid' : 'plain'} first)`, () => {
      const plain = {
        id: 'plain',
        sender: 'VM-CANBNK-S',
        receivedAt: paidFirst ? at + 30_000 : at,
        source: 'live' as const,
        body: canaraPlain,
      }
      const paid = {
        id: 'paid',
        sender: 'VM-CANBNK-S',
        receivedAt: paidFirst ? at : at + 30_000,
        source: 'live' as const,
        body: canaraPaid,
      }
      const decision = decideSmsCapture(
        {
          id: 'credit-leg',
          receivedAt: at + 90_000,
          sender: 'JD-ICICIB-T',
          // No reference: the debit legs must supply it.
          body: 'Rs.250.00 credited to A/c XX2222 from A/c XX4321.',
        },
        [
          { id: 'canara', last4: '4321', iconKey: 'canara', type: 'bank' },
          { id: 'icici', last4: '2222', iconKey: 'icici', type: 'bank' },
        ],
        [
          row({
            id: 'spend',
            kind: 'spend',
            direction: 'debit',
            amountPaise: 25_000,
            accountLast4: '4321',
            institution: 'canara',
            upiRef: '612345678901',
            instrument: 'upi',
            receivedAt: at,
            messages: paidFirst ? [paid, plain] : [plain, paid],
          }),
        ],
      )
      expect(decision).toMatchObject({
        type: 'replace',
        id: 'spend',
        book: {
          kind: 'transfer',
          accountLast4: '4321',
          counterpartyLast4: '2222',
          instrument: 'upi',
          upiRef: '612345678901',
          balanceAfterPaise: 1_234_567,
        },
      })
    })
  }

  it('does not carry a credit balance onto a transfer when a referenced credit replaces a plain one', () => {
    const decision = decideSmsCapture(
      {
        id: 'ref-credit',
        receivedAt: at + 60_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.250.00 credited to A/c XX2222 from A/c XX4321. UPI Ref 612345678901.',
      },
      [
        { id: 'canara', last4: '4321', iconKey: 'canara', type: 'bank' },
        { id: 'icici', last4: '2222', iconKey: 'icici', type: 'bank' },
      ],
      [
        row({
          id: 'income',
          kind: 'income',
          direction: 'credit',
          amountPaise: 25_000,
          accountLast4: '2222',
          institution: 'icici',
          receivedAt: at,
          messages: [
            {
              id: 'plain-credit',
              sender: 'JD-ICICIB-T',
              receivedAt: at,
              source: 'live',
              body: 'Rs.250.00 credited to A/c XX2222. Avl Bal Rs.20,000.00.',
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'income',
      promote: true,
      book: { kind: 'transfer', balanceAfterPaise: null },
    })
  })
  it('does not promote a reference another open row already holds', () => {
    // The referenced credit leg arrived first and holds the UPI reference. Writing
    // it onto the plain debit row would break the unique upi_ref index.
    const decision = decideSmsCapture(
      {
        id: 'ref-debit',
        receivedAt: at + 90_000,
        sender: 'VM-CANBNK-S',
        body: 'Rs.250.00 paid thru A/C XX4321 on 3-2-26 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
      },
      [],
      [
        row({
          id: 'ref-credit',
          kind: 'income',
          direction: 'credit',
          amountPaise: 25_000,
          accountLast4: '2222',
          institution: 'icici',
          upiRef: '612345678901',
          instrument: 'upi',
          receivedAt: at,
          messages: [
            {
              id: 'credit-msg',
              sender: 'JD-ICICIB-T',
              receivedAt: at,
              source: 'live',
              body: 'Rs.250.00 credited to A/c XX2222. UPI Ref 612345678901.',
            },
          ],
        }),
        row({
          id: 'plain',
          kind: 'spend',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          institution: 'canara',
          instrument: 'other',
          receivedAt: at + 60_000,
          messages: [
            {
              id: 'debited',
              sender: 'VM-CANBNK-S',
              receivedAt: at + 60_000,
              source: 'live',
              body: canaraPlain,
            },
          ],
        }),
      ],
    )
    expect(decision).not.toMatchObject({ type: 'replace', id: 'plain' })
  })

  it('promotes onto a plain row the user turned into a transfer', () => {
    const decision = decideSmsCapture(
      {
        id: 'ref-debit',
        receivedAt: at + 60_000,
        sender: 'VM-CANBNK-S',
        body: 'Rs.250.00 paid thru A/C XX4321 on 3-2-26 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
      },
      [],
      [
        row({
          id: 'plain',
          kind: 'transfer',
          direction: 'debit',
          amountPaise: 25_000,
          accountLast4: '4321',
          institution: 'canara',
          instrument: 'other',
          receivedAt: at,
          messages: [
            {
              id: 'debited',
              sender: 'VM-CANBNK-S',
              receivedAt: at,
              source: 'live',
              body: canaraPlain,
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({ type: 'replace', id: 'plain', promote: true })
  })

  it('keeps the plain credit account on the destination side of a promoted transfer', () => {
    const decision = decideSmsCapture(
      {
        id: 'ref-credit',
        receivedAt: at + 60_000,
        sender: 'JD-ICICIB-T',
        body: 'Rs.250.00 credited to A/c XX2222 from own account. UPI Ref 612345678901.',
      },
      [{ id: 'icici', last4: '2222', iconKey: 'icici', type: 'bank' }],
      [
        row({
          id: 'income',
          kind: 'income',
          direction: 'credit',
          amountPaise: 25_000,
          accountLast4: '2222',
          institution: 'icici',
          receivedAt: at,
          messages: [
            {
              id: 'plain-credit',
              sender: 'JD-ICICIB-T',
              receivedAt: at,
              source: 'live',
              body: 'Rs.250.00 credited to A/c XX2222. Avl Bal Rs.20,000.00.',
            },
          ],
        }),
      ],
    )
    expect(decision).toMatchObject({
      type: 'replace',
      id: 'income',
      promote: true,
      book: { kind: 'transfer', accountLast4: null, counterpartyLast4: '2222' },
    })
  })
})
