import type { TaxYear } from '@finpal/shared'
import type { TxInstrument } from '../db/types'
import type { TxPurpose } from '../types'

export const FILTER_VERSION = 1

/**
 * In `categoryIds`, stands for rows with no category. Not a catalog id (those
 * are `cat:<key>` or random), so it is never deleted, merged or renamed.
 */
export const UNCATEGORIZED_ID = '~uncategorized'

/**
 * Relative presets resolve against "now" every time; custom stores fixed local days.
 * `taxYear` is a fixed Indian tax year, 1 Apr–31 Mar local (`year: '2026-27'`).
 */
export type FilterDate =
  | { preset: 'month' | 'lastMonth' | 'year' }
  | { preset: 'custom'; from: string; to: string } // inclusive local days, 'YYYY-MM-DD'
  | { preset: 'taxYear'; year: TaxYear }

export type TextMatch = { op: 'is' | 'contains'; value: string }

/** All set bounds must hold. Paise integers. */
export type AmountMatch = {
  minPaise?: number // >=
  maxPaise?: number // <=
  lessThanPaise?: number // <
  greaterThanPaise?: number // >
  isPaise?: number // ==
}

export type IgnoreStatus = 'active' | 'ignored'
export type ReviewStatus = 'confirmed' | 'pending'

/**
 * Flat AND across facets, OR inside a facet. A missing or empty facet does not constrain.
 * JSON-serializable: no Dates, no Maps, no functions.
 */
export type Filter = {
  version: typeof FILTER_VERSION
  date?: FilterDate
  kinds?: TxPurpose[]
  /** The row's own account; a transfer also matches its other side. A stray counterparty on spend or income is ignored. */
  accountIds?: string[]
  /** Stable category ids. A rename does not change a stored filter. `UNCATEGORIZED_ID` matches rows with none. */
  categoryIds?: string[]
  /** Any label on the row matches any of these ids. */
  labelIds?: string[]
  /** Against the bank-printed merchant (`merchant` column). */
  merchants?: TextMatch[]
  amount?: AmountMatch
  instruments?: TxInstrument[]
  ignored?: IgnoreStatus[]
  review?: ReviewStatus[]
}

export function emptyFilter(): Filter {
  return { version: FILTER_VERSION }
}

/** One distinct value constrains; empty or mixed values do not. */
export function soleChoice<T extends string>(values: readonly T[] | undefined): T | undefined {
  if (!values || values.length === 0) return undefined
  const first = values[0]
  if (first === undefined) return undefined
  for (let i = 1; i < values.length; i++) {
    if (values[i] !== first) return undefined
  }
  return first
}
