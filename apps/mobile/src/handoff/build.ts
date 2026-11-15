import {
  HANDOFF_LIMITS,
  buildHandoffPayload,
  sanitizeHandoffText,
  taxYearRange,
  type HandoffConcept,
  type HandoffInclude,
  type HandoffMonthlySpend,
  type HandoffPayload,
  type HandoffTransaction,
  type TaxYear,
} from '@finpal/shared'
import type { TaxOverview } from '../tax/overview'
import type { TaxProfile } from '../tax/types'
import { countsAsSpend, purposeOf } from '../txnKind'
import type { ManualTransaction } from '../types'

/**
 * Builds the payload for a `.finpal-handoff` file (#245) from the #242 tax overview.
 * Pure, so the data-minimisation rules are tested here.
 *
 * What goes out, by choice:
 * - Totals only (default): per concept, the total, manual amount and note, and how many
 *   rows make it up; the tax profile (age bands, metro, regime intent).
 * - Include transactions: also the rows the concepts count (date, amount, direction,
 *   kind, merchant, category, labels, account name), and optionally spend per month.
 *
 * Never: SMS bodies or senders, the row's free-text note, UPI ids or references, account
 * numbers or last-4 digits, balances, institution, or any internal id other than the row id.
 */

export type HandoffExportOptions = {
  include: HandoffInclude
  /** Spend per month of the tax year, for FIRE. Only with `include: 'transactions'`. */
  monthlySpend: boolean
}

export const DEFAULT_HANDOFF_OPTIONS: HandoffExportOptions = {
  include: 'totals',
  monthlySpend: false,
}

export type AppHandoffInput = {
  overview: TaxOverview
  profile: TaxProfile
  /** The tax year's ledger rows (a wider list is fine; only referenced rows are sent). */
  transactions: readonly ManualTransaction[]
  options: HandoffExportOptions
  appVersion: string
  schemaVersion: number
  now: Date
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** Local `YYYY-MM-DD` of an ISO timestamp, or null when it does not parse. */
export function localDayOf(iso: string): string | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Account display name with its last-4 digits taken out, then sanitized. */
export function handoffAccountName(row: ManualTransaction): string | undefined {
  let name = row.accountName
  if (!name) return undefined
  const last4 = row.accountLast4?.trim()
  // A mask run (••, XX, **) only counts after a non-letter, so "Amex 1234" keeps its x.
  if (last4) {
    const masked = new RegExp(`(^|[^A-Za-z0-9])[•*xX]*\\s*${escapeRegExp(last4)}`, 'g')
    name = name.replace(masked, '$1 ')
  }
  return sanitizeHandoffText(name)
}

function toHandoffRow(row: ManualTransaction, date: string): HandoffTransaction {
  const out: HandoffTransaction = {
    id: row.id,
    date,
    amountPaise: row.amountPaise,
    direction: row.direction,
    kind: purposeOf(row),
  }
  const merchant = sanitizeHandoffText(row.enrichment?.merchantName ?? row.merchant)
  if (merchant) out.merchant = merchant
  const category = sanitizeHandoffText(row.category)
  if (category) out.category = category
  const labels = row.labels
    .map((label) => sanitizeHandoffText(label))
    .filter((label): label is string => label !== undefined)
    .slice(0, HANDOFF_LIMITS.labelsPerTransaction)
  if (labels.length > 0) out.labels = labels
  const account = handoffAccountName(row)
  if (account) out.account = account
  return out
}

/** Every month of the tax year up to the one containing `now`, oldest first, zeros kept. */
export function monthlySpendFor(
  taxYear: TaxYear,
  rows: readonly ManualTransaction[],
  now: Date,
): HandoffMonthlySpend[] {
  const { from, to } = taxYearRange(taxYear)
  const end = now < to ? now : new Date(to.getTime() - 1)
  const months: HandoffMonthlySpend[] = []
  const index = new Map<string, HandoffMonthlySpend>()
  for (
    let cursor = new Date(from.getFullYear(), from.getMonth(), 1);
    cursor <= end;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
  ) {
    const entry = {
      month: `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}`,
      spendPaise: 0,
    }
    months.push(entry)
    index.set(entry.month, entry)
  }
  for (const row of rows) {
    if (!countsAsSpend(row)) continue
    const day = localDayOf(row.createdAt)
    const entry = day ? index.get(day.slice(0, 7)) : undefined
    if (entry) entry.spendPaise += row.amountPaise
  }
  return months
}

export function buildAppHandoff(input: AppHandoffInput): HandoffPayload {
  const { overview, options } = input
  const withRows = options.include === 'transactions'
  const byId = new Map(input.transactions.map((row) => [row.id, row]))
  const rows = new Map<string, HandoffTransaction>()

  const concepts: HandoffConcept[] = []
  for (const total of overview.concepts) {
    // Rolled-over concepts the year's list no longer has stay in the app for review.
    if (total.needsReview || !total.concept) continue
    const ids: string[] = []
    if (withRows) {
      for (const id of total.transactionIds) {
        const row = byId.get(id)
        const date = row ? localDayOf(row.createdAt) : null
        if (!row || !date) continue
        if (!rows.has(id)) rows.set(id, toHandoffRow(row, date))
        ids.push(id)
      }
    }
    const concept: HandoffConcept = {
      id: total.conceptId,
      mapped: total.status === 'mapped',
      totalPaise: total.totalPaise,
      manualPaise: total.manualPaise,
      transactionCount: withRows ? ids.length : total.transactionIds.length,
      transactionIds: ids,
    }
    const note = sanitizeHandoffText(total.manualNote, HANDOFF_LIMITS.noteLength)
    if (note) concept.manualNote = note
    concepts.push(concept)
  }

  return buildHandoffPayload({
    createdAt: input.now.toISOString(),
    app: { version: input.appVersion, schemaVersion: input.schemaVersion },
    taxYear: overview.taxYear,
    include: options.include,
    profile: {
      ageBand: input.profile.ageBand,
      parentsAgeBand: input.profile.parentsAgeBand,
      metro: input.profile.metro,
      regimeIntent: input.profile.regimeIntent,
    },
    concepts,
    transactions: [...rows.values()],
    ...(withRows && options.monthlySpend
      ? { monthlySpend: monthlySpendFor(overview.taxYear, input.transactions, input.now) }
      : {}),
  })
}
