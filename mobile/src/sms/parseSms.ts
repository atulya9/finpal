import type { AccountIconKey, TxInstrument } from '../db/types'
import { admitSender } from './admit'
import { classifySender, type SenderTrust } from './sender'
import { matchSmsTemplate } from './templates'

/**
 * Read one SMS into a movement, a reversal, a review, or a drop.
 * Money is integer paise. The clock stays outside: the inbox timestamp is the
 * transaction time, not a date parsed out of the text.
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
]

const FAILED_PATTERNS: readonly RegExp[] = [
  /\b(?:declined|failed|unsuccessful)\b/i,
  /\b(?:returned unpaid|dishonou?red|bounced)\b/i,
]

/** Summaries and maturity notices. These stay above templates and shared shapes. */
const HARD_NOT_TRANSACTION_PATTERNS: readonly RegExp[] = [
  /\b(?:matures on|maturity date)\b/i,
  /\bspent\b[^\n]{0,80}\b(?:this|last|past|previous)\s+(?:month|week|year)\b/i,
  /\bspend\s+(?:analysis|summary|report|insights)\b/i,
  /\bin the (?:last|past)\s+\d+\s+days\b/i,
  // ICICI: "You have carried out 4 transactions worth Rs 243 using your UPI Lite Wallet/s".
  // A wallet top-up ("UPI LITE is enabled … successful top-up") is a different text.
  /\bcarried out\s+\d+\s+transactions?\s+worth\b[^\n]{0,80}\bupi\s+lite\b/i,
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
  /\bstatement\b/i,
  /\b(?:total|min(?:imum)?)\s+(?:amount\s+)?due\b/i,
  /\bbill\s+(?:has been\s+)?generated\b/i,
  /\bmin(?:imum)?\s+amt\b/i,
]

const REVERSAL_PATTERNS: readonly RegExp[] = [/\brevers(?:ed|al)\b/i]

const FUTURE_DEBIT_PATTERNS: readonly RegExp[] = [
  /\b(?:will|would|shall)\s+be\s+(?:debited|deducted|auto[- ]?debited|charged)\b/i,
  /\b(?:will|would|shall)\s+(?:be\s+)?(?:auto[- ]?debit|debit|deduct)\b/i,
]

const UPCOMING_PATTERNS: readonly RegExp[] = [
  ...FUTURE_DEBIT_PATTERNS,
  /\b(?:reminder|due on|is due|scheduled for)\b/i,
]

const CREDIT_PATTERNS: readonly RegExp[] = [
  /\bcredited\b/i,
  /\bdeposited\b/i,
  // SBI: "has credit of Rs 100", sometimes with a reference before "of".
  // "credit limit" and "credit card" are not incoming money.
  /\bhas\s+(?:a\s+)?credit\b(?!\s+(?:limit|card)\b)(?:\s+\S+){0,8}?\s+of\s+(?:rs\.?|inr|₹)/i,
  /\brefund(?:ed)?\b/i,
  /\breceived\b/i,
]

const DEBIT_VERBS: readonly RegExp[] = [
  /\bdebited\b/i,
  /\bwithdrawn\b/i,
  /\bwithdrawal\b/i,
  /\bdeducted\b/i,
  /\bdebit\s+by\s+transfer\b/i,
  /(?:rs\.?|inr|₹)\s?[\d,]+(?:\.\d{1,2})?\s+(?:\w+\s+){0,3}(?:spent|paid)\b/i,
  /\b(?:sent|paid)\s+(?:rs\.?|inr|₹)/i,
  /\b(?:has been|was)\s+used\s+for\s+an?\s+(?:transaction|purchase)\s+of\s+(?:rs\.?|inr|₹)/i,
  /\bused\s+at\b.{0,80}\bfor\s+(?:rs|inr|₹)\b/i,
  /\bdebit\s+card\b.{0,60}\bdone\s+at\b/i,
]

