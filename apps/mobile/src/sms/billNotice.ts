import { classifySender } from './sender'
import { rupeeTextToPaise } from './parseSms'
import { readWrittenDate } from './smsDate'

/**
 * What a bank says is coming: a card statement (total and minimum due, due date) or a
 * pre-debit notice for an autopay or e-mandate (amount and date). Parsed from texts the
 * ledger never books, and only used to show what a recurring bill will cost.
 */
export type BillNotice = {
  kind: 'card_bill' | 'upcoming'
  /** Card or account the bill is on, when the text names one. */
  last4: string | null
  /** Bank from the sender, e.g. `icici`. */
  institution: string | null
  /** Who an autopay pays ("towards NETFLIX"). */
  merchant: string | null
  /** Total due, or the amount to be debited. */
  amountPaise: number
  minDuePaise: number | null
  /** `YYYY-MM-DD`. */
  dueOn: string
  /** `YYYY-MM-DD` the text arrived. */
  receivedOn: string
}

const CUR = String.raw`(?<![a-z])(?:rs\.?|inr|₹)\s*[:.]?\s*(\d[\d,]*(?:\.\d{1,2})?)`
/** A labelled amount: the currency is optional (HSBC writes "Total due: 11014"), Axis adds "Dr." */
const AMT = String.raw`\s*(?:is|of)?\s*[:-]?\s*(?:(?<![a-z])(?:rs\.?|inr|₹)\s*[:.]?\s*)?(?:dr\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?![\d,]*\s*(?:points|units|%))`
const TOTAL_DUE: readonly RegExp[] = [
  new RegExp(String.raw`\btotal\s+(?:amount\s+|amt\.?\s+)?(?:due|payable)\b${AMT}`, 'i'),
  // ICICI "Total of Rs 42,557.20 or minimum of …", Axis "Total amt: INR Dr. 7398.37".
  new RegExp(String.raw`\btotal\s+(?:of|amt\.?\s*:)${AMT}`, 'i'),
  // Axis "statement of INR 46955 with due date …".
  new RegExp(String.raw`\bstatement\s+of\s+${CUR}`, 'i'),
]
const MIN_DUE: readonly RegExp[] = [
  new RegExp(String.raw`\bmin(?:imum|\.)?\s*(?:amount\s+|amt\.?\s+)?(?:due|payable)\b${AMT}`, 'i'),
  new RegExp(String.raw`\bminimum\s+of${AMT}`, 'i'),
]
const DUE_DATE_ANCHOR =
  /\b(?:(?:payment\s+)?due\s+(?:date|by|on)|pay(?:able)?\s+(?:by|before|on\s+or\s+before)|due\s+on\s+or\s+before)\b\s*(?:is|:|-|of)?\s*/gi
const DEBIT_NOTICE =
  /\b(?:will|would|shall|to)\s+be\s+(?:auto[- ]?)?(?:debited|deducted|charged|presented|executed|processed)\b|\bpre[- ]?debit\b|\bmandate\b[^.]{0,80}\b(?:will|scheduled|due)\b|\bscheduled\s+(?:for|on)\b[^.]{0,40}\b(?:debit|deduct)/i
/** Asks for money (a collect request), or money coming in: not a bill. */
const NOT_A_BILL =
  /\b(?:requested money|on approving|approve the request|credited|refund|cashback|reversed|application)\b/i
const DATE_ANCHOR = /\b(?:on|by|dated|date|dt)\b\s*(?::\s*)?/gi
const MONTH_WORD = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'
const DAY_MONTH = new RegExp(
  String.raw`^(\d{1,2})(?:st|nd|rd|th)?[-\s.]*(${MONTH_WORD})[a-z]*\b(?![-\s./]*\d)`,
  'i',
)
/** Card or account digits: "XX3306", "ending 2222", ICICI's "XX222", SBI Card's "XX44". */
const LAST4 =
  /\b(?:card|a\/c|ac|acct|account)\b\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?\s*)?:?\s*(?:[xX*•.]+\s*(\d{2,4})|(\d{3,4}))\b/i
