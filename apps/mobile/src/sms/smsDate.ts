/** How many calendar days back a written date may sit and still be trusted. */
export const SMS_DATE_MAX_AGE_DAYS = 30

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_WORD =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'

/** The word that introduces a date: `on`, `dated`, `dt`, `dt:`, `date`, `date:`. */
const ANCHOR = /(?<![A-Za-z0-9])(on|dated|dt|date)(?![A-Za-z0-9])(?:\s*:\s*|\s+)/gi

/** A trailing `(?![\d:])` keeps `05 Mar 10:30` from reading 10 as a year. */
const NAMED_MONTH = new RegExp(
  `^(\\d{1,2})[-\\s./]*(${MONTH_WORD})(?![a-z])[-\\s,./]*(\\d{4}|\\d{2})(?![\\d:])`,
  'i',
)
const NUMERIC = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)(?![-/.]\d)/
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)(?![-/.]\d)/

/**
 * Text up to and including the anchor that names another kind of date: a due
 * date, a statement, an expiry, or a promise about the future.
 */
const OTHER_DATE_BEFORE =
  /(?:\b(?:as|due|bill|statement|by|before|from|expiry|expires?|maturity|matures?|validity|valid\s+(?:till|upto|up\s+to|until))\s+(?:on|of|dated|dt|date)|\bdue\s+date|\b(?:next|will|scheduled|upcoming|renew\w*)(?:\s+[\w-]+){0,2}\s+(?:on|dated|dt|date)|\b(?:valid\s+(?:till|upto|up\s+to|until)|validity|expiry|expires?|maturity|matures?)\s+date)\W*$/i
const REFUND_WORDS = /\b(?:refund\w*|revers\w*|chargeback)\b/i
const MANDATE_WORDS = /\b(?:auto[- ]?debit|auto[- ]?pay|mandate|standing\s+instruction)\b/i
const FUTURE_WORDS = /\b(?:will|shall|scheduled|upcoming|to\s+be|due)\b/i

export type WrittenDay = { y: number; m: number; d: number }
type Day = WrittenDay

function validDay(y: number, m: number, d: number): Day | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const probe = new Date(Date.UTC(y, m - 1, d))
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d)
    return null
  return { y, m, d }
}

function fullYear(text: string): number {
  const n = Number(text)
  return text.length === 2 ? 2000 + n : n
}

/** A date at the start of `rest` (ISO, 05-Mar-26, 05/03/2026), or null. */
export function readWrittenDate(rest: string): { day: Day; length: number } | null {
  return readDate(rest)
}

function readDate(rest: string): { day: Day; length: number } | null {
  const iso = ISO.exec(rest)
  if (iso) {
    const day = validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]))
    return day ? { day, length: iso[0].length } : null
  }
  const named = NAMED_MONTH.exec(rest)
  if (named) {
    const month = MONTHS.indexOf(named[2]!.slice(0, 3).toLowerCase()) + 1
    const day = validDay(fullYear(named[3]!), month, Number(named[1]))
    return day ? { day, length: named[0].length } : null
  }
  const numeric = NUMERIC.exec(rest)
  if (numeric) {
    const day = validDay(fullYear(numeric[4]!), Number(numeric[3]), Number(numeric[1]))
    return day ? { day, length: numeric[0].length } : null
  }
  return null
}

/** `HH:MM[:SS] [am|pm]` shortly after the date, or null when absent or invalid. */
function readClock(rest: string): { h: number; mi: number; s: number } | null {
  const hit =
    /^[^0-9.;\n]{0,20}?(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([ap])\.?m\b\.?)?(?![\d:])/i.exec(rest)
  if (!hit) return null
  let h = Number(hit[1])
  const mi = Number(hit[2])
  const s = hit[3] ? Number(hit[3]) : 0
  const meridiem = hit[4]?.toLowerCase()
  if (mi > 59 || s > 59) return null
  if (meridiem) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (meridiem === 'p' ? 12 : 0)
  } else if (h > 23) return null
  return { h, mi, s }
}

function futureMandate(before: string): boolean {
  const tail = before.slice(-100)
  return MANDATE_WORDS.test(tail) && FUTURE_WORDS.test(tail)
}

/** Local calendar day number, built in UTC so no day is ever 23 or 25 hours long. */
function dayNumber(y: number, m: number, d: number): number {
  return Date.UTC(y, m, d) / 86_400_000
}

/**
 * The transaction time written in a bank text, or null to keep the arrival
 * time. Only an anchored date (`on`, `dated`, `dt`, `date`) in the past, within
 * `SMS_DATE_MAX_AGE_DAYS`, and not a due, statement, or expiry date qualifies.
 * Local time zone. Without a written clock time, the arrival clock is used.
 */
export function smsTransactionAt(body: string, receivedAt: number): number | null {
  if (!Number.isFinite(receivedAt) || receivedAt <= 0) return null
  // The date in a refund is usually the purchase; the money moved when the text came.
  if (REFUND_WORDS.test(body)) return null
  const arrival = new Date(receivedAt)
  const today = dayNumber(arrival.getFullYear(), arrival.getMonth(), arrival.getDate())
  for (const anchor of body.matchAll(ANCHOR)) {
    const start = anchor.index + anchor[0].length
    const head = body.slice(0, start)
    if (OTHER_DATE_BEFORE.test(head) || futureMandate(head)) continue
    const written = readDate(body.slice(start))
    if (!written) continue
    const { y, m, d } = written.day
    const age = today - dayNumber(y, m - 1, d)
    // The transaction is today: a later date in the text is about something else.
    if (age === 0) return null
    if (age < 0 || age > SMS_DATE_MAX_AGE_DAYS) continue
    const clock = readClock(body.slice(start + written.length, start + written.length + 40))
    const at = clock
      ? new Date(y, m - 1, d, clock.h, clock.mi, clock.s, 0)
      : new Date(
          y,
          m - 1,
          d,
          arrival.getHours(),
          arrival.getMinutes(),
          arrival.getSeconds(),
          arrival.getMilliseconds(),
        )
    return at.getTime()
  }
  return null
}