const BALANCE_CLAUSE_PATTERNS: readonly RegExp[] = [
  /\b(?:avl|avbl|available|total|updated|remaining)\.?\s*(?:available\s+|credit\s+)?(?:bal(?:ance)?|lmt|limit)\b[^\d\n]{0,40}(?:(?:rs|inr|₹)\.?\s*[:.]?\s*)?[\d,]+(?:\.\d{1,2})?/gi,
  /\b(?:balance|credit\s+limit)\s*(?:is|of|:)\s*(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
  /\boutstanding\b[^\d\n]{0,20}(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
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

function balanceAfter(text: string): number | null {
  const match =
    /\b(?:avl|avbl|available|updated)\.?\s*(?:available\s+)?bal(?:ance)?\b[^\d\n]{0,40}(?:(?:rs|inr|₹)\.?\s*[:.]?\s*)?([\d,]+(?:\.\d{1,2})?)/i.exec(
      text,
    )
  if (!match?.[1]) return null
  return rupeeTextToPaise(match[1])
}

function upiRefOf(text: string): string | null {
  const patterns = [
    /\bupi\s*(?:ref(?:erence)?|txn|id)?\.?\s*(?:no|number)?\.?\s*:?\s*([A-Z]{0,5}\d{9,16})\b/i,
    /\bref(?:erence)?[.\s:-]*(?:no|number)?[.\s:-]*([A-Z]{0,5}\d{9,16})\b/i,
    /\butr\.?\s*(?:no|number)?\.?\s*:?\s*([A-Z]{0,5}\d{9,16})\b/i,
    /\b(?:rrn|utr|ref(?:erence)?(?:\s+(?:no|number))?)\s*[.:-]?\s*([A-Z0-9]{9,35})\b/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match?.[1] && /\d/.test(match[1])) return match[1].toUpperCase()
  }
  return null
}

const MERCHANT_ABBREVIATION = /^(?:pvt|ltd|llc|llp|inc|co|corp|plc)$/i

/**
 * Keep dotted legal suffixes (`Pvt. Ltd.`) and cut a later sentence.
 * A VPA stays whole when it is the payee. Dots inside that handle are not
 * sentence breaks. A bank contact email later in the same text is not a VPA.
 */
function cleanMerchant(raw: string): string | null {
  let text = raw.trim()
  const packed = /^upi\/(?:p2[amp]|p2p)\/\d+\/([a-z0-9 .&'@_-]+)/i.exec(text)
  if (packed?.[1]) text = packed[1]
  text = text.replace(/\b(?:standing instruction|txn|transaction)\b.*$/i, '')
  text = text.replace(/\s+(?:queries?\s*:|write to\b|for queries\b|for assistance\b).*$/i, '')
  text = withoutContactEmails(text)
  const vpa = leadingVpa(text)
  text =
    vpa ??
    stripSentenceTail(text)
      .replace(/[\s,;:-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  if (text.length < 2 || /^\d+$/.test(text)) return null
  if (!vpa && /\b(?:a\/c|acct|account|card)\b/i.test(text)) return null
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

function merchantAfter(text: string, amountIndex: number): string | null {
  const slotted = merchantFromBankSlots(text)
  if (slotted) return slotted
  const namedBeforeAmount =
    /\b(?:used\s+)?at\s+([a-z0-9][a-z0-9 .&'-]{1,60}?)\s+for\s+(?:rs|inr|₹)\b/i.exec(text)
  if (namedBeforeAmount?.[1]) {
    const cleaned = acceptMerchant(namedBeforeAmount[1])
    if (cleaned) return cleaned
  }
  const slice = text.slice(amountIndex)
  const stop = String.raw`\s+(?:on|dated|ref|refno|upi|avl|available)\b|\s+for\s+(?:rs|inr|₹)\b|[;\n]`
  const patterns = [
    /\b(?:to|towards)\s+(?:vpa\s+)?([a-z0-9][a-z0-9._-]*@[a-z][a-z0-9.]*)/i,
    new RegExp(String.raw`\binfo\b\s*[:\-]\s*([\s\S]+?)(?=${stop}|$)`, 'i'),
    new RegExp(String.raw`\b(?:at|to|towards)\s+([a-z0-9][\s\S]{0,120}?)(?=${stop}|$)`, 'i'),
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
  return merchantBeforeLimit(text)
}

/**
 * ICICI writes the payee in a fixed slot, not after "at" or "to".
 * UPI: "on 12-Oct-25; SWIGGY credited."
 * Card: "on 19-Oct-25 on BIG BAZAAR. Avl Limit"
 */
function merchantFromBankSlots(text: string): string | null {
  const patterns = [
    /;\s*([^\n;]{2,80}?)\s+credited\b/i,
    /\bon\s+\d{1,2}[-/][A-Za-z0-9]{2,9}[-/]\d{2,4}\s+on\s+([^.\n;]{2,60}?)\s*(?:\.|\n|\bavl\b)/i,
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
  return cleaned
}

function isMerchantFooter(value: string): boolean {
  const text = value.trim()
  if (/^(?:report|call|you|not|dispute|fraud|block|sms)$/i.test(text)) return true
  return /\b(?:if not you|not you|dispute|sms block|report fraud|to report)\b/i.test(text)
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
  const pattern =
    /\b(?:a\/c|ac|acct|account|creditcard|card)(?:\s*(?:no\.?|number))?(?:\s+(?![xX*\d])[a-z]+){0,2}\s*[.:*-]?\s*([xX*\d]+(?:-[xX*\d]+)*)\b/gi
  const found: AccountMention[] = []
  for (const match of text.matchAll(pattern)) {
    const token = match[1]
    if (!token || match.index === undefined) continue
    const digits = /\d+$/.exec(token)?.[0] ?? ''
    // A masked XX321 is the bank showing only three digits. A bare 3-digit run is not an account.
    if (digits.length < 4 && (digits.length < 3 || !/[xX*]{2,}/.test(token))) continue
    if (digits.length > 8 && !/[xX*]/.test(token)) continue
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
  if (/\bupi\b/i.test(text) || /@[a-z0-9]/i.test(text)) return 'upi'
  if (/\bimps\b/i.test(text)) return 'imps'
  if (/\bneft\b/i.test(text)) return 'neft'
  if (!cardPayment && /\b(?:debit\s+|credit\s*)?card\b/i.test(text)) return 'card'
  return 'other'
}

/** Debit-card alerts stay on the bank account. Limit wording is a credit card. */
function isCreditCardAccount(text: string, cardPayment: boolean): boolean {
  if (/\bdebit\s+card\b/i.test(text)) return false
  if (cardPayment) return /\breceived\b/i.test(text) && !/\bdebited\b/i.test(text)
  if (/\bcredit\s*card\b/i.test(text)) return true
  if (/\b(?:avl|available)\s+(?:credit\s+)?(?:limit|lmt)\b/i.test(text)) return true
  if (/\bcredit\s+limit\b/i.test(text)) return true
  return false
}

function isCardPayment(text: string): boolean {
  if (/\bspent\b/i.test(text) && !/\bpayment\b/i.test(text)) return false
  if (/\bcredit\s+card\s+(?:bill\s+)?payment\b/i.test(text)) return true
  if (
    /\b(?:bill\s+)?payment\s+(?:towards|against|for|to)\s+(?:your\s+)?credit\s+card\b/i.test(text)
  ) {
    return true
  }
  return (
    /\b(?:payment\b[^\n]{0,90}\breceived|received\b[^\n]{0,50}\bpayment)\b/i.test(text) &&
    /\b(?:credit\s+card|card\s+ending)\b/i.test(text)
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
  if (matchesAny(HARD_NOT_TRANSACTION_PATTERNS, text))
    return { kind: 'ignore', reason: 'not_transaction' }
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
    return {
      kind: 'reversal',
      amountPaise: amount?.paise ?? null,
      upiRef: upiRefOf(text),
      accountLast4:
        accountsFor(text, 'credit').accountLast4 ?? accountsFor(text, 'debit').accountLast4,
      instrument: instrumentOf(text, false),
    }
  }

  const completed = stripFuture(text)
  const isDebit = matchesAny(DEBIT_VERBS, completed)
  if (!isDebit && matchesAny(UPCOMING_PATTERNS, text)) return { kind: 'ignore', reason: 'upcoming' }

  const templated = fromTemplate(text, family)
  if (templated) return templated

  const amount = leftmostAmount(text)
  const direction = returned
    ? 'credit'
    : isDebit
      ? 'debit'
      : matchesAny(CREDIT_PATTERNS, text)
        ? 'credit'
        : null
  // A real debit or credit keeps its amount when the text also says "cashback".
  if (!direction && matchesAny(SOFT_PROMO_PATTERNS, text))
    return { kind: 'ignore', reason: 'not_transaction' }
  if (amount && amount.paise > AMOUNT_CAP_PAISE) {
    return { kind: 'review', review: reviewFromAmount(text, direction, amount, false) }
  }

  if (direction === 'credit') {
    if (!amount) return { kind: 'ignore', reason: 'not_financial' }
    return { kind: 'movement', movement: movementFrom(text, 'credit', amount.paise, amount.index) }
  }

  if (amount && direction === 'debit') {
    return { kind: 'movement', movement: movementFrom(text, 'debit', amount.paise, amount.index) }
  }

  if (amount) return { kind: 'review', review: reviewFromAmount(text, null, amount, true) }
  if (
    /\b(?:avl|available)\s*(?:bal|balance|limit)\b|\bbalance\s+is\b|\bcredit\s+limit\b/i.test(text)
  ) {
    return { kind: 'ignore', reason: 'balance_only' }
  }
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
