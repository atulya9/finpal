import type { AccountIconKey, TxInstrument } from '../db/types'
import { admitSender } from './admit'
import { classifySender, type SenderTrust } from './sender'
import { matchSmsTemplate } from './templates'

/**
 * Read one SMS into a movement, a reversal, a review, or a drop.
 * Money is integer paise. The clock stays outside: parsing reads no date from
 * the text. Booking picks the transaction time (`smsTransactionAt`, else the
 * inbox timestamp).
 *
 * Three stages. Admission (`admitSender`) decides whether the sender may book.
 * Extraction below reads the amount: sender templates, then shared debit and
 * credit shapes, then this grammar. Enrichment renames and categorises later
 * and is not allowed to change the amount.
 *
 * Body order is the safety property. An OTP quotes the amount of a payment
 * that has not happened, and a balance line quotes a larger amount than the
 * debit. Those are classified before any spend is built. A template may
 * outrank a soft promo word such as cashback. It may not outrank an OTP,
 * a failure, a reversal, or a statement.
 */

/** 10 crore rupees. Above this, the amount is much more often a misread limit. */
export const AMOUNT_CAP_PAISE = 10_000_000_000

export type IgnoreReason =
  | 'empty'
  | 'untrusted_sender'
  | 'commercial_sender'
  | 'user_sender'
  | 'otp'
  | 'not_transaction'
  | 'failed'
  | 'card_bill'
  | 'upcoming'
  | 'balance_only'
  | 'not_financial'
  /** USD/EUR/GBP/AED charge. The ledger is INR paise and has no currency field. */
  | 'foreign_currency'

export type SmsMovement = {
  /** Completed event type, distinct from its ledger purpose. */
  eventType?: 'payment' | 'repayment' | 'refund'
  templateId?: string
  direction: 'debit' | 'credit'
  amountPaise: number
  instrument: TxInstrument
  /** Account named as the one debited or credited. */
  accountLast4: string | null
  /** The other account, when the text names both. */
  counterpartyLast4: string | null
  balanceAfterPaise: number | null
  /** UPI reference or UTR, kept as text so leading zeros survive. */
  upiRef: string | null
  merchant: string | null
  /** "Own account" / "transferred to self". */
  selfTransfer: boolean
  /** Paying a credit-card bill, which is not a new expense. */
  cardPayment: boolean
  /** The named account is a credit card, not a debit card on a bank account. */
  creditCard: boolean
  institution: AccountIconKey | null
}

export type SmsReversal = {
  outcome: 'reversal'
  amountPaise: number | null
  upiRef: string | null
  accountLast4: string | null
  institution: AccountIconKey | null
  instrument?: TxInstrument
  balanceAfterPaise: number | null
  /** The named account is a credit card. Those reversals stay in review. */
  creditCard: boolean
  /**
   * Credit only when the text says the money was credited to a bank account.
   * A debit that mentions "reversal" (cashback, chargeback) stays a debit.
   */
  direction: 'debit' | 'credit' | null
  merchant: string | null
}

/** A text worth keeping, without enough confidence to book it. */
export type SmsReview = {
  outcome: 'review'
  institution: AccountIconKey | null
  /** Null when the figure is missing or above the cap. */
  amountPaise: number | null
  direction: 'debit' | 'credit' | null
  accountLast4: string | null
  counterpartyLast4: string | null
  /** Counterparty as printed: a full VPA, or a legal name with its suffix. */
  merchant: string | null
  instrument: TxInstrument | null
  upiRef: string | null
  balanceAfterPaise: number | null
  creditCard: boolean
}

export type SmsParse =
  | { outcome: 'ignore'; reason: IgnoreReason }
  | SmsReview
  | SmsReversal
  | ({ outcome: 'movement' } & SmsMovement)

type ReviewBody = Omit<SmsReview, 'outcome' | 'institution'>

export type ParseSmsInput = {
  sender?: string | null
  body: string
}

export type ParseSmsOptions = {
  /** Bank families the user has blocked. This cannot admit a wallet or a phone number. */
  blockedSenderPrefixes?: readonly string[]
}

const OTP_PATTERNS: readonly RegExp[] = [
  /\b(?:otp|one[- ]time\s+password|verification\s+code)\s*:?\s*\d{3,8}\b/i,
  /\b(?:use|enter)\s+\d{3,8}\s+as\s+(?:your\s+)?otp\b/i,
  /\b\d{3,8}\s+is\s+(?:(?:the|your|an?|a|secret)\s+)?(?:otp|one[- ]time\s+password|verification\s+code)\b/i,
  /\b(?:otp|one[- ]time\s+password|verification\s+code)\b[^\n]{0,60}?(?:\bis\b|:)\s*\d{3,8}\b/i,
  /\b(?:use|enter)\s+(?:otp|one[- ]time\s+password)\s*:?\s*\d{3,8}\b/i,
  /\b(?:login|log-in)\s+code\b[^\n]{0,40}\d{3,8}\b/i,
  /\b\d{3,8}\s+is\s+(?:your\s+)?(?:login|log-in)\s+code\b/i,
  /\bsecurity\s+password\b[^\n]{0,40}\d{3,8}\b/i,
  /\b\d{3,8}\s+is\s+(?:your\s+)?security\s+password\b/i,
]

const FAILED_PATTERNS: readonly RegExp[] = [
  /\b(?:declined|failed|unsuccessful)\b/i,
  /\b(?:returned unpaid|dishonou?red|bounced)\b/i,
  /\bcould\s+not\s+be\s+completed\b/i,
]

/** Summaries and maturity notices. These stay above templates and shared shapes. */
const HARD_NOT_TRANSACTION_PATTERNS: readonly RegExp[] = [
  /\b(?:matures on|maturity date)\b/i,
  /\bspent\b[^\n]{0,80}\b(?:this|last|past|previous)\s+(?:month|week|year)\b/i,
  /\bspend\s+(?:analysis|summary|report|insights)\b/i,
  // "in last 30 days" and "in the last 30 days" are both summaries.
  /\bin\s+(?:the\s+)?(?:last|past)\s+\d+\s+days\b/i,
  // ICICI: "You have carried out 4 transactions worth Rs 243 using your UPI Lite Wallet/s".
  // A wallet top-up ("UPI LITE is enabled … successful top-up") is a different text.
  /\bcarried out\s+\d+\s+transactions?\s+worth\b[^\n]{0,80}\bupi\s+lite\b/i,
  // Creating a mandate or a SIP does not move money. An executed mandate does.
  /\b(?:upi[-\s]*)?mandate\b[^\n]{0,100}\b(?:creat\w*|regist\w*|set\s+up)\b/i,
  /\bsip\b[^\n]{0,80}\bregist\w*\b/i,
  // Registering or setting up an auto-debit moves nothing. Its later execution does.
  /\bauto[- ]?debit\b[^\n]{0,100}?\b(?:(?:is|has\s+been|was|been)\s+(?:successfully\s+)?(?:regist\w*|set\s+up|creat\w*|activat\w*|enabled)|(?:regist\w*|set\s+up|creat\w*|activat\w*|enabled)\s+successful\w*|successfully\s+(?:regist\w*|set\s+up|creat\w*|activat\w*|enabled))\b/i,
  /\b(?:regist(?:ered|ration)|set\s+up|creat(?:ed|ion)|activat(?:ed|ion)|enabled)\s+(?:of\s+)?(?:an?\s+|your\s+|the\s+)?(?:upi\s+)?auto[- ]?debit\b/i,
  /\bcredit\s+limit\b[^\n]{0,80}\bincreas\w*\b/i,
]

/** A collect request is not a payment until the customer approves it. */
const COLLECT_PATTERNS: readonly RegExp[] = [
  /\bhas\s+requested\s+(?:money|payment|(?:rs\.?|inr)\b|₹)/i,
  /\bwill\s+be\s+debited\s+on\s+approv(?:e|ing|al)\b/i,
  /\bon\s+approving\b/i,
  // "You have a UPI request of Rs. 500.00 from X. Please authorize it through your UPI app."
  /\b(?:upi|collect|payment)\s+request\s+(?:of|for)\s+(?:rs\.?|inr|₹)/i,
  /\bauthori[sz]e\s+it\s+(?:through|via|on|in|from)\s+your\s+upi\s+app\b/i,
]

/**
 * Marketing language. A debit or credit shape, or a sender template, may
 * still book when one of these words is also in the text.
 */
