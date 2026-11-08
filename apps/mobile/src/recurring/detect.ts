import type { TxPurpose } from '../types'
import { addDays, daysBetween, daysInMonth, makeDay, splitDay } from './schedule'
import type { CycleTxn, Day, RecurringSeries, SeriesRole } from './types'

/** A ledger row as the detector sees it: the matcher's fields plus what a suggestion shows. */
export type DetectTxn = CycleTxn & {
  /** Title Activity shows: note, else merchant name. */
  label: string
  kind: TxPurpose
  categoryId: string | null
}

export type SeriesSuggestion = {
  /** Group identity: the merchant key, or `name:` and the normalised label. */
  key: string
  name: string
  merchantKey: string | null
  kind: TxPurpose
  categoryId: string | null
  /** SIPs and other investments are suggested as investments, not bills. */
  role: SeriesRole
  cadence: 'month'
  every: 1
  /** Latest due day on the detected day of month: the series anchor. */
  startsOn: Day
  /** Fixed only when the last payments were the same amount. */
  amountPaise: number | null
  /** Months with a payment on the detected day. */
  hits: number
  lastPaidOn: Day
}

/** How far a payment may sit from the usual day of the month and still count. */
const SLACK_DAYS = 3
/** Fewest months with a payment on the usual day. */
const MIN_HITS = 3
/** Share of months between the first and last hit that must have one. */
const MIN_COVERAGE = 0.75
/** A suggestion must still be live: paid within two months (one missed month allowed). */
const MAX_SILENCE = 62
/** Same amount means within this share of each other (rounding, small fees). */
const SAME_AMOUNT = 0.02
const LOOKBACK_DAYS = 400

/**
 * Who an investment is paid to: the clearing corporation behind Zerodha Coin and other MF
 * platforms, fund houses and brokers, NPS, PPF, RD. A word in the payee or note is enough.
 */
const INVESTMENT_WORDS =
  /\b(?:sip|mutual\s*funds?|mf|amc|indian\s+clearing|iccl|nse\s+clearing|bse\s+(?:star|ltd|limited)|zerodha|groww|kuvera|coin|upstox|paytm\s+money|smallcase|cams|kfin\w*|nps|ppf|recurring\s+deposit|rd\s+instal\w*|sukanya)\b/i

/** Investment when the payee or note says so. */
export function investmentRole(texts: readonly string[]): SeriesRole {
  return texts.some((text) => INVESTMENT_WORDS.test(text)) ? 'investment' : 'bill'
}

const GENERIC_LABELS = new Set(['', 'spend', 'transfer', 'income', 'payment', 'debit', 'upi'])

