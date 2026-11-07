import type { TxDirection, TxKind, TxOrigin } from '../db/types'
import { formatPaiseAsInr } from '../format'
import { darkColors, lightColors } from '../theme'
import { countsAsIncome, countsAsSpend, countsAsTransfer } from '../txnKind'
import type { SummaryCadence } from './prefs'
import type { TimeWindow } from './schedule'

export type SummaryTxn = {
  origin: TxOrigin
  amountPaise: number
  kind: TxKind
  direction: TxDirection
  ignored: boolean
  confirmed: boolean
  receivedAt: string
}

export type SummaryTotals = {
  spendPaise: number
  incomePaise: number
  reviewCount: number
  transferCount: number
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function inWindow(iso: string, window: TimeWindow): boolean {
  const at = Date.parse(iso)
  return Number.isFinite(at) && at >= window.from.getTime() && at < window.to.getTime()
}

/**
 * Totals for parsed texts in the window.
 * Spend and income follow the ledger: confirmed, not ignored, and not a transfer.
 * Returns null when there is nothing to report, including a day of only ignored rows.
 */
export function summarizeWindow(
  rows: readonly SummaryTxn[],
  window: TimeWindow,
): SummaryTotals | null {
  let spendPaise = 0
  let incomePaise = 0
  let reviewCount = 0
  let transferCount = 0
  let any = false
  for (const row of rows) {
    if (row.origin !== 'sms' || !inWindow(row.receivedAt, window)) continue
    any = true
    if (!row.confirmed && !row.ignored) reviewCount += 1
    if (countsAsTransfer(row)) transferCount += 1
    if (countsAsSpend(row)) spendPaise += row.amountPaise
    if (countsAsIncome(row)) incomePaise += row.amountPaise
  }
  if (!any) return null
  if (spendPaise === 0 && incomePaise === 0 && reviewCount === 0 && transferCount === 0) return null
  return { spendPaise, incomePaise, reviewCount, transferCount }
}

function dayLabel(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`
}

function rangeLabel(window: TimeWindow): string {
  const end = new Date(window.to.getTime() - 1)
  const startText = dayLabel(window.from)
  const endText = dayLabel(end)
  if (startText === endText) return startText
  if (
    window.from.getMonth() === end.getMonth() &&
    window.from.getFullYear() === end.getFullYear()
  ) {
    return `${window.from.getDate()}–${end.getDate()} ${MONTHS[end.getMonth()]}`
  }
  return `${startText}–${endText}`
}

export type AmountSpan = { text: string; light: string; dark: string }

export function summaryNotification(
  cadence: SummaryCadence,
  window: TimeWindow,
  totals: SummaryTotals,
): { title: string; body: string; spans: AmountSpan[] } {
  const title =
    cadence === 'daily' ? 'Last 24 hours' : cadence === 'weekly' ? 'Last 7 days' : 'Last month'
  const bits = [rangeLabel(window)]
  const spans: AmountSpan[] = []
  if (totals.spendPaise > 0) {
    const text = `−${formatPaiseAsInr(totals.spendPaise)}`
    bits.push(text)
    spans.push({ text, light: lightColors.debit, dark: darkColors.debit })
  }
  if (totals.incomePaise > 0) {
    const text = `+${formatPaiseAsInr(totals.incomePaise)}`
    bits.push(text)
    spans.push({ text, light: lightColors.credit, dark: darkColors.credit })
  }
  if (totals.reviewCount > 0) {
    bits.push(totals.reviewCount === 1 ? 'Needs Review' : `${totals.reviewCount} Needs Review`)
  }
  if (totals.spendPaise === 0 && totals.incomePaise === 0 && totals.reviewCount === 0) {
    bits.push(totals.transferCount === 1 ? '1 transfer' : `${totals.transferCount} transfers`)
  }
  return { title, body: bits.join(' · '), spans }
}