const SOFT_PROMO_PATTERNS: readonly RegExp[] = [
  /\b(?:cashback|coupon|voucher|discount|pre[- ]?approved|lucky draw)\b/i,
  /(?:rs\.?|inr|₹)\s?[\d,]+(?:\.\d{1,2})?\s*(?:off|cashback)\b/i,
  /\b(?:flat|upto|up to|at just|starting at|only)\s+(?:rs\.?|inr|₹)/i,
  /\b(?:shop now|buy now|claim now|t&c apply|terms and conditions apply)\b/i,
  /\b(?:congratulations|you have won|you've won)\b/i,
]

const CARD_BILL_PATTERNS: readonly RegExp[] = [
  // "e-statement" in a debit footer is not a bill. The bill itself says it was
  // generated or sent, or it names the total or minimum due.
  /\bstatement\b[^\n]{0,40}\b(?:is\s+)?(?:generated|sent)\b/i,
  /\b(?:total|min(?:imum)?)\s+(?:amount\s+)?due\b/i,
  /\bbill\s+(?:has been\s+)?generated\b/i,
  /\bmin(?:imum)?\s+amt\b/i,
]

const REVERSAL_PATTERNS: readonly RegExp[] = [/\brevers(?:ed|al)\b/i]

/** "your A/c", "your HDFC Bank A/c", "your savings account". */
const YOUR_ACCOUNT = String.raw`your\s+(?:[a-z]+\s+){0,3}?(?:a\/c|ac|acct|account)\b`

const FUTURE_DEBIT_PATTERNS: readonly RegExp[] = [
  /\b(?:will|would|shall)\s+be\s+(?:debited|deducted|auto[- ]?debited|charged|presented)\b/i,
  /\b(?:will|would|shall)\s+(?:be\s+)?(?:auto[- ]?debit|debit|deduct)\b/i,
  // A salary that "will be paid into your a/c", or a bill that "will be paid from" it, has not moved.
  new RegExp(
    String.raw`\b(?:will|would|shall)\s+(?:be\s+)?paid\s+(?:to|into)\s+${YOUR_ACCOUNT}`,
    'i',
  ),
  /\b(?:will|would|shall)\s+(?:be\s+)?(?:paid|spent)\s+from\b/i,
]

const UPCOMING_PATTERNS: readonly RegExp[] = [
  ...FUTURE_DEBIT_PATTERNS,
  /\b(?:reminder|due on|is due|scheduled for)\b/i,
]

/**
 * What may follow a trailing Dr/Cr marker: the end of a clause or account
 * context. "Rs 1.5 Cr cover" is crore shorthand, not a credit.
 */
const MARKER_TAIL = String.raw`(?=\s*(?:$|[,;:)(\n/-]|\.(?:\s|$)|(?:on|to|in|at|by|from|for|via|towards|info|ref|avl|avbl|bal|a\/c|ac|acct|account)\b))`

/**
 * Dr / Dr. beside an amount. A word boundary keeps Dear and Driver out.
 * "Dr. INR 10" and "INR 10 Dr" are both debits.
 * Tested on balance-masked text (`markerText`), so "Bal INR 500 Dr" is not a debit.
 */
const DR_AMOUNT = new RegExp(
  String.raw`\bDr\.?\s+(?:rs\.?|inr|₹)|(?:rs\.?|inr|₹)\.?\s*[:.]?\s*[\d,]+(?:\.\d{1,2})?\s+Dr\b\.?` +
    MARKER_TAIL,
  'i',
)

/** Cr / Cr. beside an amount. "Credit card" and "Rs 2 Cr cover" do not match. */
const CR_AMOUNT = new RegExp(
  String.raw`\bCr\.?\s+(?:rs\.?|inr|₹)|(?:rs\.?|inr|₹)\.?\s*[:.]?\s*[\d,]+(?:\.\d{1,2})?\s+Cr\b\.?` +
    MARKER_TAIL,
  'i',
)

/** Dr/Cr only count outside balance clauses: "Bal INR 9,876.54 Cr" is a balance. */
function markerText(text: string): string {
  return maskBalances(text)
}

const CREDIT_PATTERNS: readonly RegExp[] = [
  /\bcredited\b/i,
  /\bdeposited\b/i,
  // SBI: "has credit of Rs 100", sometimes with a reference before "of".
  // "credit limit" and "credit card" are not incoming money.
  /\bhas\s+(?:a\s+)?credit\b(?!\s+(?:limit|card)\b)(?:\s+\S+){0,8}?\s+of\s+(?:rs\.?|inr|₹)/i,
  /\brefund(?:ed)?\b/i,
  /\breceived\b/i,
  // "transferred to your a/c". Without "your" the account is the beneficiary's.
  /\btransferred\s+to\s+your\s+(?:a\/c|ac|acct|account)\b/i,
  // Maturity proceeds: "FD matured, proceeds Rs X transferred to a/c".
  /\b(?:matured|maturity|proceeds)\b[^\n]{0,100}\btransferred\s+to\s+(?:a\/c|ac|acct|account)\b/i,
]

const DEBIT_VERBS: readonly RegExp[] = [
  /\bdebited\b/i,
  /\bwithdrawn\b/i,
  /\bwithdrawal\b/i,
  /\bwithdrawing\b/i,
  /\bdeducted\b/i,
  /\bdebit\s+by\s+transfer\b/i,
  /(?:rs\.?|inr|₹)\s?[\d,]+(?:\.\d{1,2})?\s+(?:\w+\s+){0,3}(?:spent|paid)\b/i,
  /\b(?:sent|paid)\s+(?:rs\.?|inr|₹)/i,
  // "Spent Rs/INR" and "You've spent" for any bank, not a per-sender template.
  /\b(?:you(?:'ve|\s+have)\s+)?spent\s+(?:rs\.?|inr|₹)/i,
  /\b(?:has been|was)\s+used\s+for\s+an?\s+(?:transaction|purchase)\s+of\s+(?:rs\.?|inr|₹)/i,
  /\bused\s+at\b.{0,80}\bfor\s+(?:(?:rs|inr)\b|₹)/i,
  /\bdebit\s+card\b.{0,60}\bdone\s+at\b/i,
  /\bsip\s+(?:txn|transaction)\s+successful\b/i,
  /\bauto[- ]?debit(?:ed)?\b[^\n]{0,80}\bsuccessful(?:ly)?\b(?!\s+(?:creat\w*|regist\w*))/i,
  /\bpayment\b[^\n]{0,80}\bis\s+successful\b/i,
  /\b(?:mandate|nach|ecs|ach)\b[^\n]{0,80}\bexecuted\b/i,
  /\bexecuted\b[^\n]{0,80}\b(?:mandate|nach|ecs|ach)\b/i,
]

/** A currency mark. `\b` cannot follow ₹, which is not a word character. */
const CURRENCY = String.raw`(?:(?:rs|inr)\b\.?|₹)`

/**
 * Where a balance clause may not reach: a new sentence, a new line, or the
 * verb of the payment itself. "A/c No. XX" is not a sentence end.
 */
const BALANCE_STOP = String.raw`(?:${CURRENCY}|\n|(?<!\b(?:no|a\/c|ac|acct|avl|avbl|bal|ltd|pvt))\.(?:\s|$)|\b(?:debited|credited|withdrawn|spent|paid|sent|received|deposited|transferred|deducted)\b)`

/**
 * The figure after a balance label. Digits right after the label are the
 * balance with or without a currency ("Avl Bal: 40,043.08", "Curr bal is 14845.67").
 * Otherwise skip account digits up to the currency. Requiring Rs/INR/₹ there
 * stops "Avl Bal in A/c XX2222 … is INR 45,320" from masking the account and
 * leaving the balance readable.
 */
const BALANCE_AMOUNT = String.raw`(?:\s*(?:[:.=-]|\bis\b|\bof\b)?\s*(?:${CURRENCY}\s*[:.]?\s*)?\d[\d,]*(?:\.\d{1,2})?|(?:(?!${BALANCE_STOP})[\s\S]){0,80}?${CURRENCY}\s*[:.]?\s*[\d,]+(?:\.\d{1,2})?)`

const BALANCE_CLAUSE_PATTERNS: readonly RegExp[] = [
  // "Curr bal" is SBM's available balance. "current balance" is the same clause.
  new RegExp(
    String.raw`\b(?:avl|avbl|available|total|updated|remaining|curr(?:ent)?)\.?\s*(?:available\s+|credit\s+)?(?:bal(?:ance)?|lmt|limit)\b${BALANCE_AMOUNT}`,
    'gi',
  ),
  // Canara: "Total Avail.bal INR 12,345.67" glues the label to the dot.
  new RegExp(String.raw`\b(?:total\s+)?avail\.?\s*bal(?:ance)?\b${BALANCE_AMOUNT}`, 'gi'),
  /\b(?:balance|credit\s+limit)\s*(?:is|of|:)\s*(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
  // "Bal Rs", "Bal:", "Balance", "Clr Bal", including a balance printed first.
  /\b(?:clr\.?\s+)?bal(?:ance)?\s*:?\s*(?:rs|inr|₹)\.?\s*[:.]?\s*[\d,]+(?:\.\d{1,2})?/gi,
  // "Balance in A/c XX1234 as on 01-11-26 is ₹ 5,000". "Interest as on …" is not a balance.
  new RegExp(
    String.raw`\bbal(?:ance)?\b[^\n]{0,48}?\bas\s+on\s+\d{1,2}[-/][A-Za-z0-9]{1,9}[-/]\d{2,4}\b(?:(?!${BALANCE_STOP})[\s\S]){0,40}?${CURRENCY}\s*[:.]?\s*[\d,]+(?:\.\d{1,2})?`,
    'gi',
  ),
  /\boutstanding\b[^\d\n]{0,20}(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
  // Canara and others: a bare "Bal INR 9,876.54 Cr", "Clr Bal", "A/c Bal". The Dr/Cr is the balance's sign.
  /\b(?:clr\.?\s*|a\/c\s+|ac\s+)?bal(?:ance)?\.?\s*[:.-]?\s*(?:rs\.?|inr|₹)\s*[:.]?\s*[\d,]+(?:\.\d{1,2})?(?:\s*(?:Cr|Dr)\b\.?)?/gi,
]

const AMOUNT_PATTERNS: readonly RegExp[] = [
  // Union Bank writes Rs:15000.00. The colon is part of the currency mark.
  /(?:rs|inr|₹)\.?\s*[:.]?\s*([\d,]+(?:\.\d{1,2})?)/gi,
  /\bdebited by\s+([\d,]+(?:\.\d{1,2})?)/gi,
  /\btransaction of\s+([\d,]+(?:\.\d{1,2})?)/gi,
]

const SELF_TRANSFER =
  /\b(?:(?:own|self)\s+(?:a\/c|ac|acct|account)|transfer(?:red)?\s+to\s+self)\b/i

function matchesAny(patterns: readonly RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text))
}

/** Rupee text → paise by string split, so 420.50 cannot become 42049. */
export function rupeeTextToPaise(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const [rupees, fraction = ''] = cleaned.split('.')
  if (!rupees) return null
  const whole = Number.parseInt(rupees, 10)
  const paise = Number.parseInt(fraction.padEnd(2, '0').slice(0, 2), 10)
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(paise)) return null
  const total = whole * 100 + paise
  if (!Number.isSafeInteger(total) || total <= 0) return null
  return total
}

function maskBalances(text: string): string {
  let masked = text
  for (const pattern of BALANCE_CLAUSE_PATTERNS) {
    masked = masked.replace(new RegExp(pattern.source, 'gi'), (part) => ' '.repeat(part.length))
  }
  return masked
}

function leftmostAmount(text: string): { paise: number; index: number } | null {
  const masked = maskBalances(text)
  let best: { paise: number; index: number } | null = null
  for (const pattern of AMOUNT_PATTERNS) {
    for (const match of masked.matchAll(new RegExp(pattern.source, 'gi'))) {
      const raw = match[1]
      if (!raw || match.index === undefined) continue
      // A regexp must consume the whole monetary token, never the first two decimals.
      const tail = masked.slice(match.index + match[0].length)
      if (/^(?:[\d,]|\.\d)/.test(tail) || /^\s*(?:USD|EUR|GBP|AED|EGP)\b/i.test(tail)) continue
      const paise = rupeeTextToPaise(raw)
      if (paise === null) continue
      if (!best || match.index < best.index) best = { paise, index: match.index }
    }
  }
  return best
}

/** BALANCE_AMOUNT with the figure captured: direct digits in 1, after skipped words in 2. */
const BALANCE_FIGURE = String.raw`(?:\s*(?:[:.=-]|\bis\b|\bof\b)?\s*(?:${CURRENCY}\s*[:.]?\s*)?(\d[\d,]*(?:\.\d{1,2})?)|(?:(?!${BALANCE_STOP})[\s\S]){0,80}?${CURRENCY}\s*[:.]?\s*([\d,]+(?:\.\d{1,2})?))`

function balanceAfter(text: string): number | null {
  // "Avl Bal in A/c XX1234 is INR 45,320": the account digits are not the balance.
  const patterns = [
    new RegExp(
      String.raw`\b(?:avl|avbl|available|updated|curr(?:ent)?)\.?\s*(?:available\s+)?bal(?:ance)?\b${BALANCE_FIGURE}`,
      'i',
    ),
    new RegExp(String.raw`\b(?:total\s+)?avail\.?\s*bal(?:ance)?\b${BALANCE_FIGURE}`, 'i'),
    // A card's "Avl Limit: INR 1,50,000.00" is the limit left. The ledger reads it that way.
    new RegExp(
      String.raw`\b(?:avl|avbl|avail|available)\.?\s*(?:credit\s+)?(?:lmt|limit)\b${BALANCE_FIGURE}`,
      'i',
    ),
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    const figure = match?.[1] ?? match?.[2]
    if (!match || !figure) continue
    // "… 120.00 Dr" is overdrawn, and the ledger keeps no balance below zero.
    if (/^\s*Dr\b/i.test(text.slice(match.index + match[0].length))) return null
    return balanceFigureToPaise(figure)
  }
  return bareBalance(text)
}

/** Like rupeeTextToPaise, but an empty account's 0.00 is a real balance. */
function balanceFigureToPaise(raw: string): number | null {
  if (/^0+(?:\.0{1,2})?$/.test(raw.replace(/,/g, '').trim())) return 0
  return rupeeTextToPaise(raw)
}

/** Words before "Bal" that make it some other figure: a minimum, a card's dues, a statement. */
const OTHER_BALANCE_BEFORE =
  /\b(?:min(?:imum)?|avg|average|outstanding|due|total|closing|opening|stmt|statement|required|maintain)\.?\s*$/i

/**
 * Canara's "…; Bal INR 9,876.54" and "A/c Bal Rs 500": a bare label needs a currency, so
 * "Balance: https://…" is not a figure, and "Min Bal" or "outstanding balance" is not this one. A "Dr" balance is overdrawn and the ledger keeps
 * none below zero. A FASTag balance is the tag wallet's, not the bank account's.
 */
function bareBalance(text: string): number | null {
  if (/\bfastag\b/i.test(text)) return null
  const pattern =
    /\b(?:a\/c\s+|ac\s+|clr\.?\s*)?bal(?:ance)?\.?\s*[:.-]?\s*(?:rs\.?|inr|₹)\s*[:.]?\s*(\d[\d,]*(?:\.\d{1,2})?)(\s*Dr\b)?/gi
  for (const match of text.matchAll(pattern)) {
    if (!match[1] || OTHER_BALANCE_BEFORE.test(text.slice(0, match.index))) continue
    return match[2] ? null : balanceFigureToPaise(match[1])
  }
  return null
}

function upiRefOf(text: string): string | null {
  const patterns = [
    /\bupi\s*(?:ref(?:erence)?|txn|id)?\.?\s*(?:no|number)?\.?\s*:?\s*([A-Z]{0,5}\d{9,16})\b/i,
    // Axis UPI/P2M/<ref>/<merchant>, Kotak UPI/DR/<ref>/<payee>, SBI UPI/REVERSAL/<ref>.
    /\bupi\/(?:p2[amp]|p2p|dr|cr|reversal)\/([A-Z]{0,5}\d{9,16})\b/i,
    // IDFC writes UPI/<merchant>/<ref>, so the digits are the second slot.
    /\bupi\/(?!(?:p2[amp]|p2p|dr|cr|reversal)\/)[^/\n]+\/([A-Z]{0,5}\d{9,16})\b/i,
    // SBI uses Ref#, Ref No. and Ref- for the same IMPS/UPI number.
    /\bref(?:erence)?[.\s:#-]*(?:no|number)?[.\s:#-]*([A-Z]{0,5}\d{9,16})\b/i,
    /\butr\.?\s*(?:no|number)?\.?\s*:?\s*([A-Z]{0,5}\d{9,16})\b/i,
    /\b(?:rrn|utr|ref(?:erence)?(?:\s+(?:no|number))?)\s*[.:#-]?\s*([A-Z0-9]{9,35})\b/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match?.[1] && /\d/.test(match[1])) return match[1].toUpperCase()
  }
  return null
}

const PACKED_PAYEE_TAIL =
  /\s+(?:not\s+you\b|if\s+not\b|sms\s+block|call\b|avl\b|avail(?:able)?\s+bal|bal(?:ance)?\b)[\s\S]*$/i

/**
 * Payee buried in a slash narration. Empty when the narration is only a
 * reversal reference. Null when this is not a packed narration at all.
 */
function packedPayee(text: string): string | null {
  const trimmed = text.trim()
  const routed = /^upi\/(?:p2[amp]|p2p|dr|cr)\/\d{9,16}\/([^/]+)/i.exec(trimmed)
  // Free text can follow the payee with no slash: ".../SWIGGY Avl Bal INR 9,000".
  if (routed?.[1]) return routed[1].replace(PACKED_PAYEE_TAIL, '')
  if (/^upi\/reversal\b/i.test(trimmed)) return ''
  const named = /^upi\/([^/]+)\/\d{9,16}\b/i.exec(trimmed)
  if (!named?.[1] || /^(?:p2[amp]|p2p|dr|cr|reversal)$/i.test(named[1].trim())) return null
  return named[1]
}

function isClockTime(value: string): boolean {
  return /^\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm|ist))?$/i.test(value.trim())
}

const MERCHANT_ABBREVIATION = /^(?:pvt|ltd|llc|llp|inc|co|corp|plc)$/i

/**
 * Keep dotted legal suffixes (`Pvt. Ltd.`) and cut a later sentence.
 * A VPA stays whole when it is the payee. Dots inside that handle are not
 * sentence breaks. A bank contact email later in the same text is not a VPA.
 */
function cleanMerchant(raw: string): string | null {
  let text = raw.trim()
  const packed = packedPayee(text)
  if (packed !== null) {
    text = packed.trim()
    if (!text) return null
  }
  // SBM narrations prefix the payer with the rail: "NEFT-ACME CORP".
  text = text.replace(/^(?:neft|imps|rtgs|upi)-/i, '')
  // NACH/ACH labels the debit type. The lender name is what follows.
  text = text.replace(/^(?:nach(?:[-\s]*ach)?[-\s]*dr|ach\s*d)\b[\s:-]*/i, '')
  text = text.replace(/^\s*vpa\s+(?=[a-z0-9._-]+@)/i, '')
  text = text.replace(/\s*\(\s*upi\b[^)]*\)/gi, ' ')
  // "from Paytm Balance" is the wallet, and the balance sentence after it is not the shop.
  text = text.replace(/\s+from\s+paytm\s+balance\b[\s\S]*$/i, '')
  text = text.replace(/^\s*paytm\s+balance\b[\s\S]*$/i, '')
  text = text.replace(/\b(?:standing instruction|txn|transaction)\b.*$/i, '')
  text = text.replace(/\s+with\s*$/i, '')
  text = text.replace(/\s+(?:queries?\s*:|write to\b|for queries\b|for assistance\b).*$/i, '')
  text = withoutContactEmails(text)
  const vpa = leadingVpa(text)
  text =
    vpa ??
    stripSentenceTail(text)
      .replace(/[\s,;:/-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  // "BAJAJ FINANCE LTD." ends the sentence. "Pvt. Ltd." keeps its dots.
  if (/\.$/.test(text) && !text.slice(0, -1).includes('.')) {
    const word = /[A-Za-z]+(?=\.$)/.exec(text)?.[0] ?? ''
    if (MERCHANT_ABBREVIATION.test(word)) text = text.slice(0, -1).trim()
  }
  if (!text || text.length < 2 || /^\d+$/.test(text)) return null
  if (isClockTime(text)) return null
  if (!vpa && /\b(?:a\/c|acct|account|card)\b/i.test(text)) return null
  // "HDFC Bank XX1001" and "EXAMPLEAMC/...XXXXXXXXXX8730" are not payees.
  if (!vpa && /[xX*]{2,}[\s-]*\d{3,8}$/.test(text)) return null
  if (!vpa && /\d{9,}/.test(text) && (text.includes('/') || /[xX*]{4,}/.test(text))) return null
  if (/^(?:upi|inr|rs)$/i.test(text)) return null
  return text.slice(0, 120)
}

/** A public mailbox, such as alerts@hdfcbank.com. A UPI handle has no such suffix. */
function isContactEmail(address: string): boolean {
  const domain = address
    .slice(address.lastIndexOf('@') + 1)
    .replace(/\.+$/g, '')
    .toLowerCase()
  return /(?:^|\.)(?:com|net|org|info|io|bank|co\.in|in|co|uk)$/.test(domain)
}

function withoutContactEmails(value: string): string {
  return value.replace(/[a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9.-]*/gi, (address) =>
    isContactEmail(address) ? ' ' : address,
  )
}

/**
 * The payee address at the start of the merchant text.
 * An address found later must not replace the name in front of it.
 */
function leadingVpa(value: string): string | null {
  const match = /^\s*([a-z0-9][a-z0-9._-]*@[a-z][a-z0-9.]*)/i.exec(value)
  if (!match?.[1]) return null
  const vpa = match[1].replace(/\.+$/g, '')
  if (!vpa.includes('@') || isContactEmail(vpa)) return null
  return vpa
}

function stripSentenceTail(value: string): string {
  let result = ''
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch !== '.') {
      result += ch
      continue
    }
    const word = /[A-Za-z]+$/.exec(result)?.[0] ?? ''
    if (MERCHANT_ABBREVIATION.test(word)) {
      result += '.'
      continue
    }
    break
  }
  return result
}

/**
 * "IT Refund" / "Income Tax" is the payer, not the assessment year after it.
 * The word refund and a non-debit text are required, then casing or a credit
 * that says "it refund". A payee already
 * read from a bank slot or "to"/"at" wins.
 */
function incomeTaxMerchant(text: string): string | null {
  // "debited … for Income Tax" is a tax payment, not a refund.
  if (!/\brefund/i.test(text)) return null
  if (/\b(?:debited|withdrawn|deducted|spent|paid|sent)\b/i.test(text)) return null
  if (DR_AMOUNT.test(markerText(text))) return null
  const cased = /\bIT\s+Refund\b/.test(text) || /\bIncome\s+Tax\b/.test(text)
  // "refund" inside "it refund" is the phrase itself, not proof the money arrived.
  const credit =
    /\b(?:credited|refunded|received)\b/i.test(text) &&
    /\b(?:it|income\s+tax)\s+refund\b/i.test(text)
  if (!cased && !credit) return null
  return 'Income Tax refund'
}

/**
 * SBM ends a narration with ".The Curr bal" (sometimes " The curr bal") and then
 * "If not initiated at your end…". The balance words are not the payer, and the
 * dispute sentence is not the shop ("at your end, click").
 */
const MERCHANT_BALANCE_STOP = String.raw`\.?\s*(?:the\s+)?curr(?:ent)?\.?\s*bal(?:ance)?\b`

/**
 * Footers are not the payee. SBM's "If not initiated at your end…" and
 * "For details login to HDFC Bank SmartWealth" only cut the tail, so the
 * amount index still points into the same text. Axis ends with "Not you? SMS
 * BLOCKUPI Cust ID to <number>", whose "to" is not a payee.
 */
function withoutDisputeClause(text: string): string {
  return text
    .replace(/\bif\s+not\s+initiated\b[\s\S]*$/i, '')
    .replace(/\bnot\s+you\s*\?[\s\S]*$/i, '')
    .replace(
      /\b(?:for\s+(?:more\s+)?details,?\s+)?(?:log\s*-?\s*in|login|visit)\s+(?:to|at)\b[\s\S]*$/i,
      '',
    )
}

function merchantAfter(text: string, amountIndex: number): string | null {
  const source = withoutDisputeClause(text)
  const slotted = merchantFromBankSlots(source)
  if (slotted) return slotted
  const namedBeforeAmount = [
    // "used at SHOP for Rs", "mandate towards EXAMPLE NBFC for Rs".
    /\b(?:(?:used\s+)?at|towards)\s+([a-z0-9][a-z0-9 .&'-]{1,60}?)\s+for\s+(?:(?:rs|inr)\b|₹)/i,
    // The payee speaks first: "SAMPLE MART has received Rs 250 from your A/c".
    /^\s*([a-z0-9][a-z0-9 .&'-]{1,60}?)\s+has\s+received\s+(?:(?:rs|inr)\b|₹)/i,
  ]
  for (const pattern of namedBeforeAmount) {
    const match = pattern.exec(source)
    if (!match?.[1]) continue
    const cleaned = acceptMerchant(match[1])
    if (cleaned) return cleaned
  }
  const slice = source.slice(amountIndex)
  const stop = String.raw`\s+(?:on|dated|ref|refno|upi|avl|available|with)\b|\s+(?:is|was)\s+successful\b|\s+for\s+(?:rs|inr|₹)\b|${MERCHANT_BALANCE_STOP}|[;\n]`
  const patterns = [
    /\b(?:to|towards)\s+(?:vpa\s+)?([a-z0-9][a-z0-9._-]*@[a-z][a-z0-9.]*)/i,
    // SBI IMPS: "linked to mobile 9XXXXXX210-EXAMPLE NAME (IMPS Ref# ...)".
    /\blinked\s+to\s+mobile\s+[0-9xX*]+\s*-\s*([a-z][a-z ]{1,40}?)(?=\s*\(|\s+(?:ref|imps)\b|$)/i,
    // Canara and PNB: "by UPI/<payee>".
    /\bby\s+upi\/([a-z0-9][a-z0-9 .&'@_-]{0,60}?)(?=\/|\s*[.;,]|\s+(?:on|ref|upi|avl|available|bal|if)\b|$)/i,
    new RegExp(String.raw`\binfo\b\s*[:\-]\s*([\s\S]+?)(?=${stop}|$)`, 'i'),
    new RegExp(String.raw`\b(?:at|to|towards)\s+([a-z0-9][\s\S]{0,120}?)(?=${stop}|$)`, 'i'),
    // "Auto-debit of Rs 499 for NETFLIX from A/c XX1234".
    /\bfor\s+([a-z0-9][a-z0-9 .&'-]{1,60}?)\s+from\s+(?:your\s+)?(?:[a-z]+\s+){0,3}?(?:a\/c|ac|acct|account)\b/i,
    // A credit names the payer after "from" once "to A/c" has been rejected.
    new RegExp(String.raw`\bfrom\s+([a-z0-9][\s\S]{0,120}?)(?=${stop}|$)`, 'i'),
  ]
  for (const pattern of patterns) {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const global = new RegExp(pattern.source, flags)
    for (const match of slice.matchAll(global)) {
      if (!match[1]) continue
      const cleaned = acceptMerchant(match[1])
      if (cleaned) return cleaned
    }
  }
  return merchantFromPacked(source) ?? merchantBeforeLimit(source) ?? incomeTaxMerchant(source)
}

/** A packed narration anywhere in the text, not only after "towards" or "Info:". */
function merchantFromPacked(text: string): string | null {
  const match =
    /\bupi\/(?:(?:p2[amp]|p2p|dr|cr)\/\d{9,16}\/[^/\n]+|(?!(?:p2[amp]|p2p|dr|cr|reversal)\/)[^/\n]+\/\d{9,16}\b)/i.exec(
      text,
    )
  if (!match) return null
  return acceptMerchant(match[0])
}

/**
 * ICICI writes the payee in a fixed slot, not after "at" or "to".
 * UPI: "on 12-Oct-25; SWIGGY credited."
 * Card: "on 19-Oct-25 on BIG BAZAAR. Avl Limit"
 */
function merchantFromBankSlots(text: string): string | null {
  const patterns = [
    // HDFC: "for NEFT Cr-<IFSC>-<NAME>" or with a trailing hyphen.
    /\bneft\s*cr\s*-\s*[a-z]{4}0[a-z0-9]{6}\s*-\s*([a-z][a-z0-9 &'.]{1,80}?)(?=\s*[-.]|\s+avl\b|$)/i,
    // ICICI card refund puts the shop before "refund of Rs", ahead of the amount.
    /(?:^|[\n.,])\s*([a-z][a-z0-9 &'.-]{1,60}?)\s+refund\s+of\s+(?:(?:rs\.?|inr)\b|₹)/i,
    /;\s*([^\n;]{2,80}?)\s+credited\b/i,
    /\bon\s+\d{1,2}[-/][A-Za-z0-9]{2,9}[-/]\d{2,4}\s+on\s+([^.\n;]{2,60}?)\s*(?:\.|\n|\bavl\b)/i,
    // HDFC fund transfer credit: "for FT- 2433325491-XXXXXXXXXX9159 - ACME CORPORATION LIMITED -".
    /\bfor\s+ft\s*-\s*\d{6,}\s*-\s*[x\d]{4,}\s*-\s*([a-z][a-z0-9 &'.]{1,80}?)\s*-/i,
    // HDFC: "For IMPS -ACME SOFTWARE PRIVATE - 512345678901".
    /\bfor\s+(?:imps|neft|rtgs)\s*-\s*([A-Za-z][A-Za-z0-9 &'.-]{1,80}?)\s+-\s+\d{6,}\b/i,
    // SBM slots: "…/POSISS/ACME PVT. LTD." and "…/ATMWDL/MG ROAD ATM".
    // Dots stay in the name. The balance sentence and the next line do not.
    new RegExp(
      String.raw`\/(?:POSISS|ATMWDL)\/([^/\n]{2,80}?)(?=${MERCHANT_BALANCE_STOP}|\n|$)`,
      'i',
    ),
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (!match?.[1]) continue
    const cleaned = acceptMerchant(stripLeadingPhone(match[1]))
    if (cleaned) return cleaned
  }
  return null
}

/**
 * "9876543210 PAYEE" and "4021 CITY MART" keep the name.
 * The leading number is a phone or a card-terminal code.
 */
function stripLeadingPhone(value: string): string {
  const stripped = value.replace(/^(?:\d{3,14})\s+/, '').trim()
  return stripped || value.trim()
}

/** A fraud footer is not the shop. "if not you" and "to dispute" are dropped. */
function acceptMerchant(raw: string): string | null {
  const cleaned = cleanMerchant(raw)
  if (!cleaned || isMerchantFooter(cleaned)) return null
  // SBM writes the UPI reference as Info:SBM_UPI_<id>, not a payee.
  if (/^SBM_UPI_[A-Z0-9]+$/i.test(cleaned)) return null
  return cleaned
}

function isMerchantFooter(value: string): boolean {
  const text = value.trim()
  if (/^(?:report|call|you|not|dispute|fraud|block|sms)$/i.test(text)) return true
  // "Dial 1930 to report cyber fraud - Canara Bank" is a footer, not a payee.
  // SBM: "If not initiated at your end, click…" is cut to "your end, click" by the
  // "at … on" stop, so the dispute words themselves never reach this check.
  return /\b(?:if not you|not you|not initiated|your end|dispute|sms block|report fraud|to report|report\b.{0,40}\bfraud)\b/i.test(
    text,
  )
}

/**
 * Axis card alerts put the payee on its own line before "Avl Lmt",
 * with no "at" or "to" in front of it.
 */
function merchantBeforeLimit(text: string): string | null {
  const patterns = [
    /(?:^|\n)\s*([^\n]{2,60})\n\s*avl(?:ailable)?\.?\s*(?:lmt|limit)\b/i,
    /\d{1,2}:\d{2}(?::\d{2})?\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+avl(?:ailable)?\.?\s*(?:lmt|limit)\b/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (!match?.[1]) continue
    const cleaned = acceptMerchant(match[1])
    if (cleaned) return cleaned
  }
  return null
}

type AccountRole = 'debit' | 'credit' | 'unknown'

type AccountMention = { last4: string; index: number; role: AccountRole; external: boolean }

/**
 * The account next to the debit verb is the one debited, even when it is
 * written first: "A/c XX1111 is debited … and credited to A/c XX2222".
 * Choosing the first account after the word "debited" swaps those two.
 */
function roleAt(text: string, index: number, end: number): AccountRole {
  const before = text.slice(Math.max(0, index - 64), index)
  const after = text.slice(end, end + 40)
  if (
    /\b(?:debited|withdrawn|sent|paid|transfer(?:red)?)\s+from\b(?:\s+[a-z]+){0,5}\s*$/i.test(
      before,
    )
  ) {
    return 'debit'
  }
  if (/\b(?:credited|refunded|deposited)\s+to\b(?:\s+[a-z]+){0,5}\s*$/i.test(before)) {
    return 'credit'
  }
  // "received … from your HDFC Bank A/c": the payee speaks, this account paid.
  if (/\b(?:received|paid|sent)\b[^\n]{0,40}\bfrom\s+your\b(?:\s+[a-z]+){0,4}\s*$/i.test(before))
    return 'debit'
  if (/\bpaid\s+(?:to|into)\b(?:\s+[a-z]+){0,5}\s*$/i.test(before)) return 'credit'
  if (/\bfrom\s*$/i.test(before)) return 'debit'
  if (/\bto\s*$/i.test(before)) return 'credit'
  if (/^\s*(?:is|was|has been|been)?\s*debited\b/i.test(after)) return 'debit'
  if (/^\s*(?:is|was|has been|been)?\s*credited\b/i.test(after)) return 'credit'
  if (/^\s*has\s+(?:a\s+)?credit\b(?!\s+(?:limit|card)\b)/i.test(after)) return 'credit'
  return 'unknown'
}

function accountMentions(text: string): AccountMention[] {
  // Up to two filler words so "credit card payment XX9999" still yields 9999.
  // A 9–12 digit run without a mask is a UPI reference, not an account.
  // A space in "** 31005" is still one mask. A hyphen joins 123-456***-001 only.
  const pattern =
    /\b(?:a\/c|ac|acct|account|creditcard|card)(?:\s*(?:no\.?|number))?(?:\s+(?![xX*\d])[a-z]+){0,2}\s*[.:-]?\s*((?:[xX*]{1,12}\s+)?[xX*\d]+(?:-[xX*\d]+)*)\b/gi
  const found: AccountMention[] = []
  for (const match of text.matchAll(pattern)) {
    const token = match[1]
    if (!token || match.index === undefined) continue
    const digits = /\d+$/.exec(token)?.[0] ?? ''
    // A masked XX321 is the bank showing only three digits. A bare 3-digit run is not an account.
    if (digits.length < 4 && (digits.length < 3 || !/[xX*]{2,}/.test(token))) continue
    if (digits.length > 8 && !/[xX*]/.test(token)) continue
    // Six or more digits and no mask is a card BIN or a phone, not an account tail.
    if (!/[xX*]/.test(token) && digits.length >= 6) continue
    const tokenAt = match.index + match[0].length - token.length
    // "98765 43210" is one phone number split by a space, not an account.
    if (
      !/[xX*]/.test(token) &&
      /^\s+\d{4,6}\b/.test(text.slice(tokenAt + token.length, tokenAt + token.length + 8))
    ) {
      continue
    }
    // XXXXX54321 and XX4321 are one account: keep the last four visible digits.
    const last4 = digits.slice(-4)
    if (found.some((item) => item.last4 === last4)) continue
    const end = match.index + match[0].length
    const before = text.slice(Math.max(0, match.index - 45), match.index)
    const external =
      /\b(?:sender|beneficiary|payee)\s*$/i.test(before) ||
      (/\bfrom\s+(?:[A-Z]+\s+)?$/i.test(before) && /\bcredited\b/i.test(text.slice(0, match.index)))
    found.push({ last4, index: match.index, role: roleAt(text, match.index, end), external })
  }
  // Some bank templates put the customer's bare mask immediately after the verb.
  const bare = /\b(credited|debited)\s+(?:to|from)\s+(?:your\s+)?([xX*]{2,}\d{3,4})\b/gi
  for (const match of text.matchAll(bare)) {
    const last4 = /\d+$/.exec(match[2]!)![0]
    if (!found.some((item) => item.last4 === last4))
      found.push({
        last4,
        index: match.index!,
        role: match[1]!.toLowerCase() === 'credited' ? 'credit' : 'debit',
        external: false,
      })
  }
  // "debited from HDFC Bank XX1001": the mask follows the bank name, not A/c.
  // One interior space or hyphen is still that mask ("XX 1234", "XXXX-1234").
  const bankMask = /\bbank\b(?:\s+(?![xX*\d])[a-z]+){0,2}\s+([xX*][xX*\d]*(?:[\s-][xX*\d]+)*)\b/gi
  for (const match of text.matchAll(bankMask)) {
    const token = match[1]
    if (!token || match.index === undefined || !/[xX*]/.test(token)) continue
    const digits = /\d+$/.exec(token)?.[0] ?? ''
    if (digits.length < 3 || digits.length > 8) continue
    if (digits.length < 4 && !/[xX*]{2,}/.test(token)) continue
    const last4 = digits.slice(-4)
    if (found.some((item) => item.last4 === last4)) continue
    const tokenAt = match.index + match[0].length - token.length
    const end = tokenAt + token.length
    const before = text.slice(Math.max(0, tokenAt - 45), tokenAt)
    const external =
      /\b(?:sender|beneficiary|payee)\s*$/i.test(before) ||
      (/\bfrom\s+(?:[A-Z]+\s+)?$/i.test(before) && /\bcredited\b/i.test(text.slice(0, tokenAt)))
    found.push({ last4, index: tokenAt, role: roleAt(text, tokenAt, end), external })
  }
  return found.sort((left, right) => left.index - right.index)
}

function accountsFor(
  text: string,
  direction: 'debit' | 'credit',
): { accountLast4: string | null; counterpartyLast4: string | null } {
  const mentions = accountMentions(text)
  const first = mentions[0]
  if (!first) return { accountLast4: null, counterpartyLast4: null }
  const primary =
    mentions.find((item) => !item.external && item.role === direction) ??
    mentions.find((item) => !item.external && item.role === 'unknown')
  if (!primary) return { accountLast4: null, counterpartyLast4: first.last4 }
  const other =
    mentions.find(
      (item) => item.last4 !== primary.last4 && item.role !== 'unknown' && item.role !== direction,
    ) ?? mentions.find((item) => item.last4 !== primary.last4)
  return { accountLast4: primary.last4, counterpartyLast4: other?.last4 ?? null }
}

function instrumentOf(text: string, cardPayment: boolean): TxInstrument {
  // Underscore is a word character, so SBM_UPI_<id> is still UPI.
  if (/(?:^|[^a-z0-9])upi(?:[^a-z0-9]|$)/i.test(text) || /@[a-z0-9]/i.test(text)) return 'upi'
  if (/\bimps\b/i.test(text)) return 'imps'
  if (/\bneft\b/i.test(text)) return 'neft'
  // POSISS is a card point-of-sale issuer slot, not a credit card.
  if (/\bposiss\b/i.test(text)) return 'card'
  if (!cardPayment && /\b(?:debit\s+|credit\s*)?card\b/i.test(text)) return 'card'
  return 'other'
}

/** Debit-card alerts stay on the bank account. Limit wording is a credit card. */
function isCreditCardAccount(text: string, cardPayment: boolean): boolean {
  if (/\bdebit\s+card\b/i.test(text)) return false
  if (cardPayment) return /\breceived\b/i.test(text) && !/\bdebited\b/i.test(text)
  if (/\bcredit\s*card\b/i.test(text)) return true
  // AmEx and SBI Card alerts name the card product, not the words "credit card".
  if (/\b(?:amex|sbi)\s+card\b/i.test(text)) return true
  if (/\b(?:avl|available)\s+(?:credit\s+)?(?:limit|lmt)\b/i.test(text)) return true
  if (/\bcredit\s+limit\b/i.test(text)) return true
  return false
}

/** "credit card", or a card product named without those words (SBI Card, AmEx). */
const CREDIT_CARD_NAME = String.raw`(?:credit\s+card|(?:amex|sbi)\s+card)`

function isCardPayment(text: string): boolean {
  if (/\bspent\b/i.test(text) && !/\bpayment\b/i.test(text)) return false
  if (new RegExp(String.raw`\b${CREDIT_CARD_NAME}\s+(?:bill\s+)?payment\b`, 'i').test(text))
    return true
  if (
    new RegExp(
      String.raw`\b(?:bill\s+)?payment\s+(?:of\s+(?:rs\.?|inr|₹)\s*[\d,]+(?:\.\d{1,2})?\s+)?(?:towards|against|for|to|on)\s+(?:your\s+)?(?:[a-z]+\s+){0,3}?${CREDIT_CARD_NAME}\b`,
      'i',
    ).test(text)
  ) {
    return true
  }
  return (
    /\b(?:payment\b[^\n]{0,90}\breceived|received\b[^\n]{0,50}\bpayment)\b/i.test(text) &&
    new RegExp(String.raw`\b(?:${CREDIT_CARD_NAME}|card\s+ending)\b`, 'i').test(text)
  )
}

function stripFuture(text: string): string {
  let next = text
  for (const pattern of FUTURE_DEBIT_PATTERNS) {
    next = next.replace(new RegExp(pattern.source, 'gi'), ' ')
  }
  return next
}

type BodyClass =
  | { kind: 'ignore'; reason: IgnoreReason }
  | { kind: 'review'; review: ReviewBody }
  | {
      kind: 'reversal'
      amountPaise: number | null
      upiRef: string | null
      accountLast4: string | null
      instrument: TxInstrument
      balanceAfterPaise: number | null
      creditCard: boolean
      direction: 'debit' | 'credit' | null
      merchant: string | null
    }
  | { kind: 'movement'; movement: Omit<SmsMovement, 'institution'> }

const EMPTY_REVIEW: ReviewBody = {
  amountPaise: null,
  direction: null,
  accountLast4: null,
  counterpartyLast4: null,
  merchant: null,
  instrument: null,
  upiRef: null,
  balanceAfterPaise: null,
  creditCard: false,
}

function movementFrom(
  text: string,
  direction: 'debit' | 'credit',
  amountPaise: number,
  amountIndex: number,
): Omit<SmsMovement, 'institution'> {
  const cardPayment = isCardPayment(text)
  const accounts = accountsFor(text, direction)
  return {
    eventType: cardPayment ? 'repayment' : /\brefund(?:ed)?\b/i.test(text) ? 'refund' : 'payment',
    direction,
    amountPaise,
    instrument: instrumentOf(text, cardPayment),
    accountLast4: accounts.accountLast4,
    counterpartyLast4: accounts.counterpartyLast4,
    balanceAfterPaise: balanceAfter(text),
    upiRef: upiRefOf(text),
    merchant: merchantAfter(text, amountIndex),
    selfTransfer: SELF_TRANSFER.test(text),
    cardPayment,
    creditCard: isCreditCardAccount(text, cardPayment),
  }
}

function reviewFromMovement(movement: Omit<SmsMovement, 'institution'>): ReviewBody {
  return {
    amountPaise: movement.amountPaise,
    direction: movement.direction,
    accountLast4: movement.accountLast4,
    counterpartyLast4: movement.counterpartyLast4,
    merchant: movement.merchant,
    instrument: movement.instrument,
    upiRef: movement.upiRef,
    balanceAfterPaise: movement.balanceAfterPaise,
    creditCard: movement.creditCard,
  }
}

/** Keep the words around an amount that is not safe to book. The figure above the cap is dropped. */
function reviewFromAmount(
  text: string,
  direction: 'debit' | 'credit' | null,
  amount: { paise: number; index: number } | null,
  keepAmount: boolean,
): ReviewBody {
  const accounts = direction
    ? accountsFor(text, direction)
    : {
        accountLast4: accountMentions(text)[0]?.last4 ?? null,
        counterpartyLast4: accountMentions(text)[1]?.last4 ?? null,
      }
  const cardPayment = isCardPayment(text)
  return {
    amountPaise: keepAmount && amount ? amount.paise : null,
    direction,
    accountLast4: accounts.accountLast4,
    counterpartyLast4: accounts.counterpartyLast4,
    merchant: amount ? merchantAfter(text, amount.index) : null,
    instrument: instrumentOf(text, cardPayment),
    upiRef: upiRefOf(text),
    balanceAfterPaise: balanceAfter(text),
    creditCard: isCreditCardAccount(text, cardPayment),
  }
}

function fromTemplate(text: string, family: string | null): BodyClass | null {
  const hit = matchSmsTemplate(text, family)
  if (!hit) return null
  const paise = rupeeTextToPaise(hit.amountRaw)
  if (paise == null) return null
  const located = { paise, index: hit.amountIndex }
  if (/^(?:[\d,]|\.\d)/.test(text.slice(hit.amountIndex + hit.amountRaw.length))) {
    return { kind: 'review', review: reviewFromAmount(text, hit.direction, located, false) }
  }
  if (paise > AMOUNT_CAP_PAISE) {
    return { kind: 'review', review: reviewFromAmount(text, hit.direction, located, false) }
  }
  const movement = movementFrom(text, hit.direction, paise, located.index)
  return {
    kind: 'movement',
    movement: {
      ...movement,
      templateId: hit.id,
      instrument:
        movement.instrument === 'other' && hit.instrument !== 'other'
          ? hit.instrument
          : movement.instrument,
    },
  }
}

/**
 * A maturity or renewal reminder is not money moving.
 * Proceeds that were credited, paid, transferred, or opened/renewed and then
 * credited still book. "FD matured, proceeds Rs X transferred to your a/c" is one.
 */
function isDepositMaturityNotice(text: string): boolean {
  // "opened/renewed … credited" is covered by credited. transferred keeps proceeds.
  if (/\b(?:credited|debited|deposited|withdrawn|paid|sent|received|transferred)\b/i.test(text)) {
    return false
  }
  if (!/\b(?:deposits?|fd|fixed\s+deposit|term\s+deposit)\b/i.test(text)) return false
  return /\b(?:is\s+maturing|has\s+matured|matured|matures?\s+on|maturity\s+date|to\s+renew)\b/i.test(
    text,
  )
}

/**
 * Extraction. Absolute vetoes, then this sender's templates, then the shared
 * debit and credit shapes, then whatever is left of the grammar.
 */
function classifyBody(body: string, family: string | null): BodyClass {
  const text = body.replace(/\u00a0/g, ' ').trim()
  if (!text) return { kind: 'ignore', reason: 'empty' }
  if (matchesAny(OTP_PATTERNS, text)) return { kind: 'ignore', reason: 'otp' }
  const returned =
    /\b(?:has been|have been|was|is)\s+(?:successfully\s+)?(?:reversed|refunded)\b|\b(?:refund(?:ed)?|reversed)\b.{0,40}\b(?:credited|processed)\b/i.test(
      text,
    )
  const futureReturn =
    /\b(?:will|would|shall)\s+(?:be\s+)?(?:credited|refunded|reversed|received)\b|\brefund\b.{0,30}\b(?:initiated|requested|in process)\b/i.exec(
      text,
    )
  if (futureReturn) {
    const completedPrefix = text.slice(0, futureReturn.index)
    // A later cashback/refund promise must not erase a completed payment.
    if (
      leftmostAmount(completedPrefix) &&
      /\b(?:debited|spent|withdrawn|sent|paid|credited|deposited|received)\b/i.test(completedPrefix)
    ) {
      return classifyBody(completedPrefix, family)
    }
    return { kind: 'ignore', reason: 'upcoming' }
  }
  if (!returned && matchesAny(FAILED_PATTERNS, text)) return { kind: 'ignore', reason: 'failed' }
  if (matchesAny(HARD_NOT_TRANSACTION_PATTERNS, text) || isDepositMaturityNotice(text))
    return { kind: 'ignore', reason: 'not_transaction' }
  if (matchesAny(COLLECT_PATTERNS, text)) return { kind: 'ignore', reason: 'upcoming' }
  if (matchesAny(CARD_BILL_PATTERNS, text)) return { kind: 'ignore', reason: 'card_bill' }

  // An outgoing bank confirmation names an external beneficiary being credited.
  // Its sender does not prove that beneficiary is another account of this customer.
  if (
    /\byour\s+(?:neft|rtgs|imps)\s+transaction\b/i.test(text) &&
    /\bcredited\s+to\s+(?!your\b)/i.test(text)
  ) {
    const review = reviewFromAmount(text, 'debit', leftmostAmount(text), true)
    return {
      kind: 'review',
      review: {
        ...review,
        accountLast4: null,
        counterpartyLast4: accountMentions(text)[0]?.last4 ?? null,
      },
    }
  }

  if (matchesAny(REVERSAL_PATTERNS, text)) {
    const amount = leftmostAmount(text)
    const creditCard = isCreditCardAccount(text, false)
    const credited = /\bcredited\b/i.test(text)
    const debited = /\b(?:debited|spent|withdrawn|deducted)\b/i.test(text)
    const failed = matchesAny(FAILED_PATTERNS, text)
    const direction =
      credited && !debited && !creditCard && !failed
        ? 'credit'
        : debited && !credited
          ? 'debit'
          : null
    return {
      kind: 'reversal',
      amountPaise: amount?.paise ?? null,
      upiRef: upiRefOf(text),
      // A debit reversal names the debited account first. Everything else is money back.
      accountLast4:
        direction === 'debit'
          ? (accountsFor(text, 'debit').accountLast4 ?? accountsFor(text, 'credit').accountLast4)
          : (accountsFor(text, 'credit').accountLast4 ?? accountsFor(text, 'debit').accountLast4),
      instrument: instrumentOf(text, false),
      balanceAfterPaise: balanceAfter(text),
      creditCard,
      direction,
      merchant: amount ? merchantAfter(text, amount.index) : null,
    }
  }

  const completed = stripFuture(text)
  const isDebit = matchesAny(DEBIT_VERBS, completed) || DR_AMOUNT.test(markerText(completed))
  if (!isDebit) {
    const upcoming = UPCOMING_PATTERNS.map((pattern) => pattern.exec(text)?.index).filter(
      (index): index is number => index !== undefined,
    )
    if (upcoming.length > 0) {
      // "Rs 500 credited … Cashback will be paid to your account" already arrived.
      const prefix = text.slice(0, Math.min(...upcoming))
      if (leftmostAmount(prefix) && /\b(?:credited|deposited)\b/i.test(prefix))
        return classifyBody(prefix, family)
      return { kind: 'ignore', reason: 'upcoming' }
    }
  }

  const templated = fromTemplate(text, family)
  if (templated) return templated

  const amount = leftmostAmount(text)
  // "paid to/into your a/c" is money arriving. "received … from your a/c" is the
  // payee talking, so the money left. A real "debited"/"credited" still wins:
  // Canara writes "DEBITED to your account".
  const paidIntoYours = new RegExp(String.raw`\bpaid\s+(?:to|into)\s+${YOUR_ACCOUNT}`, 'i').test(
    completed,
  )
  const receivedFromYours = new RegExp(
    String.raw`\breceived\b[\s\S]{0,80}?\bfrom\s+${YOUR_ACCOUNT}`,
    'i',
  ).test(completed)
  const strongDebit =
    /\b(?:debited|withdrawn|withdrawal|deducted)\b/i.test(completed) ||
    DR_AMOUNT.test(markerText(completed))
  const strongCredit = /\b(?:credited|deposited|refund(?:ed)?)\b/i.test(completed)
  const creditWord = matchesAny(CREDIT_PATTERNS, text)
  // A bare Cr marker is weak evidence. It never beats promo wording ("up to Rs 2 Cr … T&C apply").
  const creditMarker =
    !creditWord && CR_AMOUNT.test(markerText(text)) && !matchesAny(SOFT_PROMO_PATTERNS, text)
  const direction = returned
    ? 'credit'
    : paidIntoYours && !strongDebit
      ? 'credit'
      : receivedFromYours && !strongCredit
        ? 'debit'
        : isDebit
          ? 'debit'
          : creditWord || creditMarker
            ? 'credit'
            : null
  // A real debit or credit keeps its amount when the text also says "cashback".
  if (!direction && matchesAny(SOFT_PROMO_PATTERNS, text))
    return { kind: 'ignore', reason: 'not_transaction' }
  if (amount && amount.paise > AMOUNT_CAP_PAISE) {
    return { kind: 'review', review: reviewFromAmount(text, direction, amount, false) }
  }
  // "spent USD 25 … Limit Rs 8000": the INR figure is not this charge. Keep it for
  // the user without an amount rather than book or suggest the wrong one.
  const foreign = FOREIGN_CHARGE.exec(text)
  if (amount && foreign && foreign.index < amount.index && hasForeignCharge(text)) {
    return { kind: 'review', review: reviewFromAmount(text, direction, amount, false) }
  }

  if (direction === 'credit') {
    if (!amount) return foreignOrQuiet(text)
    return { kind: 'movement', movement: movementFrom(text, 'credit', amount.paise, amount.index) }
  }

  if (amount && direction === 'debit') {
    return { kind: 'movement', movement: movementFrom(text, 'debit', amount.paise, amount.index) }
  }

  if (amount) return { kind: 'review', review: reviewFromAmount(text, null, amount, true) }
  return foreignOrQuiet(text)
}

/** The review model cannot store a currency, so a foreign charge is not booked. */
const FOREIGN_CHARGE =
  /\b(?:usd|eur|gbp|aed)\s*[\d,]+(?:\.\d{1,2})?\b|\b[\d,]+(?:\.\d{1,2})?\s*(?:usd|eur|gbp|aed)\b/i

function hasForeignCharge(text: string): boolean {
  return (
    FOREIGN_CHARGE.test(text) &&
    /\b(?:spent|spend|debited|credited|charged|purchase|purchased|withdrawn|withdrawing|received|paid)\b/i.test(
      text,
    )
  )
}

function isBalanceReport(text: string): boolean {
  return (
    /\b(?:avl|avbl|available|updated|remaining|curr(?:ent)?)\.?\s*(?:available\s+|credit\s+)?(?:bal(?:ance)?|lmt|limit)\b/i.test(
      text,
    ) ||
    /\b(?:total\s+)?avail\.?\s*bal(?:ance)?\b/i.test(text) ||
    /\b(?:clr\.?\s+)?bal(?:ance)?\s*(?:is|:)\b/i.test(text) ||
    /\b(?:clr\.?\s+)?bal(?:ance)?\s+(?:(?:rs\.?|inr)\b|₹)/i.test(text) ||
    /\bbal(?:ance)?\b[^\n]{0,48}\bas\s+on\b/i.test(text) ||
    /\bcredit\s+limit\b/i.test(text) ||
    /\bbalance\s+is\b/i.test(text)
  )
}

function foreignOrQuiet(text: string): BodyClass {
  if (hasForeignCharge(text)) return { kind: 'ignore', reason: 'foreign_currency' }
  if (isBalanceReport(text)) return { kind: 'ignore', reason: 'balance_only' }
  return { kind: 'ignore', reason: 'not_financial' }
}

function asMovement(
  movement: Omit<SmsMovement, 'institution'>,
  institution: AccountIconKey | null,
): SmsParse {
  return {
    outcome: 'movement',
    eventType: movement.eventType,
    templateId: movement.templateId,
    direction: movement.direction,
    amountPaise: movement.amountPaise,
    instrument: movement.instrument,
    accountLast4: movement.accountLast4,
    counterpartyLast4: movement.counterpartyLast4,
    balanceAfterPaise: movement.balanceAfterPaise,
    upiRef: movement.upiRef,
    merchant: movement.merchant,
    selfTransfer: movement.selfTransfer,
    cardPayment: movement.cardPayment,
    creditCard: movement.creditCard,
    institution,
  }
}

/**
 * Bank senders can book. A missing sender can only ask for review.
 * Phone numbers and wallets never book: the first is phishing, the second
 * repeats the bank text for the same UPI payment.
 */
function asReview(institution: AccountIconKey | null, review: ReviewBody): SmsReview {
  return { outcome: 'review', institution, ...review }
}

function gate(trust: SenderTrust, institution: AccountIconKey | null, body: BodyClass): SmsParse {
  if (trust === 'untrusted') return { outcome: 'ignore', reason: 'untrusted_sender' }
  if (trust === 'commercial') return { outcome: 'ignore', reason: 'commercial_sender' }
  if (body.kind === 'ignore') return { outcome: 'ignore', reason: body.reason }
  if (body.kind === 'review') return asReview(institution, body.review)
  if (trust === 'absent') {
    if (body.kind === 'movement') return asReview(null, reviewFromMovement(body.movement))
    if (body.kind === 'reversal') {
      return asReview(null, {
        ...EMPTY_REVIEW,
        amountPaise: body.amountPaise,
        upiRef: body.upiRef,
        accountLast4: body.accountLast4,
        merchant: body.merchant,
        instrument: body.instrument,
        balanceAfterPaise: body.balanceAfterPaise,
        creditCard: body.creditCard,
        direction: body.direction,
      })
    }
    return asReview(null, EMPTY_REVIEW)
  }
  if (body.kind === 'reversal') {
    return {
      outcome: 'reversal',
      amountPaise: body.amountPaise,
      upiRef: body.upiRef,
      accountLast4: body.accountLast4,
      institution,
      instrument: body.instrument,
      balanceAfterPaise: body.balanceAfterPaise,
      creditCard: body.creditCard,
      direction: body.direction,
      merchant: body.merchant,
    }
  }
  return asMovement(body.movement, institution)
}

export function parseSms(input: ParseSmsInput, options?: ParseSmsOptions): SmsParse {
  const sender = classifySender(input.sender)
  const text = input.body.replace(/\u00a0/g, ' ').trim()
  if (!text) return { outcome: 'ignore', reason: 'empty' }
  const admission = admitSender(sender, options?.blockedSenderPrefixes ?? [])
  if (!admission.ok) return { outcome: 'ignore', reason: admission.reason }
  return gate(sender.trust, sender.iconKey, classifyBody(input.body, sender.family))
}
