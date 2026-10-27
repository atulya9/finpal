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

  it('reads an ICICI card swipe and ignores the credit limits', () => {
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
    expect(parsed.balanceAfterPaise).toBeNull()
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
    expect(parsed.balanceAfterPaise).toBeNull()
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

  it('does not let the Axis spent template book an HDFC text', () => {
    expect(
      parseSms({
        sender: 'VM-HDFCBK-S',
        body: 'Spent INR 100.00 at CAFE on card XX1111.',
      }),
    ).toMatchObject({ outcome: 'review' })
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
    expect(parsed.balanceAfterPaise).toBeNull()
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
})