function normalized(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

function groupKey(txn: DetectTxn): string | null {
  if (txn.merchantKey) return txn.merchantKey
  const name = normalized(txn.label || txn.note)
  return GENERIC_LABELS.has(name) ? null : `name:${name}`
}

function titleCase(text: string): string {
  return text
    .toLocaleLowerCase()
    .replace(/(^|[\s/&-])(\p{L})/gu, (_m, gap: string, ch: string) => gap + ch.toLocaleUpperCase())
}

/** Bank text as a name: mandate references dropped, SHOUTING made title case. */
function cleanLabel(label: string): string {
  const trimmed = label.replace(/\s+UMRN.*$/i, '').trim()
  return trimmed === trimmed.toLocaleUpperCase() && /\p{L}{4}/u.test(trimmed)
    ? titleCase(trimmed)
    : trimmed
}

/** A readable name: the most common real label, else one made from the merchant key. */
function suggestionName(key: string, rows: readonly DetectTxn[]): string {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const label = cleanLabel(row.label || row.note)
    if (GENERIC_LABELS.has(normalized(label))) continue
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (best) return best
  if (key.startsWith('unnamed:')) {
    const [, bank, last4] = key.split(':')
    return last4 && last4 !== '-' ? `${bank} ••${last4}` : (bank ?? 'Payment')
  }
  if (key.startsWith('raw:')) return cleanLabel(key.slice(4))
  if (key.startsWith('merchant:')) return titleCase(key.slice(9))
  return titleCase(key.replace(/^name:/, ''))
}

/** Distance from `date` to the usual day, counting month ends as equal (30th ≈ 31st ≈ 28 Feb). */
function dayGap(day: Day, usual: number): number {
  const { year, month, date } = splitDay(day)
  const target = Math.min(usual, daysInMonth(year, month))
  const direct = Math.abs(date - target)
  // Wrap across the month boundary: the 30th and the 1st are two days apart.
  const wrap = daysInMonth(year, month) - Math.max(date, target) + Math.min(date, target)
  return Math.min(direct, wrap)
}

function monthIndex(day: Day): number {
  const { year, month } = splitDay(day)
  return year * 12 + month
}

type Fit = {
  usual: number
  hitRows: DetectTxn[]
  months: Set<number>
  noise: number
  /** Total days off the usual day: breaks ties toward the middle of the payments. */
  spread: number
}

/** The day of month most payments fall on, with the rows that fit it. */
function fitMonthly(rows: readonly DetectTxn[]): Fit | null {
  let best: Fit | null = null
  for (let usual = 1; usual <= 31; usual += 1) {
    const hitRows: DetectTxn[] = []
    const months = new Set<number>()
    let spread = 0
    for (const row of rows) {
      const gap = dayGap(row.day, usual)
      if (gap > SLACK_DAYS) continue
      hitRows.push(row)
      months.add(monthIndex(row.day))
      spread += gap
    }
    const fit = { usual, hitRows, months, noise: rows.length - hitRows.length, spread }
    if (
      !best ||
      fit.months.size > best.months.size ||
      (fit.months.size === best.months.size &&
        (fit.noise < best.noise || (fit.noise === best.noise && fit.spread < best.spread)))
    ) {
      best = fit
    }
  }
  return best
}

function sameAmount(amounts: readonly number[]): boolean {
  const max = Math.max(...amounts)
  const min = Math.min(...amounts)
  return max > 0 && (max - min) / max <= SAME_AMOUNT
}

/**
 * Monthly bills hiding in the ledger: the same merchant paid on about the same day of the
 * month, at least three months running (one gap allowed per four), and paid recently.
 * Groups with many other payments (food delivery, groceries) are left out, as are groups
 * already tracked, paused, ended or dismissed.
 */
export function detectRecurring(
  txns: readonly DetectTxn[],
  existing: readonly RecurringSeries[],
  today: Day,
): SeriesSuggestion[] {
  const since = addDays(today, -LOOKBACK_DAYS)
  const knownKeys = new Set(existing.map((s) => s.merchantKey).filter((k): k is string => !!k))
  const knownNames = new Set(existing.map((s) => normalized(s.name)))
  const groups = new Map<string, DetectTxn[]>()
  for (const txn of txns) {
    if (!txn.counts || txn.direction !== 'debit' || txn.day < since || txn.day > today) continue
    const key = groupKey(txn)
    if (!key) continue
    const list = groups.get(key)
    if (list) list.push(txn)
    else groups.set(key, [txn])
  }

  const out: SeriesSuggestion[] = []
  for (const [key, rows] of groups) {
    if (knownKeys.has(key) || knownNames.has(key.replace(/^name:/, ''))) continue
    const fit = fitMonthly(rows)
    if (!fit || fit.months.size < MIN_HITS) continue
    const indexes = [...fit.months].sort((a, b) => a - b)
    const span = indexes[indexes.length - 1]! - indexes[0]! + 1
    if (fit.months.size / span < MIN_COVERAGE) continue
    // A bill is paid once a month (twice when split), with few payments on other days:
    // a shop paid now and then, or several transfers a month, is not a bill.
    if (fit.noise * 2 > fit.months.size) continue
    if (fit.hitRows.length > fit.months.size * 2) continue
    const sorted = [...fit.hitRows].sort((a, b) => a.day.localeCompare(b.day))
    const last = sorted[sorted.length - 1]!
    if (daysBetween(last.day, today) > MAX_SILENCE) continue

    // One amount per month (split payments add up), newest last.
    const perMonth = new Map<number, number>()
    for (const row of sorted) {
      const index = monthIndex(row.day)
      perMonth.set(index, (perMonth.get(index) ?? 0) + row.amountPaise)
    }
    const recent = [...perMonth.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, paise]) => paise)
      .slice(-3)
    const fixed = recent.length >= MIN_HITS && sameAmount(recent)

    const { year, month } = splitDay(last.day)
    const anchor = makeDay(year, month, Math.min(fit.usual, daysInMonth(year, month)))
    const name = suggestionName(key, rows)
    if (knownNames.has(normalized(name))) continue
    out.push({
      key,
      name,
      merchantKey: key.startsWith('name:') ? null : key,
      kind: last.kind === 'transfer' ? 'transfer' : 'spend',
      categoryId: last.categoryId,
      role: investmentRole([name, key, ...rows.slice(-3).map((row) => row.label)]),
      cadence: 'month',
      every: 1,
      startsOn: anchor,
      amountPaise: fixed ? recent[recent.length - 1]! : null,
      hits: fit.months.size,
      lastPaidOn: last.day,
    })
  }
  // Two groups can read the same (a card's debit and credit keys): keep the stronger one.
  const seen = new Set<string>()
  return out
    .sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name))
    .filter((item) => {
      const name = normalized(item.name)
      if (seen.has(name)) return false
      seen.add(name)
      return true
    })
}
