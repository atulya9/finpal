import { describe, expect, it } from 'vitest'
import { enrichSms } from './enrich'
import { parseSms, rupeeTextToPaise, type SmsParse } from './parseSms'

function movement(parsed: SmsParse) {
  expect(parsed.outcome).toBe('movement')
  if (parsed.outcome !== 'movement') throw new Error('expected a movement')
  return parsed
}

describe('rupeeTextToPaise', () => {
  it('turns 420.50 into 42050 paise', () => {
    expect(rupeeTextToPaise('420.50')).toBe(42050)
    expect(rupeeTextToPaise('1,50,000')).toBe(15_000_000)
    expect(rupeeTextToPaise('35.0')).toBe(3500)
  })
})

describe('parseSms', () => {
  it('books a card spend and leaves the balance alone', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.512.40 spent on HDFC Bank Card x4321 at CLOUDSOFT on 2026-07-01. Avl Bal Rs.12,400.00',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(51240)
    expect(parsed.merchant).toBe('CLOUDSOFT')
    expect(parsed.accountLast4).toBe('4321')
    expect(parsed.instrument).toBe('card')
    expect(parsed.institution).toBe('hdfc')
    expect(parsed.balanceAfterPaise).toBe(1_240_000)
  })

  it('books the SBI amount that has no currency token, not the balance', () => {
    const parsed = movement(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'A/C X1234 debited by 35.0 on 02-10-26. Avl Bal Rs 800.50',
      }),
    )
    expect(parsed.amountPaise).toBe(3500)
    expect(parsed.balanceAfterPaise).toBe(80050)
    expect(parsed.accountLast4).toBe('1234')
    expect(parsed.institution).toBe('sbi')
  })

  it('books 420.50 as 42050 paise', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.420.50 debited from A/c XX1111 at CAFE.',
      }),
    )
    expect(parsed.amountPaise).toBe(42050)
    expect(parsed.merchant).toBe('CAFE')
    expect(parsed.accountLast4).toBe('1111')
  })

  it('reads an ICICI card swipe and the limit left, not the total limit', () => {
    const parsed = movement(
      parseSms({
        sender: 'JD-ICICIB-T',
        body: 'Your card XX7788 has been used for a transaction of INR 400.00 at BIGBAZAAR. Avl Credit Limit INR 60,000.00. Total Credit Limit INR 70,000.00',
      }),
    )
    expect(parsed.amountPaise).toBe(40000)
    expect(parsed.merchant).toBe('BIGBAZAAR')
    expect(parsed.accountLast4).toBe('7788')
    expect(parsed.instrument).toBe('card')
    expect(parsed.balanceAfterPaise).toBe(6_000_000)
  })

  it('reads an Axis verb-first card alert', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'Spent Card no. XX4567 INR 449.00 at SWIGGY on 02-10-26',
      }),
    )
    expect(parsed.amountPaise).toBe(44900)
    expect(parsed.merchant).toBe('SWIGGY')
    expect(parsed.accountLast4).toBe('4567')
    expect(parsed.instrument).toBe('card')
  })

  it('books an Axis spend when Spent comes before the amount', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'Spent INR 1,234.50 on Axis Bank Card no. XX4567 at SWIGGY on 02-10-26. Avl limit INR 50,000.00',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(123450)
    expect(parsed.merchant).toBe('SWIGGY')
    expect(parsed.accountLast4).toBe('4567')
    expect(parsed.instrument).toBe('card')
    expect(parsed.institution).toBe('axis')
    expect(parsed.balanceAfterPaise).toBe(5_000_000)
  })

  it('books an SBI credit of Rs and ignores the available balance', () => {
    const parsed = movement(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'Your A/c XX1234 has credit of Rs 2,500.00 on 02-10-26. Avl Bal Rs 8,000.50',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(250000)
    expect(parsed.accountLast4).toBe('1234')
    expect(parsed.balanceAfterPaise).toBe(800050)
    expect(parsed.institution).toBe('sbi')
  })

  it('books an SBI credit that puts a reference before of Rs', () => {
    const parsed = movement(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'Your A/c XX1234 has credit by 123456789012 of Rs 750.00 on 02-10-26. Avl Bal Rs 900.00',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(75000)
    expect(parsed.accountLast4).toBe('1234')
    expect(parsed.upiRef).toBeNull()
  })

  it('does not book a credit limit as income', () => {
    expect(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'Your A/c XX1234 has credit limit of Rs 50,000. Avl limit Rs 40,000.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
  })

  it('reads an HDFC IMPS sent from one account to another', () => {
    const parsed = movement(
      parseSms({
        sender: 'AX-HDFCBK-S',
        body: 'IMPS INR 95,000.00 sent from HDFC Bank A/c XX1111 on 02-10-26 to A/c XX2222. Ref-123456789012.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(9_500_000)
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.counterpartyLast4).toBe('2222')
    expect(parsed.upiRef).toBe('123456789012')
    expect(parsed.instrument).toBe('imps')
  })

  it('reads a three-digit masked account', () => {
    const parsed = movement(
      parseSms({
        sender: 'JX-ICICIT-S',
        body: 'ICICI Bank Account XX222 is credited with Rs 95,000.00 on 02-Oct-26. IMPS Ref. no. 123456789012.',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.accountLast4).toBe('222')
    expect(parsed.upiRef).toBe('123456789012')
  })

  it('does not book a monthly spend summary', () => {
    expect(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'You spent INR 5,000 this month on your card XX4567.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'You spent INR 5,000.00 on your card XX4567 last month. Avl limit INR 50,000.00.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
  })

  it('does not book a UPI Lite daily summary', () => {
    expect(
      parseSms({
        sender: 'JX-ICICIT-S',
        body: 'You have carried out 4 transactions worth Rs 243 using your UPI Lite Wallet/s on 28-SEP-26-ICICI Bank.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'AD-ICICIT-S',
        body: 'UPI LITE is enabled for Savings Account XX1111 with a successful top-up of Rs 5000.00 on 02-10-26. Your ref no. is 123456789012-ICICI Bank.',
      }).outcome,
    ).toBe('review')
  })

  it('keeps a debit card on the bank account and a limit alert on a credit card', () => {
    const debitCard = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 250.00 spent on Debit Card XX1111 at CAFE on 02-10-26. Avl bal INR 1,000.00',
      }),
    )
    expect(debitCard.instrument).toBe('card')
    expect(debitCard.creditCard).toBe(false)
    expect(debitCard.amountPaise).toBe(25000)

    const creditCard = movement(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'Spent INR 1,234.50 on Axis Bank Card no. XX4567 at SWIGGY on 02-10-26. Avl limit INR 50,000.00',
      }),
    )
    expect(creditCard.creditCard).toBe(true)
    expect(creditCard.amountPaise).toBe(123450)
  })

  it('keeps a UPI reference and the merchant from an Info line', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from a/c XX1111 and credited to swiggy@ybl. UPI Ref 210987654321.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(10000)
    expect(parsed.merchant).toBe('swiggy@ybl')
    expect(parsed.upiRef).toBe('210987654321')
    expect(parsed.instrument).toBe('upi')
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.counterpartyLast4).toBeNull()
  })

  it('keeps a legal name and a full VPA for later rules', () => {
    const legal = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at Innovative Retail Pvt. Ltd. on 02-10-26.',
      }),
    )
    expect(legal.merchant).toBe('Innovative Retail Pvt. Ltd.')
    expect(legal.accountLast4).toBe('1111')

    const vpa = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from A/c XX1111 to swiggy@ybl. UPI Ref 210987654321.',
      }),
    )
    expect(vpa.merchant).toBe('swiggy@ybl')

    const dotted = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from A/c XX1111 to pay.swiggy@ok.hdfcbank. UPI Ref 210987654321.',
      }),
    )
    expect(dotted.merchant).toBe('pay.swiggy@ok.hdfcbank')
  })

  it('keeps the payee when a bank contact email is also in the text', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at Innovative Retail Pvt. Ltd. Queries: alerts@hdfcbank.com',
      }),
    )
    expect(parsed.merchant).toBe('Innovative Retail Pvt. Ltd.')
    expect(parsed.merchant?.includes('@')).toBe(false)
    expect(
      enrichSms(
        {
          family: 'HDFC',
          header: 'HDFCBK',
          body: '',
          merchant: parsed.merchant,
          accountLast4: '1111',
          direction: 'debit',
          instrument: 'upi',
          amountPaise: 50000,
        },
        [],
      ).displayMerchant,
    ).toBe('BigBasket')

    const cafe = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.80.00 debited from A/c XX1111 at CAFE. Write to customercare@sbi.co.in.',
      }),
    )
    expect(cafe.merchant).toBe('CAFE')

    const mailbox = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from A/c XX1111 to support@hdfcbank.com.',
      }),
    )
    expect(mailbox.merchant).toBeNull()
  })

  it('keeps the debited account when it is named before the verb', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your A/c XX1111 is debited by Rs.500.00 and credited to A/c XX2222.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(50000)
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.counterpartyLast4).toBe('2222')
  })

  it('pulls the merchant out of a packed UPI info field', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.449.00 debited from A/c XX1111. Info: UPI/P2M/123456789012/SWIGGY. Avl Bal Rs.9000.00',
      }),
    )
    expect(parsed.merchant).toBe('SWIGGY')
    expect(parsed.upiRef).toBe('123456789012')
    expect(parsed.amountPaise).toBe(44900)
    expect(parsed.balanceAfterPaise).toBe(900000)
  })

  it('books a completed standing instruction', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.649.00 debited from A/c XX1111 towards NETFLIX standing instruction. Avl Bal Rs 1000.',
      }),
    )
    expect(parsed.amountPaise).toBe(64900)
    expect(parsed.merchant).toBe('NETFLIX')
  })

  it('books a salary credit as incoming money', () => {
    const parsed = movement(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'Rs.2,00,000.00 credited to A/c XX5678 on 01-10-26 by NEFT. Ref N186212345678.',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(20_000_000)
    expect(parsed.accountLast4).toBe('5678')
    expect(parsed.instrument).toBe('neft')
    expect(parsed.upiRef).toBe('N186212345678')
    expect(parsed.merchant).toBeNull()
  })

  it('reads the payer after from on a credit', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 credited to A/c XX1111 from self funding. UPI Ref 123456789012.',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(50000)
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.merchant).toBe('self funding')
  })

  it('names both accounts on a self transfer', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222 on 01-10-26. IMPS Ref 123456789012.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(500000)
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.counterpartyLast4).toBe('2222')
    expect(parsed.instrument).toBe('imps')
    expect(parsed.upiRef).toBe('123456789012')
  })

  it('reads the credit leg of a transfer with the source as the other account', () => {
    const parsed = movement(
      parseSms({
        sender: 'JD-ICICIB-T',
        body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.accountLast4).toBe('2222')
    expect(parsed.counterpartyLast4).toBe('1111')
  })

  it('marks an explicit own-account move and a card-bill payment', () => {
    const own = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.5,000.00 debited from A/c XX1111 to your own account.',
      }),
    )
    expect(own.selfTransfer).toBe(true)
    expect(own.accountLast4).toBe('1111')

    const bill = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.20,000.00 debited from A/c XX1111 towards credit card payment XX9999.',
      }),
    )
    expect(bill.cardPayment).toBe(true)
    expect(bill.accountLast4).toBe('1111')
    expect(bill.counterpartyLast4).toBe('9999')
    expect(bill.instrument).not.toBe('card')
  })

  it('drops an OTP even when the sender is the bank and the amount is real', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: '654321 is your OTP for txn of Rs 500 at SWIGGY. Do not share.',
      }),
    ).toEqual({ outcome: 'ignore', reason: 'otp' })
  })

  it('drops a pre-notice, a failed payment, a card statement, and a balance ping', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.649.00 will be debited from A/c XX1111 towards NETFLIX on 05-10-26.',
      }).outcome,
    ).toBe('ignore')
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.649.00 will be debited from A/c XX1111 towards NETFLIX on 05-10-26.',
      }),
    ).toMatchObject({ reason: 'upcoming' })

    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Txn of Rs.500 declined at SWIGGY.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'failed' })

    expect(
      parseSms({
        sender: 'JD-ICICIB-T',
        body: 'Total amount due on your card XX4321 is Rs.12,000. Min amt Rs.1,200.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'card_bill' })

    expect(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'Available balance is Rs.12,400.00',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
  })

  it('does not book a phone number or a wallet, even when the body is a real debit', () => {
    const body = 'Rs.500.00 debited from A/c XX1111 to swiggy@ybl. UPI Ref 123456789012.'
    expect(parseSms({ sender: '+919876543210', body })).toEqual({
      outcome: 'ignore',
      reason: 'untrusted_sender',
    })
    expect(parseSms({ sender: 'VM-PHONEPE-S', body })).toEqual({
      outcome: 'ignore',
      reason: 'commercial_sender',
    })
    expect(parseSms({ sender: 'VM-FEDEX-S', body })).toEqual({
      outcome: 'ignore',
      reason: 'commercial_sender',
    })
  })

  it('asks for review when the sender is missing or the amount is past the cap', () => {
    expect(
      parseSms({
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toMatchObject({
      outcome: 'review',
      institution: null,
      direction: 'debit',
      amountPaise: 50000,
      accountLast4: '1111',
      merchant: 'CAFE',
    })

    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.50,00,00,000.00 debited from A/c XX1111.',
      }),
    ).toMatchObject({
      outcome: 'review',
      institution: 'hdfc',
      direction: 'debit',
      amountPaise: null,
      accountLast4: '1111',
    })
  })

  it('books a debit that also mentions cashback', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE. You earned cashback of Rs.10.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(50000)
    expect(parsed.merchant).toBe('CAFE')
    expect(parsed.accountLast4).toBe('1111')
  })

  it('books a cashback credit and still drops a promo with no movement', () => {
    const credited = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.20.00 credited to A/c XX1111 as cashback.',
      }),
    )
    expect(credited.direction).toBe('credit')
    expect(credited.amountPaise).toBe(2000)

    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Congratulations! You have won cashback of Rs.50. Shop now.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
  })

  it('reads HDFC sent wording when words sit between the amount and sent', () => {
    const upi = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 500.00 successfully sent from A/c XX1111 to swiggy@ybl. UPI Ref 123456789012.',
      }),
    )
    expect(upi.direction).toBe('debit')
    expect(upi.amountPaise).toBe(50000)
    expect(upi.accountLast4).toBe('1111')
    expect(upi.merchant).toBe('swiggy@ybl')
    expect(upi.instrument).toBe('upi')
    expect(upi.upiRef).toBe('123456789012')

    const imps = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'IMPS INR 95,000.00 has been sent from HDFC Bank A/c XX1111 to A/c XX2222. Ref 123456789012.',
      }),
    )
    expect(imps.direction).toBe('debit')
    expect(imps.amountPaise).toBe(9_500_000)
    expect(imps.accountLast4).toBe('1111')
    expect(imps.counterpartyLast4).toBe('2222')
    expect(imps.instrument).toBe('imps')
    expect(imps.upiRef).toBe('123456789012')

    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 500.00 will be sent from A/c XX1111 to swiggy@ybl.',
      }),
    ).toMatchObject({ outcome: 'review' })
  })

  it('keeps an HDFC sent-from wording on HDFC and leaves it unbooked for another bank', () => {
    const hdfc = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 500.00 sent from A/c XX1111 to swiggy@ybl. UPI Ref 210987654321.',
      }),
    )
    expect(hdfc.direction).toBe('debit')
    expect(hdfc.amountPaise).toBe(50000)
    expect(hdfc.merchant).toBe('swiggy@ybl')
    expect(hdfc.instrument).toBe('upi')

    expect(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'INR 500.00 sent from A/c XX1111 to swiggy@ybl. UPI Ref 210987654321.',
      }),
    ).toMatchObject({ outcome: 'review', amountPaise: 50000, direction: null })
  })

  it('books an HDFC verb-first spend from shared grammar, not the Axis template', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Spent INR 100.00 at CAFE on card XX1111.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(10000)
    expect(parsed.merchant).toBe('CAFE')
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.templateId).toBeUndefined()
  })

  it('blocks a bank the user named and still refuses a wallet', () => {
    const body = 'Rs.500.00 debited from A/c XX1111 at CAFE.'
    expect(parseSms({ sender: 'VM-HDFCBK-S', body }, { blockedSenderPrefixes: ['HDFC'] })).toEqual({
      outcome: 'ignore',
      reason: 'user_sender',
    })
    expect(
      parseSms({ sender: 'AD-SBIINB-S', body }, { blockedSenderPrefixes: ['HDFC'] }).outcome,
    ).toBe('movement')
    expect(parseSms({ sender: 'VM-PHONEPE-S', body }, { blockedSenderPrefixes: [] })).toEqual({
      outcome: 'ignore',
      reason: 'commercial_sender',
    })
  })

  it('returns a reversal with its reference', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your UPI transaction of 50.00 has been reversed. UPI Ref 210987654321.',
      }),
    ).toEqual({
      outcome: 'reversal',
      amountPaise: 5000,
      instrument: 'upi',
      upiRef: '210987654321',
      accountLast4: null,
      institution: 'hdfc',
      balanceAfterPaise: null,
      creditCard: false,
      direction: null,
      merchant: null,
    })
  })

  it('reads a Union Bank amount written as Rs:colon', () => {
    const debit = movement(
      parseSms({
        sender: 'JM-UNIONB-T',
        body: 'Union Bank of India A/c XX1111 Debited Rs:15000.00 on 01-06-2026. Avl Bal Rs:20000.50.',
      }),
    )
    expect(debit.direction).toBe('debit')
    expect(debit.amountPaise).toBe(1_500_000)
    expect(debit.accountLast4).toBe('1111')
    expect(debit.balanceAfterPaise).toBe(2_000_050)

    const credit = movement(
      parseSms({
        sender: 'VM-UNIONB-S',
        body: 'Your SB A/c XX1111 credited for Rs:2500.00 on 01-06-2026 by IMPS. Avl Bal Rs:9000.00.',
      }),
    )
    expect(credit.direction).toBe('credit')
    expect(credit.amountPaise).toBe(250_000)
    expect(credit.accountLast4).toBe('1111')
  })

  it('books an HSBC card swipe that says used at for INR', () => {
    const parsed = movement(
      parseSms({
        sender: 'JM-HSBCIN-S',
        body: 'HSBC credit card XX1111 used at ZEPTO MARKETPLACE PRIVATE for INR 999.00 on 01/06/26. Avl limit INR 8000.00 Due INR 2000.00.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(99_900)
    expect(parsed.merchant).toBe('ZEPTO MARKETPLACE PRIVATE')
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.creditCard).toBe(true)
    expect(parsed.instrument).toBe('card')

    const packed = movement(
      parseSms({
        sender: 'JM-HSBCIN-S',
        body: 'HSBC creditcard XX2222 used at ZEPTO for INR 50.00 on 01/06/26. Limit Rs 8000 Due Rs 200.',
      }),
    )
    expect(packed.amountPaise).toBe(5000)
    expect(packed.merchant).toBe('ZEPTO')
    expect(packed.creditCard).toBe(true)
    expect(packed.accountLast4).toBe('2222')
  })

  it('books a Paytm Payments Bank send to a VPA', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-PAYTMB-S',
        body: 'Rs.129.00 sent to swiggy@ybl from PPBL a/c 91XX1111. UPI Ref:123456789012.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(12900)
    expect(parsed.merchant).toBe('swiggy@ybl')
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.instrument).toBe('upi')
    expect(parsed.upiRef).toBe('123456789012')
  })

  it('drops a secret OTP and still ignores a future deduction', () => {
    expect(
      parseSms({
        sender: 'JM-AXISBK-T',
        body: '123456 is secret OTP for txn of INR 500.00 on Axis Bank Card XX1111 at CAFE. OTP valid for 5 mins.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'otp' })

    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'E-mandate Rs.500.00 will be deducted on 02-10-26 for INDIAN CLEARING CORPORATION.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'upcoming' })
  })

  it('books an SBI debit-card alert that only says done at', () => {
    const parsed = movement(
      parseSms({
        sender: 'CP-ATMSBI-S',
        body: 'Dear Customer, transaction number 1234 for Rs.250.00 by SBI debit card XX1111 done at CAFE on 02-10-26 at 10:00:00. Your updated available balance is Rs.8000.00.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(25000)
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.merchant).toBe('CAFE')
    expect(parsed.creditCard).toBe(false)
    expect(parsed.balanceAfterPaise).toBe(800000)
  })

  it('books a completed deduction and an ATM withdrawal', () => {
    const deducted = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Payment alert: INR 500.00 deducted from HDFC Bank A/c no XX1111 towards UNION BANK OF INDIA.',
      }),
    )
    expect(deducted.direction).toBe('debit')
    expect(deducted.amountPaise).toBe(50000)
    expect(deducted.accountLast4).toBe('1111')

    const withdrawal = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'UPI ATM withdrawal Rs.2000.00 from HDFC Bank A/c XX1111 at HDFC ATM. UPI RRN 123456789012.',
      }),
    )
    expect(withdrawal.direction).toBe('debit')
    expect(withdrawal.amountPaise).toBe(200000)
    expect(withdrawal.accountLast4).toBe('1111')
    expect(withdrawal.instrument).toBe('upi')
  })

  it('does not take the HDFC fraud footer as the merchant', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'HDFC Bank:Rs. 12000.00 debited from a/c *5544 on\n01/10/26 to a/c **6677 (UPI Ref No. 678901234567). Not\nyou? Call on 18002586161 to report',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(1_200_000)
    expect(parsed.accountLast4).toBe('5544')
    expect(parsed.counterpartyLast4).toBe('6677')
    expect(parsed.merchant).toBeNull()
    expect(parsed.upiRef).toBe('678901234567')
  })

  it('reads the ICICI card shop after the store number', () => {
    const parsed = movement(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'INR 450.00 spent using ICICI Bank Card XX3456 on 01-Oct-26 on 4021 CITY MART . Avl Limit: INR 1,50,000.00. If not you, call 1800 2662/SMS BLOCK 3456 to 9215676766.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(45000)
    expect(parsed.accountLast4).toBe('3456')
    expect(parsed.merchant).toBe('CITY MART')
    expect(parsed.creditCard).toBe(true)
  })

  it('reads an ICICI account debit that only shows three digits', () => {
    const parsed = movement(
      parseSms({
        sender: 'AD-ICICIT-S',
        body: 'ICICI Bank Acct XX321 debited for Rs 1500.00 on 27-Sep-26; Sunrise Optics credited. UPI:345678901234. Call 18002662 for dispute. SMS BLOCK 321 to 9215676766.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(150000)
    expect(parsed.accountLast4).toBe('321')
    expect(parsed.merchant).toBe('Sunrise Optics')
    expect(parsed.upiRef).toBe('345678901234')
  })

  it('reads the ICICI payee between the date and credited', () => {
    const upi = movement(
      parseSms({
        sender: 'AD-ICICIT-S',
        body: 'ICICI Bank Acct XX1111 debited for Rs 500.00 on 12-Oct-25; SWIGGY INSTAMART credited. UPI:456789012345. Call 18002662 for dispute. SMS BLOCK 1111 to 9215676766.',
      }),
    )
    expect(upi.direction).toBe('debit')
    expect(upi.amountPaise).toBe(50000)
    expect(upi.accountLast4).toBe('1111')
    expect(upi.merchant).toBe('SWIGGY INSTAMART')
    expect(upi.upiRef).toBe('456789012345')

    const person = movement(
      parseSms({
        sender: 'AD-ICICIT-S',
        body: 'ICICI Bank Acct XX1111 debited for Rs 870.00 on 30-Oct-25; 9876543210 PAYEE credited. UPI:567890123456.',
      }),
    )
    expect(person.merchant).toBe('PAYEE')
    expect(person.amountPaise).toBe(87000)
  })

  it('reads the ICICI card payee after on date on', () => {
    const parsed = movement(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'INR 2,000.00 spent using ICICI Bank Card XX1111 on 19-Oct-25 on BIG BAZAAR. Avl Limit: INR 50,000.00. If not you, call 18002662.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(200000)
    expect(parsed.merchant).toBe('BIG BAZAAR')
    expect(parsed.accountLast4).toBe('1111')
    expect(parsed.creditCard).toBe(true)
    expect(parsed.balanceAfterPaise).toBe(5_000_000)
  })

  it('keeps the Axis payee line and drops a dispute footer', () => {
    const axis = movement(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'Spent\nCard no. XX4567\nINR 400.00\n02-10-26 10:15:00\nFLIPKART PA\nAvl Lmt INR 20000\nSMS BLOCK 4567 to 918691000002, if not you - Axis Bank',
      }),
    )
    expect(axis.direction).toBe('debit')
    expect(axis.amountPaise).toBe(40000)
    expect(axis.accountLast4).toBe('4567')
    expect(axis.merchant).toBe('FLIPKART PA')
    expect(axis.creditCard).toBe(true)

    const icici = movement(
      parseSms({
        sender: 'AD-ICICIT-S',
        body: 'ICICI Bank Acct XX1111 debited for Rs.500.00 on 02-10-26. Call 1800 for dispute. SMS BLOCK 1111 to 9999999999.',
      }),
    )
    expect(icici.amountPaise).toBe(50000)
    expect(icici.merchant).toBeNull()
  })

  it('ignores a term-deposit maturity reminder from any bank', () => {
    expect(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Dear Customer, Your term Deposit XXX123/4 of INR 5,000.00 in Branch MG ROAD, PUNE is maturing on 15-JAN-26. We are offering best deposit rates. Kindly visit your branch to renew your deposit. Assuring you best of our services. -Canara Bank',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Dear Customer, Your term Deposit 123456789012/1 of INR 25,000.00 in Branch has matured today. We are offering best deposit rate. Kindly visit your branch to renew the deposit. Assuring you best of our services. -Canara Bank',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'AD-SBIINB-S',
        body: 'Dear Customer, your fixed deposit is maturing on 15-JAN-26. Kindly visit your branch to renew the deposit.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
  })

  it('still books maturity proceeds that were credited', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your A/c XX1111 has been credited with INR 50,000.00 towards maturity proceeds of your deposit. Avl Bal INR 60,000.00.',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(5_000_000)
    expect(parsed.accountLast4).toBe('1111')
  })

  it('reads an HDFC IMPS credit payer and a debit counterparty', () => {
    const credit = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Received! INR 17,900.00 in HDFC Bank A/c xx6789 On 05-02-26 For IMPS -ACME SOFTWARE PRIVATE - 512345678901 Avl bal INR 1,23,456.78',
      }),
    )
    expect(credit.direction).toBe('credit')
    expect(credit.amountPaise).toBe(1_790_000)
    expect(credit.accountLast4).toBe('6789')
    expect(credit.merchant).toBe('ACME SOFTWARE PRIVATE')
    expect(credit.balanceAfterPaise).toBe(12_345_678)

    const debit = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'IMPS INR 57,000.00 sent from HDFC Bank A/c XX6789 on 05-02-26 To A/c xxxxxx2468 Ref-512345678902 Not you?Call 18002586161/SMS BLOCK OB to 7308080808',
      }),
    )
    expect(debit.direction).toBe('debit')
    expect(debit.amountPaise).toBe(5_700_000)
    expect(debit.accountLast4).toBe('6789')
    expect(debit.counterpartyLast4).toBe('2468')
    expect(debit.upiRef).toBe('512345678902')
  })

  it('reads the Canara payer account on a UPI credit', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Your a/c no. XX4321 has been credited with Rs.1000.00 on 3/2/26 9:15 PM from a/c no. XX8765 (UPI Ref no 612345678903)-Canara Bank',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(100_000)
    expect(parsed.accountLast4).toBe('4321')
    expect(parsed.counterpartyLast4).toBe('8765')
    expect(parsed.upiRef).toBe('612345678903')
  })

  it('reads an SBI income-tax refund', () => {
    const parsed = movement(
      parseSms({
        sender: 'AD-SBIBNK-S',
        body: 'Dear Customer, For PAN XXXXXX123F, An IT Refund amount of Rs 32840 for AY-2025-26 has been credited to your account XXXXXXXXXX9876 on 2026-02-10. -SBI',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(3_284_000)
    expect(parsed.accountLast4).toBe('9876')
    expect(parsed.merchant).toBe('Income Tax refund')
  })

  it('reads both Canara alerts for one UPI debit, including a five-digit mask', () => {
    const paid = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Rs.250.00 paid thru A/C XX4321 on 3-2-26 10:15:22 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
      }),
    )
    expect(paid.direction).toBe('debit')
    expect(paid.amountPaise).toBe(25_000)
    expect(paid.accountLast4).toBe('4321')
    expect(paid.merchant).toBe('RAMESH KUMAR')
    expect(paid.upiRef).toBe('612345678901')

    const debited = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 250.00 has been DEBITED to your account XXXXX54321 on 03/02/2026. Total Avail.bal INR 12,345.67.Dial 1930 to report cyber fraud - Canara Bank',
      }),
    )
    expect(debited.direction).toBe('debit')
    expect(debited.amountPaise).toBe(25_000)
    expect(debited.accountLast4).toBe('4321')
    expect(debited.balanceAfterPaise).toBe(1_234_567)
    expect(debited.upiRef).toBeNull()
    expect(debited.merchant).toBeNull()
  })

  it('parses a Canara GST reversal credit', () => {
    expect(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 5.90 has been CREDITED to your account XXXXX54321 on 03/02/2026 towards Reversal of GST on Commission. Total Avail.bal INR 999.99. - Canara Bank',
      }),
    ).toMatchObject({
      outcome: 'reversal',
      amountPaise: 590,
      accountLast4: '4321',
      institution: 'canara',
      direction: 'credit',
      creditCard: false,
      balanceAfterPaise: 99999,
    })
  })

  it('reads Canara Dr and Cr markers beside the amount', () => {
    const debit = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Dear Customer, Acct XXXXX54321 Dr. INR 1,250.00 on 03/02/26 to RAMESH KUMA; UPI: 612345678904; Bal INR 9,876.54-CanaraBank',
      }),
    )
    expect(debit.direction).toBe('debit')
    expect(debit.amountPaise).toBe(125_000)
    expect(debit.accountLast4).toBe('4321')
    expect(debit.merchant).toBe('RAMESH KUMA')
    expect(debit.upiRef).toBe('612345678904')
    expect(debit.instrument).toBe('upi')

    const credit = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Dear Customer, Acct XXXXX54321 Cr. INR 500.00 on 03/02/26 from RAMESH KUMA; UPI: 612345678905; Bal INR 10,376.54-CanaraBank',
      }),
    )
    expect(credit.direction).toBe('credit')
    expect(credit.amountPaise).toBe(50_000)
    expect(credit.accountLast4).toBe('4321')
    expect(credit.merchant).toBe('RAMESH KUMA')
    expect(credit.upiRef).toBe('612345678905')
    expect(credit.instrument).toBe('upi')

    const after = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 100.00 Dr from A/c XX6789 at SHOP.',
      }),
    )
    expect(after.direction).toBe('debit')
    expect(after.amountPaise).toBe(10_000)
    expect(after.accountLast4).toBe('6789')
    expect(after.merchant).toBe('SHOP')

    const creditAfter = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 100.00 Cr to A/c XX6789 from RAMESH.',
      }),
    )
    expect(creditAfter.direction).toBe('credit')
    expect(creditAfter.amountPaise).toBe(10_000)
    expect(creditAfter.accountLast4).toBe('6789')
  })

  it('does not treat Dear, Driver, or Credit card as Dr or Cr', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Dear Customer, Driver pickup of INR 100.00 is due on your credit card XX1111.',
      }).outcome,
    ).not.toBe('movement')
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Credit card XX1111 has a limit of INR 50,000.00.',
      }).outcome,
    ).not.toBe('movement')
  })

  it('books FD maturity proceeds that were transferred', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'FD matured, proceeds Rs 10,000.00 transferred to your a/c XX1234.',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(1_000_000)
    expect(parsed.accountLast4).toBe('1234')
  })

  it('books an SBM Bank credit and reads the current balance', () => {
    const parsed = movement(
      parseSms({
        sender: 'BP-SBMIND-S',
        body: 'Your account XX4821 is credited with INR 7500.00 on 14-10-2026. Info:SBM_UPI_4BC12345678A9DDEEFF123A.The Curr bal is  12345.67. SBM BANK (INDIA).',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(750000)
    expect(parsed.accountLast4).toBe('4821')
    expect(parsed.instrument).toBe('upi')
    expect(parsed.balanceAfterPaise).toBe(1234567)
    expect(parsed.merchant).toBeNull()
    expect(parsed.institution).toBeNull()
  })

  it('books an SBM card purchase and ignores the dispute link', () => {
    const parsed = movement(
      parseSms({
        sender: 'CP-SBMIND-S',
        body: 'Your account XXXXXXXXXX4821 is debited with INR 1234.56. on 2026-10-15 11:22:33 infor :112233/612345678901/00000000/POSISS/LAKESIDE CAFE. The curr bal is INR 4321.09. If not initiated at your end, click on the given link to raise a dispute\nhttps://retail.sbm.bank.in/mfmbs/ib/onlineDispute.jsp?number=aB1cDe2345\nSBM BANK (INDIA).',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(123456)
    expect(parsed.accountLast4).toBe('4821')
    expect(parsed.instrument).toBe('card')
    expect(parsed.merchant).toBe('LAKESIDE CAFE')
    expect(parsed.balanceAfterPaise).toBe(432109)
    expect(parsed.creditCard).toBe(false)
  })

  it('ignores a voucher pitch from headers that also send real alerts', () => {
    const body = 'Claim your Credit Card + Rs.9999 voucher'
    for (const sender of ['VM-HDFCBN-S', 'VM-SBICMP-S', 'VM-SBICGV-S']) {
      expect(parseSms({ sender, body })).toEqual({ outcome: 'ignore', reason: 'not_transaction' })
    }
  })

  it('does not book the SBM dispute footer as the merchant', () => {
    const upi = movement(
      parseSms({
        sender: 'BP-SBMIND-S',
        body: 'Your account XXXXXXXXXX4821 is debited with INR 250.00. on 2026-10-16 09:10:11 Info:SBM_UPI_4BC12345678A9DDEEFF123B. The curr bal is INR 4071.09. If not initiated at your end, click on the given link to raise a dispute\nhttps://retail.sbm.bank.in/mfmbs/ib/onlineDispute.jsp?number=aB1cDe2346\nSBM BANK (INDIA).',
      }),
    )
    expect(upi.direction).toBe('debit')
    expect(upi.amountPaise).toBe(25000)
    expect(upi.accountLast4).toBe('4821')
    expect(upi.instrument).toBe('upi')
    expect(upi.merchant).toBeNull()
    expect(upi.balanceAfterPaise).toBe(407109)

    const atm = movement(
      parseSms({
        sender: 'CP-SBMIND-S',
        body: 'Your account XXXXXXXXXX4821 is debited with INR 500.00. on 2026-10-16 09:10:11 infor :091011/612345678909/00000000/ATMWDL/MG ROAD ATM. The curr bal is INR 3821.09. If not initiated at your end, click on the given link to raise a dispute\nhttps://retail.sbm.bank.in/mfmbs/ib/onlineDispute.jsp?number=aB1cDe2346\nSBM BANK (INDIA).',
      }),
    )
    expect(atm.direction).toBe('debit')
    expect(atm.amountPaise).toBe(50000)
    expect(atm.accountLast4).toBe('4821')
    expect(atm.merchant).toBe('MG ROAD ATM')
    expect(atm.balanceAfterPaise).toBe(382109)
    expect(atm.merchant).not.toMatch(/your end/i)
  })

  it('reads an SBM NEFT payer and stops before the glued balance', () => {
    const parsed = movement(
      parseSms({
        sender: 'BP-SBMIND-S',
        body: 'Your account XX4821 is credited with INR 2500.00 on 16-10-2026. Info:NEFT-ACME CORP.The Curr bal is  14845.67. SBM BANK (INDIA).',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(250000)
    expect(parsed.accountLast4).toBe('4821')
    expect(parsed.instrument).toBe('neft')
    expect(parsed.merchant).toBe('ACME CORP')
    expect(parsed.balanceAfterPaise).toBe(1484567)
  })

  it('keeps dots in an SBM card merchant name', () => {
    const parsed = movement(
      parseSms({
        sender: 'CP-SBMIND-S',
        body: 'Your account XXXXXXXXXX4821 is debited with INR 800.00. on 2026-10-16 12:00:00 infor :120000/612345678901/00000000/POSISS/ACME PVT. LTD. The curr bal is INR 3521.09. SBM BANK (INDIA).',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.amountPaise).toBe(80000)
    expect(parsed.instrument).toBe('card')
    expect(parsed.merchant).toBe('ACME PVT. LTD')
    expect(parsed.accountLast4).toBe('4821')
  })

  it('books an SBM card refund from the POSISS slot', () => {
    const parsed = movement(
      parseSms({
        sender: 'CP-SBMIND-S',
        body: 'Your account XX4821 is credited with INR 200.00 on 17-10-2026. infor :112244/612345678902/00000000/POSISS/LAKESIDE CAFE REFUND. The curr bal is INR 4521.09. SBM BANK (INDIA).',
      }),
    )
    expect(parsed.direction).toBe('credit')
    expect(parsed.amountPaise).toBe(20000)
    expect(parsed.accountLast4).toBe('4821')
    expect(parsed.instrument).toBe('card')
    expect(parsed.merchant).toBe('LAKESIDE CAFE REFUND')
    expect(parsed.balanceAfterPaise).toBe(452109)
  })

  it('does not relabel a parsed payee as an income-tax refund', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.100.00 debited from A/c XX1111 at SHOP towards it refund processing.',
      }),
    )
    expect(parsed.merchant).not.toBe('Income Tax refund')
    expect(parsed.direction).toBe('debit')
  })

  it('does not read crore shorthand as a credit marker', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Get a home loan of up to Rs. 2 Cr on A/c XX1111. T&C apply.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Secure your family with Rs 1.5 Cr cover for your A/c XX1111 holders.',
      }).outcome,
    ).not.toBe('movement')
    // A real trailing Cr marker still books.
    const credit = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'A/c XX4321 INR 500.00 Cr on 03-02-26 by NEFT. Avl Bal INR 1,500.00',
      }),
    )
    expect(credit.direction).toBe('credit')
    expect(credit.amountPaise).toBe(50_000)
  })

  it('treats a bare "Bal INR x Cr/Dr" as a balance, not a movement', () => {
    const credit = parseSms({
      sender: 'VM-CANBNK-S',
      body: 'Acct XXXXX54321 Bal INR 9,876.54 Cr as on 03-02-26 -Canara Bank',
    })
    expect(credit).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
    const debit = parseSms({
      sender: 'VM-CANBNK-S',
      body: 'Loan Acct XXXXX54321 Bal INR 500.00 Dr as on 03-02-26 -Canara Bank',
    })
    expect(debit).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
  })

  it('does not book an outgoing "transferred to A/c" as a credit', () => {
    const parsed = parseSms({
      sender: 'VM-HDFCBK-S',
      body: 'Rs. 5,000.00 transferred to A/c XX9999 from your A/c XX1111 on 03-02-26.',
    })
    expect(parsed.outcome).not.toBe('movement')
    if (parsed.outcome === 'review') expect(parsed.direction).not.toBe('credit')
    const proceeds = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your FD has matured. Proceeds Rs 10,000.00 transferred to A/c XX1234.',
      }),
    )
    expect(proceeds.direction).toBe('credit')
  })

  it('does not name an income-tax payment "Income Tax refund"', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs 25,000.00 debited from A/c XX1111 on 03-02-26 for Income Tax.',
      }),
    )
    expect(parsed.direction).toBe('debit')
    expect(parsed.merchant).not.toBe('Income Tax refund')
  })

  it('treats money paid to your account as a credit and money received from it as a debit', () => {
    const cashback = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Cashback of Rs.50.00 paid to your A/c XX1234 on 01-02-26.',
      }),
    )
    expect(cashback.direction).toBe('credit')
    expect(cashback.amountPaise).toBe(5000)
    expect(cashback.accountLast4).toBe('1234')

    const salary = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.50,000.00 paid into your A/c XX1234 on 01-02-26 by NEFT as salary.',
      }),
    )
    expect(salary.direction).toBe('credit')
    expect(salary.amountPaise).toBe(5_000_000)
    expect(salary.accountLast4).toBe('1234')
    expect(salary.instrument).toBe('neft')

    const received = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'SAMPLE MART has received Rs 250.00 from your A/c XX1111 on 01-02-26.',
      }),
    )
    expect(received.direction).toBe('debit')
    expect(received.amountPaise).toBe(25000)
    expect(received.accountLast4).toBe('1111')
  })

  it('does not book a balance that is printed before the amount', () => {
    const leading = movement(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'Bal Rs 40,043.08. Rs 800 withdrawn from A/c XX1001 at ATM.',
      }),
    )
    expect(leading.direction).toBe('debit')
    expect(leading.amountPaise).toBe(80000)
    expect(leading.accountLast4).toBe('1001')

    const labeled = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Bal: Rs 9,000.00. Rs 150.00 debited from A/c XX2222 at CAFE.',
      }),
    )
    expect(labeled.amountPaise).toBe(15000)
    expect(labeled.accountLast4).toBe('2222')

    const cleared = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Clr Bal Rs 12,340.50. Rs 200.00 withdrawn from A/c XX1111 at ATM.',
      }),
    )
    expect(cleared.amountPaise).toBe(20000)
    expect(cleared.accountLast4).toBe('1111')
  })

  it('ignores a balance line that does not say available', () => {
    expect(
      parseSms({
        sender: 'AX-AXISBK-S',
        body: 'Avl Bal in A/c XX2222 as on 07-10-26 is INR 45,320.00. -Axis Bank',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your A/c XX1234 balance as on 01-Feb-26 is Rs 5,000.00.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
    expect(
      parseSms({
        sender: 'VM-SBIINB-S',
        body: 'Clr Bal: Rs 8,888.00 as on 03/12/25.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'balance_only' })
  })

  it('ignores a spend summary with or without the word the', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'You have spent Rs.5,000.00 on your HDFC Bank card XX1234 in last 30 days.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'You spent INR 5,000.00 on your card XX4567 in the last 30 days.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
  })

  it('keeps a debit that only mentions statement in the footer', () => {
    const statement = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1234 at CAFE. For statement, log in to NetBanking.',
      }),
    )
    expect(statement.direction).toBe('debit')
    expect(statement.amountPaise).toBe(50000)
    expect(statement.accountLast4).toBe('1234')
    expect(statement.merchant).toBe('CAFE')

    const eStatement = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'INR 250.00 spent on HDFC Bank Card XX1111 at CAFE on 02-10-26. View your e-statement in NetBanking.',
      }),
    )
    expect(eStatement.direction).toBe('debit')
    expect(eStatement.amountPaise).toBe(25000)
    expect(eStatement.merchant).toBe('CAFE')

    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your HDFC Bank Credit Card XX5678 statement is generated. Total due: Rs.18,500.00, Min due: Rs.920.00, due by 25-10-26.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'card_bill' })
    expect(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'ICICI Bank Credit Card XX1005 Statement is sent to your registered email. Total of Rs 5,227.02 or minimum of Rs 270.00',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'card_bill' })
  })

  it('books verb-first card spends for any trusted bank', () => {
    const hdfc = movement(
      parseSms({
        sender: 'AD-HDFCBK-S',
        body: 'Spent Rs.2 From DAILY FRESH MART On 2025-12-16:09:40:54 Bal Rs.95853.26 Not You? Call 1800-XXX-XXXX/SMS BLOCK DC 3271 to 9215676766',
      }),
    )
    expect(hdfc.direction).toBe('debit')
    expect(hdfc.amountPaise).toBe(200)
    expect(hdfc.merchant).toBe('DAILY FRESH MART')

    const amex = movement(
      parseSms({
        sender: 'VM-AMEXIN-S',
        body: "Alert: You've spent INR 6,200.00 on your AMEX card ** 31005 at TAJ HOTELS on 4 October 2026 at 09:15 PM IST.",
      }),
    )
    expect(amex.direction).toBe('debit')
    expect(amex.amountPaise).toBe(620000)
    expect(amex.accountLast4).toBe('1005')
    expect(amex.merchant).toBe('TAJ HOTELS')
    expect(amex.instrument).toBe('card')
    expect(amex.creditCard).toBe(true)

    const sbi = movement(
      parseSms({
        sender: 'VM-SBICRD-S',
        body: "You've spent Rs.500.00 on your SBI Card XX1234 at SWIGGY on 01-02-26.",
      }),
    )
    expect(sbi.direction).toBe('debit')
    expect(sbi.amountPaise).toBe(50000)
    expect(sbi.accountLast4).toBe('1234')
    expect(sbi.merchant).toBe('SWIGGY')
    expect(sbi.creditCard).toBe(true)

    const kotak = movement(
      parseSms({
        sender: 'VM-KOTAKB-S',
        body: "You've spent Rs.750.00 on your Kotak Credit Card XX3344 at EXAMPLE CAFE on 01-02-26.",
      }),
    )
    expect(kotak.direction).toBe('debit')
    expect(kotak.amountPaise).toBe(75000)
    expect(kotak.accountLast4).toBe('3344')
    expect(kotak.merchant).toBe('EXAMPLE CAFE')
    expect(kotak.creditCard).toBe(true)

    const rbl = movement(
      parseSms({
        sender: 'VM-RBLBNK-S',
        body: 'Spent INR 320.00 on your RBL Bank Credit Card XX5566 at EXAMPLE MART on 02-02-26.',
      }),
    )
    expect(rbl.direction).toBe('debit')
    expect(rbl.amountPaise).toBe(32000)
    expect(rbl.accountLast4).toBe('5566')
    expect(rbl.merchant).toBe('EXAMPLE MART')
    expect(rbl.creditCard).toBe(true)
  })

  it('books ATM, SIP, auto-debit, bill payment, and executed mandate debits', () => {
    const atm = movement(
      parseSms({
        sender: 'BX-ATMSBI-S',
        body: 'Thank you for using your SBI Debit Card XX1234 for withdrawing Rs 2000.00 from ATM 12345 at SAMPLE LOCATION with txn# 123456789.',
      }),
    )
    expect(atm.direction).toBe('debit')
    expect(atm.amountPaise).toBe(200000)
    expect(atm.accountLast4).toBe('1234')
    expect(atm.merchant).toBe('SAMPLE LOCATION')
    expect(atm.upiRef).toBeNull()
    expect(atm.instrument).toBe('card')
    expect(atm.creditCard).toBe(false)

    const sip = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'SIP Txn Successful! / Your Monthly SIP for Rs.1000.0 placed on 23/05/2026 in MF EXAMPLE FOCUSED FUND. / For details login to HDFC Bank SmartWealth.',
      }),
    )
    expect(sip.direction).toBe('debit')
    expect(sip.amountPaise).toBe(100000)

    const autoDebit = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Auto-debit of Rs.499.00 successful for NETFLIX from A/c XX1234.',
      }),
    )
    expect(autoDebit.direction).toBe('debit')
    expect(autoDebit.amountPaise).toBe(49900)
    expect(autoDebit.accountLast4).toBe('1234')

    const bill = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Payment of Rs.1,200.00 for your Airtel bill is successful. Ref 123456789012.',
      }),
    )
    expect(bill.direction).toBe('debit')
    expect(bill.amountPaise).toBe(120000)

    const executed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your ACH mandate towards EXAMPLE NBFC for Rs.1,499.00 has been executed from A/c XX1234 on 01-02-26.',
      }),
    )
    expect(executed.direction).toBe('debit')
    expect(executed.amountPaise).toBe(149900)
    expect(executed.accountLast4).toBe('1234')
  })

  it('does not book a foreign-currency card spend as rupees', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Spent USD 12.99 On HDFC Bank Card 5678 At SPOTIFY USA On 2026-10-03:08:12:44.Not You? To Block+Reissue Call 1800-XXX-XXXX',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'foreign_currency' })
    expect(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'USD 5.90 spent using ICICI Bank Card XX1005 on 28-Apr-26 on EXAMPLE SAAS. Avl Limit: INR 86,950.10.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'foreign_currency' })
    expect(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'Spent EUR 20.00 on your Axis Bank Card XX1111 at EXAMPLE CAFE.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'foreign_currency' })
    expect(
      parseSms({
        sender: 'VM-SBICRD-S',
        body: 'GBP 15.00 spent on your SBI Card XX1234 at EXAMPLE SHOP.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'foreign_currency' })
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'AED 40.00 debited on your HDFC Bank Card XX5678 at EXAMPLE DUTY FREE.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'foreign_currency' })
  })

  it('ignores mandate setup, limit changes, failures, and collect requests', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your UPI-Mandate for Rs 119.00 is successfully created towards EXAMPLE MEDIA SERVICES from A/c No: **1001. UMN:payee1@pthdfc.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'You made a Smart Move! / Your Monthly SIP request is registered on HDFC Bank SmartWealth! / SIP: Rs. 1000.0 / Fund: EXAMPLE FOCUSED FUND. Period: May 2026 to April 2056.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'Your credit limit on ICICI Bank Card XX9012 has been increased to Rs 2,00,000.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'not_transaction' })
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Your UPI payment of Rs 500 to SWIGGY could not be completed. Ref 123456789012.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'failed' })
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'EXAMPLE MART has requested money from you on UPI. Rs 250.00 will be debited on approving.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'upcoming' })
    expect(
      parseSms({
        sender: 'VK-SBIUPI-S',
        body: 'ACME has requested Rs 499.00 from your A/c XX1111. The amount will be debited on approving the request.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'upcoming' })
    expect(
      parseSms({
        sender: 'JD-HDFCBK-T',
        body: 'Action Required: You have a UPI request of Rs. 100000.00 from EXAMPLE BROKING LIMITED RZP. Please authorize it through your UPI app. -HDFC Bank',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'upcoming' })
  })

  it('drops login codes and security passwords that quote an amount', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: '482913 is your login code for HDFC Bank NetBanking. It expires in 10 minutes. Do not share it.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'otp' })
    expect(
      parseSms({
        sender: 'VM-AXISBK-S',
        body: 'Use security password 654321 to pay Rs 2,000.00 at EXAMPLE CAFE. Do not share it with anyone.',
      }),
    ).toMatchObject({ outcome: 'ignore', reason: 'otp' })
  })

  it('reads a packed payee when footer text follows it without a slash', () => {
    const notYou = movement(
      parseSms({
        sender: 'AX-AXISBK-S',
        body: 'INR 400.00 debited A/c no. XX1234 07-10-26, 19:45:12 UPI/P2M/612345678901/SWIGGY Not you? SMS BLOCKUPI Cust ID to 919000000000 Axis Bank',
      }),
    )
    expect(notYou.upiRef).toBe('612345678901')
    expect(notYou.merchant).toBe('SWIGGY')

    const balance = movement(
      parseSms({
        sender: 'AX-AXISBK-S',
        body: 'INR 250.00 debited A/c no. XX1234 07-10-26 UPI/P2M/612345678902/EXAMPLE CAFE Avl Bal INR 9,000.00',
      }),
    )
    expect(balance.merchant).toBe('EXAMPLE CAFE')
  })

  it('reads Axis, Kotak, and IDFC payees out of a packed UPI narration', () => {
    const axisDebit = movement(
      parseSms({
        sender: 'AX-AXISBK-S',
        body: 'INR 899.00 debited / A/c no. XX2222 / 07-10-26, 19:45:12 / UPI/P2M/428855556666/NETFLIX / Not you? SMS BLOCKUPI Cust ID to 919000000000',
      }),
    )
    expect(axisDebit.direction).toBe('debit')
    expect(axisDebit.amountPaise).toBe(89900)
    expect(axisDebit.accountLast4).toBe('2222')
    expect(axisDebit.merchant).toBe('NETFLIX')
    expect(axisDebit.upiRef).toBe('428855556666')
    expect(axisDebit.instrument).toBe('upi')

    const axisCredit = movement(
      parseSms({
        sender: 'AX-AXISBK-S',
        body: 'INR 3,000.00 credited / A/c no. XX2222 / 06-10-26, 10:01:44 IST / UPI/P2A/428877778888/EXAMPLE PAYER / Axis Bank',
      }),
    )
    expect(axisCredit.direction).toBe('credit')
    expect(axisCredit.amountPaise).toBe(300000)
    expect(axisCredit.accountLast4).toBe('2222')
    expect(axisCredit.merchant).toBe('EXAMPLE PAYER')
    expect(axisCredit.upiRef).toBe('428877778888')

    const kotak = movement(
      parseSms({
        sender: 'AD-KOTAKB-S',
        body: 'Dear Customer, Rs.1,111.11 has been debited from your Kotak Bank A/c XX1001 on 23-Oct-26 towards UPI/DR/100000000001/EXAMPLE PAYEE/KKBK.',
      }),
    )
    expect(kotak.direction).toBe('debit')
    expect(kotak.amountPaise).toBe(111111)
    expect(kotak.accountLast4).toBe('1001')
    expect(kotak.merchant).toBe('EXAMPLE PAYEE')
    expect(kotak.upiRef).toBe('100000000001')

    const idfc = movement(
      parseSms({
        sender: 'VM-IDFCFB-S',
        body: 'Your A/C XXXXX1290 has been debited with INR 2,150.00 on 05/10/2026 towards UPI/BIGBASKET/428899998888. IDFC FIRST Bank',
      }),
    )
    expect(idfc.direction).toBe('debit')
    expect(idfc.amountPaise).toBe(215000)
    expect(idfc.accountLast4).toBe('1290')
    expect(idfc.merchant).toBe('BIGBASKET')
    expect(idfc.upiRef).toBe('428899998888')
  })

  it('keeps the original reference on an SBI UPI reversal', () => {
    expect(
      parseSms({
        sender: 'VK-SBIUPI-S',
        body: 'Your A/C XXXXX100002 has credit for UPI/REVERSAL/100000000005/0112 of Rs 2.00 on 03/12/25. Avl Bal Rs 20,407.29.-SBI',
      }),
    ).toMatchObject({
      outcome: 'reversal',
      amountPaise: 200,
      accountLast4: '0002',
      upiRef: '100000000005',
      instrument: 'upi',
      merchant: null,
      direction: null,
      balanceAfterPaise: 2_040_729,
    })
  })

  it('reads SBI IMPS Ref#, Ref No., and Ref- variants', () => {
    const hash = movement(
      parseSms({
        sender: 'VM-SBIBNK-S',
        body: 'Dear Customer, Your a/c no. XXXX1002 is credited by Rs.2.00 on 17-04-26 by a/c linked to mobile 9XXXXXX210-EXAMPLE NAME (IMPS Ref# 100000000010)-SBI',
      }),
    )
    expect(hash.direction).toBe('credit')
    expect(hash.amountPaise).toBe(200)
    expect(hash.accountLast4).toBe('1002')
    expect(hash.counterpartyLast4).toBeNull()
    expect(hash.merchant).toBe('EXAMPLE NAME')
    expect(hash.upiRef).toBe('100000000010')
    expect(hash.instrument).toBe('imps')

    expect(
      movement(
        parseSms({
          sender: 'VM-SBIBNK-S',
          body: 'Your a/c no. XXXX1002 is credited by Rs.2.00 on 17-04-26 by a/c linked to mobile 9XXXXXX210-EXAMPLE NAME (IMPS Ref No. 100000000011)-SBI',
        }),
      ).upiRef,
    ).toBe('100000000011')
    expect(
      movement(
        parseSms({
          sender: 'VM-SBIBNK-S',
          body: 'Your a/c no. XXXX1002 is credited by Rs.2.00 on 17-04-26 by a/c linked to mobile 9XXXXXX210-EXAMPLE NAME (IMPS Ref-100000000012)-SBI',
        }),
      ).upiRef,
    ).toBe('100000000012')
  })

  it('reads a mask that follows the bank name, including one space or hyphen', () => {
    const hdfc = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'UPDATE: INR 12,990.00 debited from HDFC Bank XX1001 on 18-DEC-25. Info: EXAMPLEAMC/123456789012-XXXXXXXXXX8730. Avl bal:INR 99,999.99',
      }),
    )
    expect(hdfc.direction).toBe('debit')
    expect(hdfc.amountPaise).toBe(1_299_000)
    expect(hdfc.accountLast4).toBe('1001')
    expect(hdfc.counterpartyLast4).toBeNull()
    expect(hdfc.merchant).toBeNull()
    expect(hdfc.balanceAfterPaise).toBe(9_999_999)

    expect(
      movement(
        parseSms({
          sender: 'VM-KOTAKB-S',
          body: 'Sent Rs.150.00 from Kotak Bank AC X1234 to rapido@ybl',
        }),
      ).accountLast4,
    ).toBe('1234')
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Rs.100.00 debited from A/c XX 1234 at SHOP.',
        }),
      ).accountLast4,
    ).toBe('1234')
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Rs.100.00 debited from A/c XXXX-1234 at SHOP.',
        }),
      ).accountLast4,
    ).toBe('1234')
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Spent Rs.100.00 on Card 5678 at SHOP.',
        }),
      ).accountLast4,
    ).toBe('5678')
  })

  it('does not treat a phone number or a card BIN as an account', () => {
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Rs.100.00 debited from A/c 98765 43210 at SHOP. Call 9876543210 or 180026621234.',
        }),
      ),
    ).toMatchObject({ accountLast4: null, counterpartyLast4: null, merchant: 'SHOP' })
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Spent Rs.100.00 on card BIN 456789 at SHOP.',
        }),
      ),
    ).toMatchObject({ accountLast4: null, merchant: 'SHOP' })
  })

  it('reads a VPA credit, an NEFT payer, and a card refund shop', () => {
    const vpa = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Credit Alert! / Rs.45,000.00 credited to HDFC Bank A/c XX1234 on 01-10-26 from VPA employer@hdfcbank (UPI 427712345678)',
      }),
    )
    expect(vpa.direction).toBe('credit')
    expect(vpa.amountPaise).toBe(4_500_000)
    expect(vpa.accountLast4).toBe('1234')
    expect(vpa.merchant).toBe('employer@hdfcbank')
    expect(vpa.upiRef).toBe('427712345678')
    expect(vpa.instrument).toBe('upi')

    const neft = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Update! INR 50,000.00 deposited in HDFC Bank A/c XX1001 on 02-SEP-26 for NEFT Cr-EXBK0001234-EXAMPLE PAYROLL SERVICES. Avl bal INR 99,999.99',
      }),
    )
    expect(neft.direction).toBe('credit')
    expect(neft.amountPaise).toBe(5_000_000)
    expect(neft.accountLast4).toBe('1001')
    expect(neft.merchant).toBe('EXAMPLE PAYROLL SERVICES')
    expect(neft.instrument).toBe('neft')
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'INR 50,000.00 deposited in HDFC Bank A/c XX1001 for NEFT Cr-EXBK0001234-EXAMPLE PAYROLL SERVICES-. Avl bal INR 99,999.99',
        }),
      ).merchant,
    ).toBe('EXAMPLE PAYROLL SERVICES')

    const refund = movement(
      parseSms({
        sender: 'JD-ICICIT-S',
        body: 'EXAMPLE STORE GROCERY refund of Rs 202.00 credited to ICICI Bank Card XX1005 on 17-MAY-26.',
      }),
    )
    expect(refund.direction).toBe('credit')
    expect(refund.amountPaise).toBe(20200)
    expect(refund.accountLast4).toBe('1005')
    expect(refund.merchant).toBe('EXAMPLE STORE GROCERY')
    expect(refund.eventType).toBe('refund')
    expect(refund.instrument).toBe('card')
  })

  it('reads a Canara or PNB payee written as by UPI/name', () => {
    const canara = movement(
      parseSms({
        sender: 'VM-CANBNK-S',
        body: 'Rs.500.00 debited from A/c XX1234 on 01-10-26 by UPI/SWIGGY. Ref 123456789012. Avl Bal Rs.9000.00 -Canara Bank',
      }),
    )
    expect(canara.direction).toBe('debit')
    expect(canara.amountPaise).toBe(50000)
    expect(canara.accountLast4).toBe('1234')
    expect(canara.merchant).toBe('SWIGGY')
    expect(canara.upiRef).toBe('123456789012')

    const pnb = movement(
      parseSms({
        sender: 'VM-PNBSMS-S',
        body: 'Rs.250.00 debited from A/c XX5678 on 01-10-26 by UPI/EXAMPLE PAYEE. Ref 123456789013. Avl Bal Rs.1000.00',
      }),
    )
    expect(pnb.merchant).toBe('EXAMPLE PAYEE')
    expect(pnb.accountLast4).toBe('5678')
    expect(pnb.upiRef).toBe('123456789013')
  })

  it('drops clock times, wallet funding text, and mandate prefixes from the payee', () => {
    const clock = movement(
      parseSms({
        sender: 'BP-CBSSBI-S',
        body: 'your a/cXX1234 has cash withdrawal of Rs.20000.00. Avl Bal Rs 5000.00 Received on 01-02-26 at 10:00',
      }),
    )
    expect(clock.direction).toBe('debit')
    expect(clock.amountPaise).toBe(2_000_000)
    expect(clock.accountLast4).toBe('1234')
    expect(clock.merchant).toBeNull()

    const paytm = movement(
      parseSms({
        sender: 'VM-PAYTMB-S',
        body: 'Paid Rs.85 to UBER INDIA from Paytm Balance. Updated Balance: Rs.1,240. Ref: 312345678901',
      }),
    )
    expect(paytm.direction).toBe('debit')
    expect(paytm.amountPaise).toBe(8500)
    expect(paytm.accountLast4).toBeNull()
    expect(paytm.merchant).toBe('UBER INDIA')
    expect(paytm.upiRef).toBe('312345678901')
    expect(paytm.instrument).toBe('other')

    expect(
      movement(
        parseSms({
          sender: 'VM-PAYTMB-S',
          body: 'Rs.250 debited from Paytm wallet. Updated Balance: Rs.1,000.',
        }),
      ).merchant,
    ).toBe('Paytm wallet')

    const nach = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.12,450.00 debited from A/c XX1234 on 05-10-26 towards NACH-ACH-DR BAJAJ FINANCE LTD. Avl Bal Rs 35,770.15 -HDFC Bank',
      }),
    )
    expect(nach.merchant).toBe('BAJAJ FINANCE LTD')
    expect(nach.amountPaise).toBe(1_245_000)
    expect(nach.accountLast4).toBe('1234')
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Rs.100.00 debited from A/c XX1234 towards ACH D-BAJAJ FINANCE LTD.',
        }),
      ).merchant,
    ).toBe('BAJAJ FINANCE LTD')
    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Rs.100.00 debited from A/c XX1234 towards NACH DR EXAMPLE FINANCE LTD.',
        }),
      ).merchant,
    ).toBe('EXAMPLE FINANCE LTD')

    expect(
      movement(
        parseSms({
          sender: 'VM-HDFCBK-S',
          body: 'Rs.15,000.00 deposited to a/c **1234. Info: SALARY-ACME Corp. Avl Bal Rs.25,000.00',
        }),
      ).merchant,
    ).toBe('SALARY-ACME Corp')
  })

  it('names a payment service when the narration has no shop', () => {
    const razorpay = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.499.00 debited from A/c XX1111. Info: UPI/P2M/123456789012/RAZORPAY. Avl Bal Rs.9000.00',
      }),
    )
    expect(razorpay.merchant).toBe('RAZORPAY')
    expect(razorpay.upiRef).toBe('123456789012')
    expect(
      enrichSms(
        {
          family: 'HDFC',
          header: 'HDFCBK',
          body: '',
          merchant: razorpay.merchant,
          accountLast4: '1111',
          direction: 'debit',
          instrument: 'upi',
          amountPaise: 49900,
        },
        [],
      ),
    ).toMatchObject({
      displayMerchant: 'Razorpay',
      categoryName: null,
      merchantKey: 'raw:RAZORPAY',
    })

    const swiggy = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs.499.00 debited from A/c XX1111. Info: UPI/P2M/123456789013/RAZORPAY * SWIGGY. Avl Bal Rs.9000.00',
      }),
    )
    expect(swiggy.merchant).toBe('RAZORPAY * SWIGGY')
    expect(
      enrichSms(
        {
          family: 'HDFC',
          header: 'HDFCBK',
          body: '',
          merchant: swiggy.merchant,
          accountLast4: '1111',
          direction: 'debit',
          instrument: 'upi',
          amountPaise: 49900,
        },
        [],
      ),
    ).toMatchObject({
      displayMerchant: 'Swiggy',
      categoryName: null,
      merchantKey: 'raw:RAZORPAY * SWIGGY',
    })
  })
})

