import { parseSms } from '../parseSms'
import { enrichmentFacts } from '../enrichmentFacts'
import { enrichSms, type SmsEnrichment } from '../enrich'

/**
 * Synthetic bank texts for merchant fixtures. The layouts follow real bank alerts;
 * every number, card, account and reference here is invented. Never paste raw SMS.
 */
export const BANK_TEMPLATES = {
  iciciCard: {
    sender: 'AX-ICICIT-S',
    body: (payee: string) =>
      `INR 499.00 spent using ICICI Bank Card XX1234 on 05-Mar-26 on ${payee}. Avl Limit: INR 1,23,456.00. If not you, call 1800 1234/SMS BLOCK 1234 to 9000000000.`,
  },
  axisCard: {
    sender: 'CP-AXISBK-S',
    body: (payee: string) =>
      `Spent INR 499.00\nAxis Bank Card no. XX1234\n05-03-26 18:30:00 IST\n${payee}\nAvl Limit: INR 123456.00\nNot you? SMS BLOCK 1234 to 900000000000`,
  },
  hsbcCard: {
    sender: 'JM-HSBCIN-S',
    body: (payee: string) =>
      `HSBC creditcard xxxxx1234 used at ${payee} for INR 499.00 on 05/03/26.Limit Rs 100000.00 Due Rs 0.00.Report fraud on +910000000000`,
  },
  hdfcUpi: {
    sender: 'VM-HDFCBK-T',
    body: (payee: string) =>
      `Sent Rs.499.00\nFrom HDFC Bank A/C *1234\nTo ${payee}\nOn 05/03/26\nRef 600000000001\nNot You?\nCall 18000000000/SMS BLOCK UPI to 9000000000`,
  },
  iciciUpi: {
    sender: 'AX-ICICIT-S',
    body: (payee: string) =>
      `ICICI Bank Acct XX123 debited for Rs 499.00 on 05-Mar-26; ${payee} credited. UPI:600000000001. Call 18001234 for dispute. SMS BLOCK 123 to 9000000000.`,
  },
} as const
export type BankTemplate = keyof typeof BANK_TEMPLATES

/** Parse a synthetic alert end to end and enrich it with the shipped catalogue only. */
export function enrichTemplate(
  template: BankTemplate,
  payee: string,
): SmsEnrichment & { parsedMerchant: string | null } {
  const { sender, body } = BANK_TEMPLATES[template]
  const text = body(payee)
  const parsed = parseSms({ sender, body: text })
  const facts = enrichmentFacts(parsed, sender, text)
  if (!facts) throw new Error(`Template ${template} was ignored by the parser`)
  return { ...enrichSms(facts, []), parsedMerchant: facts.merchant }
}