const TOWARDS =
  /\b(?:towards|to|for)\s+([A-Za-z][A-Za-z0-9 .&'*-]{1,40}?)(?=\s+(?:for|via|on|with|from|by|under|will|is|has|using|towards|umn|umrn|ref|mandate|subscription|autopay)\b|\s*[.,;:(]|\s+(?:rs|inr|₹)|$)/i
const GENERIC_MERCHANT =
  /^(?:rs|inr|your|you|the|a|an|upi|mandate|autopay|account|a\/c|ac|be|debit|payment|bill|card|emi)\b/i

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function dayText(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`
}

function localDay(at: number): string {
  const date = new Date(at)
  return dayText(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

function daysApart(from: string, to: string): number {
  const [ay, am, ad] = from.split('-').map(Number) as [number, number, number]
  const [by, bm, bd] = to.split('-').map(Number) as [number, number, number]
  return (Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000
}

/** A date at the start of `rest`; a day and month with no year takes the next one on or after `received`. */
function dateAt(rest: string, received: string): string | null {
  const written = readWrittenDate(rest)
  if (written) return dayText(written.day.y, written.day.m, written.day.d)
  const short = DAY_MONTH.exec(rest)
  if (!short) return null
  const month = MONTH_WORD.split('|').indexOf(short[2]!.slice(0, 3).toLowerCase()) + 1
  const date = Number(short[1])
  const year = Number(received.slice(0, 4))
  for (const y of [year, year + 1]) {
    const probe = new Date(Date.UTC(y, month - 1, date))
    if (probe.getUTCMonth() !== month - 1) return null
    const text = dayText(y, month, date)
    if (daysApart(received, text) >= -7) return text
  }
  return null
}

/** The first date after one of `anchor`'s matches. */
function anchoredDate(text: string, anchor: RegExp, received: string): string | null {
  for (const hit of text.matchAll(new RegExp(anchor.source, 'gi'))) {
    const day = dateAt(text.slice(hit.index + hit[0].length), received)
    if (day) return day
  }
  return null
}

/** Due soon after the text: a week late at most (sent on the day) and two months ahead. */
function plausibleDue(received: string, due: string): boolean {
  const gap = daysApart(received, due)
  return gap >= -1 && gap <= 62
}

function amountOf(text: string, patterns: readonly RegExp[]): number | null {
  for (const pattern of patterns) {
    const raw = pattern.exec(text)?.[1]
    const paise = raw ? rupeeTextToPaise(raw) : null
    if (paise != null) return paise
  }
  return null
}

function merchantOf(text: string): string | null {
  for (const hit of text.matchAll(new RegExp(TOWARDS.source, 'gi'))) {
    const name = hit[1]!.trim().replace(/[.\s-]+$/, '')
    if (name.length < 2 || GENERIC_MERCHANT.test(name) || /^\d/.test(name)) continue
    return name
  }
  return null
}

/**
 * Read a statement or pre-debit text. Null unless it names an amount and a due date that
 * makes sense for when it arrived.
 */
export function parseBillNotice(input: {
  sender: string
  body: string
  receivedAt: number
}): BillNotice | null {
  const text = input.body.replace(/ /g, ' ').replace(/\s+/g, ' ').trim()
  if (!text || NOT_A_BILL.test(text)) return null
  const received = localDay(input.receivedAt)
  const institution = classifySender(input.sender).iconKey ?? null
  const digits = LAST4.exec(text)
  const last4 = digits?.[1] ?? digits?.[2] ?? null

  const total = amountOf(text, TOTAL_DUE)
  if (total != null) {
    const dueOn = anchoredDate(text, DUE_DATE_ANCHOR, received)
    if (!dueOn || !plausibleDue(received, dueOn)) return null
    const min = amountOf(text, MIN_DUE)
    return {
      kind: 'card_bill',
      last4,
      institution,
      merchant: null,
      amountPaise: total,
      minDuePaise: min != null && min <= total ? min : null,
      dueOn,
      receivedOn: received,
    }
  }

  if (!DEBIT_NOTICE.test(text)) return null
  const amount = amountOf(text, [new RegExp(CUR, 'i')])
  if (amount == null) return null
  const dueOn = anchoredDate(text, DATE_ANCHOR, received)
  if (!dueOn || !plausibleDue(received, dueOn)) return null
  return {
    kind: 'upcoming',
    last4,
    institution,
    merchant: merchantOf(text),
    amountPaise: amount,
    minDuePaise: null,
    dueOn,
    receivedOn: received,
  }
}
