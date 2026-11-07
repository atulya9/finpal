import { describe, expect, it } from 'vitest'
import { parseSms } from './parseSms'
import { draftSms } from './draft'
import { classifySender } from './sender'

describe('customer-relative SMS extraction', () => {
  it('keeps ordinary salary credits as income', () => {
    const parsed = parseSms({
      sender: 'VM-SBIPSG-S',
      body: 'INR 75,000.00 credited to your A/c No XX1111 through NEFT by ACME SALARY. UTR N123456789012345.',
    })
    expect(parsed).toMatchObject({ outcome: 'movement', direction: 'credit', selfTransfer: false })
    expect(draftSms(parsed)).toMatchObject({ kind: 'income', amountPaise: 7500000 })
  })

  it('keeps salary paid into the account as income and a payee receipt as a spend', () => {
    const salary = parseSms({
      sender: 'VM-HDFCBK-S',
      body: 'Rs.50,000.00 paid into your A/c XX1234 on 01-02-26 by NEFT as salary.',
    })
    expect(salary).toMatchObject({ outcome: 'movement', direction: 'credit' })
    expect(draftSms(salary)).toMatchObject({ kind: 'income', amountPaise: 5_000_000 })

    const paidOut = parseSms({
      sender: 'VM-HDFCBK-S',
      body: 'SAMPLE MART has received Rs 250.00 from your A/c XX1111 on 01-02-26.',
    })
    expect(paidOut).toMatchObject({ outcome: 'movement', direction: 'debit' })
    expect(draftSms(paidOut)).toMatchObject({ kind: 'spend', amountPaise: 25000 })
  })

  it.each([
    [
      'VM-AXISBK-S',
      'Payment of INR 5000.00 has been received towards your Axis Bank Credit Card XX1111.',
    ],
    [
      'VM-ICICIT-S',
      'Payment of Rs 5,000.00 has been received on your ICICI Bank Credit Card XX1111 through Bharat Bill Payment System.',
    ],
    [
      'VM-SBICRD-S',
      'We have received payment of Rs.5,000.00 via BBPS & the same has been credited to your SBI Credit Card XX1111.',
    ],
    [
      'VM-HSBCIM-S',
      'Dear Customer, we have received a payment of INR 5000 for credit card ending 1111.',
    ],
  ])('treats %s card repayments as transfers to a card', (sender, body) => {
    const parsed = parseSms({ sender, body })
    expect(parsed).toMatchObject({
      outcome: 'movement',
      direction: 'credit',
      eventType: 'repayment',
      creditCard: true,
    })
    expect(draftSms(parsed)).toMatchObject({
      kind: 'transfer',
      accountLast4: null,
      counterpartyLast4: '1111',
      counterpartyIsCard: true,
    })
  })

  it('does not claim an external NEFT beneficiary belongs to the sending bank', () => {
    expect(
      parseSms({
        sender: 'VM-HSBCIN-S',
        body: 'Your NEFT transaction with reference number HSBCN00000012345 for INR 150,000.00 has been credited to the HDFC A/c XX2222 of ACME on 01-01-2026.',
      }),
    ).toMatchObject({
      outcome: 'review',
      direction: 'debit',
      accountLast4: null,
      counterpartyLast4: '2222',
    })
  })

  it('distinguishes the bare credited mask from Sender A/c', () => {
    expect(
      parseSms({
        sender: 'VA-CANBNK-S',
        body: 'An amount of INR 1,000.00 has been credited to XXXX5566 towards RTGS by Sender ACME, IFSC UTIB0000004, Sender A/c XXXX7788, AXIS BANK, UTR UTIBR00000000000012345. Total Avail. Bal INR 2000.00.',
      }),
    ).toMatchObject({
      outcome: 'movement',
      accountLast4: '5566',
      counterpartyLast4: '7788',
      upiRef: 'UTIBR00000000000012345',
    })
  })

  it('retains only the visible tail of a hyphenated mask', () => {
    expect(
      parseSms({
        sender: 'VM-HSBCIN-S',
        body: 'INR 500.00 is credited to your A/c 123-456***-001 as NEFT from CHAS A/c ***4455 of ACME.',
      }),
    ).toMatchObject({
      outcome: 'movement',
      accountLast4: '001',
      counterpartyLast4: '4455',
      selfTransfer: false,
    })
  })

  it.each([
    [
      'VM-HDFCBK-S',
      'Spent Rs.2,500.00 From HDFC Bank Card 1234 At Amazon. Avl bal INR 8,500.00',
      'debit',
      250000,
    ],
    [
      'VM-HDFCBK-S',
      'Rs.15,000.00 deposited to a/c **1234. Info: SALARY-ACME Corp. Avl Bal Rs.25,000.00',
      'credit',
      1500000,
    ],
    ['VM-BOBSMS-S', 'Rs.300.00 Dr. from A/c XX1234. Avl Bal Rs.4,700.00', 'debit', 30000],
    [
      'VM-ONECRD-S',
      "You've spent Rs. 500.00 at HPCL on card ending 1234. Avl limit Rs.49,500.00",
      'debit',
      50000,
    ],
    [
      'VM-HSBCIN-S',
      'Thank you for using HSBC Debit Card XXXXX12xx for INR 500.00 at CAFE.',
      'debit',
      50000,
    ],
    [
      'VM-PNBBNK-S',
      'Your a/c no XX345 is debited for Rs 7500. Avl Bal Rs 42,500.00 -PNB',
      'debit',
      750000,
    ],
    [
      'VM-HDFCBK-S',
      'Payment Successful! Rs. 10000 from A/c **********1111 to CBDTTAX via HDFC Bank NetBanking.',
      'debit',
      1000000,
    ],
  ])('reads a completed %s movement', (sender, body, direction, amountPaise) => {
    expect(parseSms({ sender, body })).toMatchObject({
      outcome: 'movement',
      direction,
      amountPaise,
    })
  })

  it('reads Kotak AC masks and RRN references', () => {
    expect(
      parseSms({
        sender: 'VM-KOTAKB-S',
        body: 'Sent Rs.800.00 from Kotak Bank AC XX1234 to merchant@upi. RRN 987654321098.',
      }),
    ).toMatchObject({ outcome: 'movement', accountLast4: '1234', upiRef: '987654321098' })
  })
})

