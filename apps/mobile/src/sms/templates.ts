import type { TxInstrument } from '../db/types'

/**
 * Sender-scoped extraction. One engine reads every template.
 * A template may name the amount. It may not outrank an OTP, a failed
 * payment, a reversal, or a statement. User-written extraction patterns
 * are not accepted: a wrong amount group would book the wrong rupee.
 */
export type SmsTemplateExample = {
  sender: string
  body: string
}

export type SmsTemplate = {
  id: string
  /** Bank-family prefix from `classifySender`, such as HDFC. Not the full header. */
  senderPrefixes: readonly string[]
  pattern: RegExp
  direction: 'debit' | 'credit'
  /** Used only when the shared instrument scan still says `other`. */
  instrument: TxInstrument
  examples: readonly SmsTemplateExample[]
}

export type TemplateHit = {
  id: string
  direction: 'debit' | 'credit'
  instrument: TxInstrument
  amountRaw: string
  amountIndex: number
}

/**
 * Shapes that stay sender-scoped.
 * "INR … sent" is HDFC. Axis puts the card number between Spent and the amount.
 * Verb-first "spent Rs/INR" for every bank is shared grammar in parseSms.
 */
export const SMS_TEMPLATES: readonly SmsTemplate[] = [
  {
    id: 'card.verb-first-spend',
    senderPrefixes: ['ONECRD'],
    direction: 'debit',
    instrument: 'card',
    pattern: /\bspent\s+(?:rs\.?|inr|₹)\s*(?<amount>[\d,]+(?:\.\d{1,2})?)(?![\d.])/i,
    examples: [
      {
        sender: 'VM-ONECRD-S',
        body: "You've spent Rs. 500.00 at HPCL on card ending 1234. Avl limit Rs. 50,000.00",
      },
    ],
  },
  {
    id: 'hdfc.verb-first-spend',
    senderPrefixes: ['HDFC'],
    direction: 'debit',
    instrument: 'card',
    pattern:
      /\bspent\s+(?:rs\.?|inr|₹)\s*(?<amount>[\d,]+(?:\.\d{1,2})?)(?![\d.])(?=[\s\S]*\bHDFC\b)/i,
    examples: [
      {
        sender: 'VM-HDFCBK-S',
        body: 'Spent Rs.2,500.00 From HDFC Bank Card 1234 At Amazon. Avl bal INR 8,500.00',
      },
    ],
  },
  {
    id: 'bob.dr',
    senderPrefixes: ['BOBSMS', 'BOBTXN', 'BOBIBK', 'BARB'],
    direction: 'debit',
    instrument: 'other',
    pattern: /(?:rs\.?|inr|₹)\s*(?<amount>[\d,]+(?:\.\d{1,2})?)\s+dr\./i,
    examples: [
      { sender: 'VM-BOBSMS-S', body: 'Rs.300.00 Dr. from A/c XX1234. Avl Bal Rs.4,700.00' },
    ],
  },
  {
    id: 'hsbc.debit-card-use',
    senderPrefixes: ['HSBC'],
    direction: 'debit',
    instrument: 'card',
    pattern:
      /\bthank you for using\s+HSBC\s+debit card\b[^\n]{0,45}?\bfor\s+(?:rs\.?|inr|₹)\s*(?<amount>[\d,]+(?:\.\d{1,2})?)/i,
    examples: [
      {
        sender: 'VM-HSBCIN-S',
        body: 'Thank you for using HSBC Debit Card XXXXX12xx for INR 500.00 at CAFE.',
      },
    ],
  },
  {
    id: 'hdfc.netbanking-success',
    senderPrefixes: ['HDFC'],
    direction: 'debit',
    instrument: 'other',
    pattern:
      /\bpayment successful!\s*(?:rs\.?|inr|₹)\s*(?<amount>[\d,]+(?:\.\d{1,2})?)\s+from\s+a\/c\b/i,
    examples: [
      {
        sender: 'VM-HDFCBK-S',
        body: 'Payment Successful! Rs. 10000 from A/c **********1111 to CBDTTAX via HDFC Bank NetBanking.',
      },
    ],
  },
  {
    id: 'hdfc.amount-sent',
    senderPrefixes: ['HDFC'],
    direction: 'debit',
    instrument: 'imps',
    // Up to two words between the amount and "sent": "successfully sent", "has been sent".
    // "will be sent" still fails the lookahead, so a future send is not a debit.
    pattern:
      /(?:imps\s+)?(?:rs\.?|inr|₹)\s?(?<amount>[\d,]+(?:\.\d{1,2})?)\s+(?!(?:will|shall)\b)(?:\w+\s+){0,2}sent\b/i,
    examples: [
      {
        sender: 'AX-HDFCBK-S',
        body: 'IMPS INR 95,000.00 sent from HDFC Bank A/c XX1111 on 02-10-26 to A/c XX2222. Ref-123456789012.',
      },
      {
        sender: 'VM-HDFCBK-S',
        body: 'INR 500.00 sent from A/c XX1111 to swiggy@ybl. UPI Ref 210987654321.',
      },
      {
        sender: 'VM-HDFCBK-S',
        body: 'INR 500.00 successfully sent from A/c XX1111 to swiggy@ybl. UPI Ref 123456789012.',
      },
      {
        sender: 'VM-HDFCBK-S',
        body: 'IMPS INR 95,000.00 has been sent from HDFC Bank A/c XX1111 to A/c XX2222. Ref 123456789012.',
      },
    ],
  },
  {
    id: 'paytmb.amount-sent',
    senderPrefixes: ['PAYTMB'],
    direction: 'debit',
    instrument: 'upi',
    pattern: /(?:rs\.?|inr|₹)\s?(?<amount>[\d,]+(?:\.\d{1,2})?)\s+(?!(?:will|shall)\b)sent\s+to\b/i,
    examples: [
      {
        sender: 'VM-PAYTMB-S',
        body: 'Rs.129.00 sent to swiggy@ybl from PPBL a/c 91XX1111. UPI Ref:123456789012.',
      },
    ],
  },
  {
    id: 'axis.card.spent',
    senderPrefixes: ['AXIS', 'AXSFIN'],
    direction: 'debit',
    instrument: 'card',
    pattern:
      /\bspent\s+(?:card\s+(?:no\.?|number)?\s*[xX*]{0,8}\d{3,12}\s+)?(?:rs\.?|inr|₹)\s?(?<amount>[\d,]+(?:\.\d{1,2})?)/i,
    examples: [
      {
        sender: 'VM-AXISBK-S',
        body: 'Spent Card no. XX4567 INR 449.00 at SWIGGY on 02-10-26',
      },
      {
        sender: 'VM-AXISBK-S',
        body: 'Spent INR 1,234.50 on Axis Bank Card no. XX4567 at SWIGGY on 02-10-26. Avl limit INR 50,000.00',
      },
    ],
  },
]

/** First matching template for this bank family. Longer patterns win ties. */
export function matchSmsTemplate(body: string, family: string | null): TemplateHit | null {
  if (!family) return null
  const candidates = SMS_TEMPLATES.filter((template) =>
    template.senderPrefixes.some((prefix) => prefix.toUpperCase() === family.toUpperCase()),
  ).sort((left, right) => right.pattern.source.length - left.pattern.source.length)
  for (const template of candidates) {
    const match = template.pattern.exec(body)
    const amountRaw = match?.groups?.amount
    if (!amountRaw) continue
    return {
      id: template.id,
      direction: template.direction,
      instrument: template.instrument,
      amountRaw,
      amountIndex: match!.index + match![0].lastIndexOf(amountRaw),
    }
  }
  return null
}