describe('review fixes: balances, your-bank accounts, card products, footers', () => {
  const parse = (body: string, sender = 'VM-HDFCBK-S') => parseSms({ sender, body })

  it('books interest "as on" a date, which is not a balance', () => {
    const parsed = movement(parse('Interest as on 31-03-26 of Rs 1,250.00 credited to A/c XX1234'))
    expect(parsed).toMatchObject({
      direction: 'credit',
      amountPaise: 125_000,
      accountLast4: '1234',
    })
  })

  it('still treats "Bal as on <date> ₹ …" as a balance', () => {
    expect(parse('Bal as on 01-11-26 ₹ 5,000.00 for A/c XX1234')).toEqual({
      outcome: 'ignore',
      reason: 'balance_only',
    })
    expect(parse('Balance in A/c XX1234 as on 01-11-26 is ₹ 5,000.00')).toEqual({
      outcome: 'ignore',
      reason: 'balance_only',
    })
  })

  it('reads the direction when a bank name sits between "your" and A/c', () => {
    expect(
      movement(parse('Rs.50,000.00 paid into your HDFC Bank A/c XX1234 by ACME CORP on 01-11-26.')),
    ).toMatchObject({ direction: 'credit', accountLast4: '1234' })
    expect(
      movement(
        parse('SAMPLE MART has received Rs 250.00 from your HDFC Bank A/c XX1111 on 01-11-26.'),
      ),
    ).toMatchObject({ direction: 'debit', accountLast4: '1111', merchant: 'SAMPLE MART' })
  })

  it('does not book a payment that will be made later', () => {
    for (const body of [
      'Rs.1,000.00 will be paid from your A/c XX1234 on 05-11-26 towards NETFLIX.',
      'Rs.500 will be paid from your HDFC Bank A/c XX1234 on 05-11-26 towards NETFLIX.',
    ]) {
      expect(parse(body)).toEqual({ outcome: 'ignore', reason: 'upcoming' })
    }
  })

  it('masks a balance without a currency and keeps the withdrawal', () => {
    const parsed = movement(
      parse('Avl Bal: 40,043.08. Rs 800 withdrawn from A/c XX1001 on 01-11-26.'),
    )
    expect(parsed).toMatchObject({ direction: 'debit', amountPaise: 80_000, accountLast4: '1001' })
  })

  it('does not stretch a balance label across a sentence to the payment', () => {
    const parsed = movement(
      parse('Your Avl Bal is low. Rs 800 withdrawn from A/c XX1001 on 01-11-26.'),
    )
    expect(parsed.amountPaise).toBe(80_000)
  })

  it('treats SBI Card and AmEx repayments as card payments', () => {
    const received = movement(
      parse('Payment of Rs 5,000 received on your SBI Card XX1111 on 01-11-26.', 'VM-SBICRD-S'),
    )
    expect(received).toMatchObject({ cardPayment: true, creditCard: true, direction: 'credit' })
    const paid = movement(
      parse('Rs 20,000 debited from A/c XX1111 towards SBI Card payment XX9999.'),
    )
    expect(paid).toMatchObject({ cardPayment: true, creditCard: false, accountLast4: '1111' })
    const amex = movement(
      parse(
        'We have received payment of Rs 3,000.00 towards your Amex Card XX1005.',
        'VM-AMEXIN-S',
      ),
    )
    expect(amex).toMatchObject({ cardPayment: true, creditCard: true })
  })

  it('does not book or review an INR limit as the amount of a foreign spend', () => {
    const parsed = parse(
      'You have spent USD 25.00 on your HSBC credit card XX1234 at AMAZON. Limit Rs 8000 Due Rs 200',
      'VM-HSBCIN-S',
    )
    expect(parsed.outcome).not.toBe('movement')
    if (parsed.outcome === 'review') expect(parsed.amountPaise).toBeNull()
  })

  it('keeps every mask star inside a short card tail', () => {
    expect(
      movement(parse('Rs.120.00 spent on card ** 321 at CAFE on 01-11-26.')).accountLast4,
    ).toBe('321')
  })

  it('does not name a login footer as the payee', () => {
    const parsed = movement(
      parse(
        'Rs.5000.00 debited from A/c XX1234 for SIP. For details login to HDFC Bank SmartWealth',
      ),
    )
    expect(parsed.merchant).not.toBe('HDFC Bank SmartWealth')
  })

  it('names the payee of an auto-debit and a mandate', () => {
    expect(
      movement(parse('Auto-debit of Rs 499 for NETFLIX from A/c XX1234 successful.')).merchant,
    ).toBe('NETFLIX')
    expect(
      movement(parse('NACH mandate towards EXAMPLE NBFC for Rs 2,500.00 executed on A/c XX1234.'))
        .merchant,
    ).toBe('EXAMPLE NBFC')
  })

  it('does not book an auto-debit that was only registered or set up', () => {
    for (const body of [
      'Auto-debit for Rs 499 registered successfully for NETFLIX on A/c XX1234.',
      'Auto-debit of Rs 499 is successfully set up on A/c XX1234 for NETFLIX.',
      'You have successfully registered an auto-debit of Rs 499 for NETFLIX on A/c XX1234.',
    ]) {
      expect(parse(body)).toEqual({ outcome: 'ignore', reason: 'not_transaction' })
    }
  })

  it('takes the account that paid when two accounts and "from your" appear', () => {
    const parsed = movement(
      parse('ACME has received Rs 250.00 for loan A/c XX9876 from your HDFC Bank A/c XX1111.'),
    )
    expect(parsed.accountLast4).toBe('1111')
  })

  it('puts a debit reversal on the account that was debited', () => {
    const parsed = parse(
      'Rs.500.00 debited from A/c XX1111 towards reversal of cashback paid to A/c XX2222.',
    )
    expect(parsed).toMatchObject({ outcome: 'reversal', direction: 'debit', accountLast4: '1111' })
  })
})