describe('event lifecycle and admission', () => {
  it('keeps a completed debit when a later clause promises cashback', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE. Cashback will be credited in 5 days.',
      }),
    ).toMatchObject({ outcome: 'movement', direction: 'debit', amountPaise: 50000 })
  })
  it.each([
    'Refund of Rs.500.00 will be credited to A/c XX1111 in 5 working days.',
    'Your UPI transaction of Rs.500.00 will be reversed to A/c XX1111. Ref 123456789012.',
  ])('keeps future returns out of the ledger', (body) => {
    expect(parseSms({ sender: 'VM-HDFCBK-S', body })).toMatchObject({
      outcome: 'ignore',
      reason: 'upcoming',
    })
  })
  it('reads a completed refund for a failed transaction', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 has been refunded to A/c XX1111 for a failed transaction at AMAZON.',
      }),
    ).toMatchObject({
      outcome: 'movement',
      direction: 'credit',
      eventType: 'refund',
      amountPaise: 50000,
    })
  })
  it('reads a completed FD maturity credit', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your A/c XX1111 has been credited with INR 50,000.00 towards maturity of Fixed Deposit. Avl Bal INR 60,000.00.',
      }),
    ).toMatchObject({ outcome: 'movement', direction: 'credit', amountPaise: 5000000 })
  })
  it('keeps an unknown movement for review even when it includes a balance', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Transaction INR 500.00 on A/c XX1111. Avl Bal INR 60,000.00.',
      }),
    ).toMatchObject({ outcome: 'review', amountPaise: 50000 })
  })
  it.each([
    'VM-HDFCGI-S',
    'VM-SBIGEN-S',
    'VM-ICICIL-S',
    'VM-AXISMF-S',
    'VM-HDFCMF-S',
    'VM-PAYZAP-S',
  ])('does not grant bank authority to %s', (sender) => {
    expect(classifySender(sender).trust).toBe('commercial')
    expect(parseSms({ sender, body: 'Rs.500.00 credited to your A/c XX1111.' })).toMatchObject({
      outcome: 'ignore',
      reason: 'commercial_sender',
    })
  })
  it('never stores the newly supported OTP wording as a review', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Use 123456 as OTP to pay Rs.500.00 on Card XX1111.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'otp' })
  })
})