describe('review fixes: balance figure and promises after a credit', () => {
  it('reads the balance after the currency, not the account digits', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs 500 debited from A/c XX1234 on 01-11-26. Avl Bal in A/c XX1234 is INR 45,320.00',
      }),
    )
    expect(parsed.balanceAfterPaise).toBe(4_532_000)
  })

  it('books a completed credit that is followed by a promise', () => {
    const parsed = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Rs 500 credited to your A/c XX1234. Cashback will be paid to your account in 7 days.',
      }),
    )
    expect(parsed).toMatchObject({ direction: 'credit', amountPaise: 50_000, accountLast4: '1234' })
  })
})

describe('final review: card bill acknowledgements and success tails', () => {
  it.each([
    ['AD-SBICRD-S', 'Payment of Rs 2,000 towards your SBI Card XX1234 is successful'],
    [
      'VM-HDFCBK-S',
      'Your payment of Rs.5,000.00 for HDFC Bank Credit Card ending 1234 is successful',
    ],
    ['JD-ICICIT-S', 'Payment of INR 3,000 on ICICI Bank Credit Card XX1234 is successful'],
  ])('does not book a card bill acknowledgement as a spend (%s)', (sender, body) => {
    const parsed = parseSms({ sender, body })
    if (parsed.outcome === 'movement') expect(parsed.cardPayment).toBe(true)
    else expect(parsed.outcome).toBe('review')
  })

  it('stops the payee before "is successful"', () => {
    const bill = movement(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Bill payment of Rs 1,500 for Airtel mobile XXXXXX9910 from A/c XX1111 is successful',
      }),
    )
    expect(bill.merchant ?? '').not.toMatch(/successful/i)
  })
})

describe('balance after a text (#114)', () => {
  function balanceOf(sender: string, body: string): number | null {
    const parsed = parseSms({ sender, body })
    return 'balanceAfterPaise' in parsed ? parsed.balanceAfterPaise : null
  }

  it('reads a card text’s limit left', () => {
    expect(
      balanceOf(
        'JD-ICICIT-S',
        'INR 450.00 spent using ICICI Bank Card XX3456 on 01-Oct-26 on 4021 CITY MART . Avl Limit: INR 1,50,000.00. If not you, call 1800 2662/SMS BLOCK 3456 to 9215676766.',
      ),
    ).toBe(150_000_00)
    expect(
      balanceOf(
        'AX-AXISBK-S',
        'Spent\nCard no. XX4567\nINR 400.00\n02-10-26 10:15:00\nFLIPKART PA\nAvl Lmt INR 20000\nSMS BLOCK 4567 to 918691000002, if not you - Axis Bank',
      ),
    ).toBe(20_000_00)
    expect(
      balanceOf(
        'JD-ICICIT-S',
        'Rs 1,234.50 spent on ICICI Bank Card XX3456 on 05-Feb-26 at EXAMPLE SHOP. Avl Lmt: Rs 2,45,678.90. To dispute, call 18002662/SMS BLOCK 3456 to 9215676766.',
      ),
    ).toBe(245_678_90)
  })

  it('reads Canara’s bare "Bal INR"', () => {
    expect(
      balanceOf(
        'VM-CANBNK-S',
        'Dear Customer, Acct XXXXX54321 Dr. INR 1,250.00 on 03/02/26 to RAMESH KUMA; UPI: 612345678904; Bal INR 9,876.54-CanaraBank',
      ),
    ).toBe(9_876_54)
    expect(
      balanceOf(
        'VM-CANBNK-S',
        'Dear Customer, Acct XXXXX54321 Cr. INR 500.00 on 03/02/26 from RAMESH KUMA; UPI: 612345678905; Bal INR 10,376.54-CanaraBank',
      ),
    ).toBe(10_376_54)
  })

  it('reads no figure from a link, a FASTag wallet or an overdrawn balance', () => {
    expect(
      balanceOf(
        'AX-PAYTMB-S',
        'Rs.120.50 sent to someone@upi from PPBL a/c 91XX1234. UPI Ref:612345678901. Balance:https://m.paytm.me/pbCheckBal. Query:http://m.p-y.tm/care',
      ),
    ).toBeNull()
    expect(
      balanceOf(
        'JD-ICICIT-S',
        'Rs.60 paid at Example Plaza for KA01AB1234 on 03-02-2026 10:00:00 with ICICI Bank FASTag. Bal Rs.1500. Call 18002100104 for dispute',
      ),
    ).toBeNull()
    expect(
      balanceOf(
        'VM-CANBNK-S',
        'Dear Customer, Acct XXXXX54321 Dr. INR 250.00 on 03/02/26 to RAMESH KUMA; UPI: 612345678906; Bal INR 120.00 Dr-CanaraBank',
      ),
    ).toBeNull()
  })

  it('reads no overdrawn figure after a labelled balance either', () => {
    expect(
      balanceOf(
        'VM-CANBNK-S',
        'Dear Customer, Acct XXXXX54321 Dr. INR 250.00 on 03/02/26 to RAMESH KUMA; UPI: 612345678907; Avl Bal INR 120.00 Dr-CanaraBank',
      ),
    ).toBeNull()
  })

  it('reads an empty account’s zero balance', () => {
    expect(
      balanceOf(
        'VM-CANBNK-S',
        'Dear Customer, Acct XXXXX54321 Dr. INR 250.00 on 03/02/26 to RAMESH KUMA; UPI: 612345678908; Bal INR 0.00-CanaraBank',
      ),
    ).toBe(0)
  })

  it('skips a minimum or outstanding balance for the account’s own', () => {
    expect(
      balanceOf(
        'VM-CANBNK-S',
        'Dear Customer, Acct XXXXX54321 Dr. INR 250.00 on 03/02/26 to RAMESH KUMA; UPI: 612345678909; Min Bal Rs 5000 not kept. Bal INR 4,750.00-CanaraBank',
      ),
    ).toBe(4_750_00)
    expect(
      balanceOf(
        'JD-ICICIT-S',
        'Rs 1,234.50 spent on ICICI Bank Card XX3456 on 05-Feb-26 at EXAMPLE SHOP. Total outstanding balance Rs 12,000.00. Call 18002662 to dispute.',
      ),
    ).toBeNull()
  })
})
