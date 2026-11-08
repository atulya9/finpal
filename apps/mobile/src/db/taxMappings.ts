import type { SQLiteDatabase } from 'expo-sqlite'
import {
  compareTaxYears,
  isTaxYear,
  taxYearOfDate,
  taxYearRange,
  type AgeBand,
  type ParentsAgeBand,
  type TaxYear,
} from '@finpal/shared'
import { computeTaxOverview, conceptListFor, type TaxOverview } from '../tax/overview'
import {
  DEFAULT_TAX_PROFILE,
  type RegimeIntent,
  type TaxMapping,
  type TaxProfile,
} from '../tax/types'
import { getDb } from './client'
import { loadSavedFilters } from './savedFilters'
import { loadTransactions } from './transactions'
import { nowIso } from './util'

const AGE_BANDS: readonly AgeBand[] = ['under60', '60to80', 'over80']
const PARENTS_AGE_BANDS: readonly ParentsAgeBand[] = ['none', 'under60', 'over60']
const REGIME_INTENTS: readonly RegimeIntent[] = ['new', 'old', 'undecided']

type ProfileRow = {
  age_band: string
  parents_age_band: string
  metro: number | null
  regime_intent: string
}

type MappingRow = {
  concept_id: string
  tax_year: string
  saved_filter_id: string | null
  manual_amount_paise: number
  manual_note: string | null
  updated_at: string
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

export function profileFromRow(row: ProfileRow | null): TaxProfile {
  if (!row) return { ...DEFAULT_TAX_PROFILE }
  return {
    ageBand: oneOf(row.age_band, AGE_BANDS, DEFAULT_TAX_PROFILE.ageBand),
    parentsAgeBand: oneOf(
      row.parents_age_band,
      PARENTS_AGE_BANDS,
      DEFAULT_TAX_PROFILE.parentsAgeBand,
    ),
    metro: row.metro === 1 ? true : row.metro === 0 ? false : null,
    regimeIntent: oneOf(row.regime_intent, REGIME_INTENTS, DEFAULT_TAX_PROFILE.regimeIntent),
  }
}

/** The one-row profile. Defaults when the row is missing (it is seeded by v29). */
export async function loadTaxProfile(): Promise<TaxProfile> {
  const db = await getDb()
  const row = await db.getFirstAsync<ProfileRow>(
    'SELECT age_band, parents_age_band, metro, regime_intent FROM tax_profile WHERE id = 1',
  )
  return profileFromRow(row)
}

function checkProfile(profile: TaxProfile): void {
  if (!AGE_BANDS.includes(profile.ageBand)) throw new Error('Invalid age band')
  if (!PARENTS_AGE_BANDS.includes(profile.parentsAgeBand)) {
    throw new Error('Invalid parents age band')
  }
  if (profile.metro !== null && typeof profile.metro !== 'boolean') throw new Error('Invalid metro')
  if (!REGIME_INTENTS.includes(profile.regimeIntent)) throw new Error('Invalid regime')
}

/** Merge `patch` into the saved profile. Returns the profile as saved. */
export async function saveTaxProfile(patch: Partial<TaxProfile>): Promise<TaxProfile> {
  const db = await getDb()
  let next: TaxProfile = DEFAULT_TAX_PROFILE
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<ProfileRow>(
      'SELECT age_band, parents_age_band, metro, regime_intent FROM tax_profile WHERE id = 1',
    )
    next = { ...profileFromRow(row), ...patch }
    checkProfile(next)
    await txn.runAsync(
      `INSERT INTO tax_profile (id, age_band, parents_age_band, metro, regime_intent, updated_at)
       VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         age_band = excluded.age_band,
         parents_age_band = excluded.parents_age_band,
         metro = excluded.metro,
         regime_intent = excluded.regime_intent,
         updated_at = excluded.updated_at`,
      next.ageBand,
      next.parentsAgeBand,
      next.metro === null ? null : next.metro ? 1 : 0,
      next.regimeIntent,
      nowIso(),
    )
  })
  return next
}

function mappingFromRow(row: MappingRow): TaxMapping | null {
  if (!isTaxYear(row.tax_year)) return null
  return {
    conceptId: row.concept_id,
    taxYear: row.tax_year,
    savedFilterId: row.saved_filter_id,
    manualAmountPaise: row.manual_amount_paise,
    manualNote: row.manual_note,
    updatedAt: row.updated_at,
  }
}

/** Mappings for one tax year, or every year when omitted. Rows with a malformed year are skipped. */
export async function loadTaxMappings(taxYear?: TaxYear): Promise<TaxMapping[]> {
  const db = await getDb()
  const rows = taxYear
    ? await db.getAllAsync<MappingRow>(
        `SELECT concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at
         FROM tax_mappings WHERE tax_year = ? ORDER BY concept_id`,
        taxYear,
      )
    : await db.getAllAsync<MappingRow>(
        `SELECT concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at
         FROM tax_mappings ORDER BY tax_year, concept_id`,
      )
  return rows.map(mappingFromRow).filter((m): m is TaxMapping => m !== null)
}

/**
 * ₹1,000 crore. Far above any real deduction, and low enough that summing many
 * mappings with ledger rows stays well inside Number.MAX_SAFE_INTEGER.
 */
export const MAX_MANUAL_AMOUNT_PAISE = 1_000 * 10_000_000 * 100

export type TaxMappingInput = {
  conceptId: string
  taxYear: TaxYear
  savedFilterId?: string | null
  manualAmountPaise?: number
  manualNote?: string | null
}

/**
 * Create or update a mapping. Fields left out keep their saved value (or the default).
 * The concept must be in the year's list; the saved filter must exist.
 */
export async function saveTaxMapping(input: TaxMappingInput): Promise<TaxMapping> {
  if (!isTaxYear(input.taxYear)) throw new Error('Invalid tax year')
  const known = conceptListFor(input.taxYear).concepts.some((c) => c.id === input.conceptId)
  if (!known) throw new Error(`Unknown tax concept for ${input.taxYear}: ${input.conceptId}`)
  const manual = input.manualAmountPaise
  if (manual !== undefined && (!Number.isSafeInteger(manual) || manual < 0)) {
    throw new Error('Manual amount must be zero or more paise')
  }
  if (manual !== undefined && manual > MAX_MANUAL_AMOUNT_PAISE) {
    throw new Error('Manual amount must be ₹1,000 crore or less')
  }
  const db = await getDb()
  let saved: TaxMapping | null = null
  await db.withExclusiveTransactionAsync(async (txn) => {
    const current = await txn.getFirstAsync<MappingRow>(
      `SELECT concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at
       FROM tax_mappings WHERE concept_id = ? AND tax_year = ?`,
      input.conceptId,
      input.taxYear,
    )
    const filterId =
      input.savedFilterId !== undefined ? input.savedFilterId : (current?.saved_filter_id ?? null)
    if (filterId !== null) {
      const exists = await txn.getFirstAsync('SELECT 1 FROM saved_filters WHERE id = ?', filterId)
      if (!exists) throw new Error('Saved filter not found')
    }
    const note =
      input.manualNote !== undefined
        ? input.manualNote?.trim() || null
        : (current?.manual_note ?? null)
    const next: TaxMapping = {
      conceptId: input.conceptId,
      taxYear: input.taxYear,
      savedFilterId: filterId,
      manualAmountPaise: manual ?? current?.manual_amount_paise ?? 0,
      manualNote: note,
      updatedAt: nowIso(),
    }
    await txn.runAsync(
      `INSERT INTO tax_mappings
         (concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (concept_id, tax_year) DO UPDATE SET
         saved_filter_id = excluded.saved_filter_id,
         manual_amount_paise = excluded.manual_amount_paise,
         manual_note = excluded.manual_note,
         updated_at = excluded.updated_at`,
      next.conceptId,
      next.taxYear,
      next.savedFilterId,
      next.manualAmountPaise,
      next.manualNote,
      next.updatedAt,
    )
    // Up to the year last rolled into (the current one, after boot): a mapping saved for a
    // later year must not hide the current one from its own rollover.
    await raiseSetupYear(txn, input.taxYear, { upToRolloverYear: true })
    saved = next
  })
  return saved!
}

/**
 * Record that `year` has had mappings: later rollovers never copy from a year before it.
 * Tax-year strings ('2026-27') sort correctly as text.
 */
async function raiseSetupYear(
  txn: SQLiteDatabase,
  year: TaxYear,
  { upToRolloverYear = false } = {},
): Promise<void> {
  await txn.runAsync(
    `UPDATE tax_profile SET setup_year = ?1
     WHERE id = 1
       AND (setup_year IS NULL OR setup_year < ?1)
       AND (?2 = 0 OR (rollover_year IS NOT NULL AND ?1 <= rollover_year))`,
    year,
    upToRolloverYear ? 1 : 0,
  )
}

/** Remove a mapping entirely (works for rows kept for review, too). */
export async function deleteTaxMapping(conceptId: string, taxYear: TaxYear): Promise<void> {
  const db = await getDb()
  await db.runAsync(
    'DELETE FROM tax_mappings WHERE concept_id = ? AND tax_year = ?',
    conceptId,
    taxYear,
  )
}

export type RolloverResult = {
  /** Tax year the mappings were copied into. */
  taxYear: TaxYear
  /** Year they came from, or null when there was nothing to copy. */
  fromYear: TaxYear | null
  copied: string[]
  /** Copied concepts the new year's list does not have. Kept; the overview flags them. */
  needsReview: string[]
}

/**
 * Once per tax year, on the first open on or after 1 April: copy the newest earlier
 * year's mappings into the current year, never reaching past `setup_year` (the newest
 * year that has had mappings), so a cleared year stays cleared. Existing rows for the new year are kept as
 * they are. The saved filter and note carry over; the manual amount starts at zero,
 * because it is money for a specific year. Returns null when it already ran this year.
 */
export async function rolloverTaxMappings(now = new Date()): Promise<RolloverResult | null> {
  const db = await getDb()
  return rolloverInTransaction(db, taxYearOfDate(now))
}

async function rolloverInTransaction(
  db: SQLiteDatabase,
  current: TaxYear,
): Promise<RolloverResult | null> {
  let result: RolloverResult | null = null
  await db.withExclusiveTransactionAsync(async (txn) => {
    const state = await txn.getFirstAsync<{
      rollover_year: string | null
      setup_year: string | null
    }>('SELECT rollover_year, setup_year FROM tax_profile WHERE id = 1')
    const done = state?.rollover_year
    if (done && isTaxYear(done) && compareTaxYears(done, current) >= 0) return

    // Source: the newest earlier year with mappings, but never older than `setup_year`.
    // A year that was set up and later cleared stays cleared (older years don't come
    // back); a year rolled into with nothing to copy, and never mapped, sets no floor.
    const floor = state?.setup_year && isTaxYear(state.setup_year) ? state.setup_year : null
    const years = await txn.getAllAsync<{ tax_year: string }>(
      'SELECT DISTINCT tax_year FROM tax_mappings',
    )
    let fromYear: TaxYear | null = null
    for (const { tax_year: year } of years) {
      if (!isTaxYear(year) || compareTaxYears(year, current) >= 0) continue
      if (floor && compareTaxYears(year, floor) < 0) continue
      if (fromYear === null || compareTaxYears(year, fromYear) > 0) fromYear = year
    }

    const copied: string[] = []
    if (fromYear) {
      const rows = await txn.getAllAsync<MappingRow>(
        `SELECT concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at
         FROM tax_mappings
         WHERE tax_year = ?
           AND concept_id NOT IN (SELECT concept_id FROM tax_mappings WHERE tax_year = ?)
         ORDER BY concept_id`,
        fromYear,
        current,
      )
      const now = nowIso()
      for (const row of rows) {
        await txn.runAsync(
          `INSERT INTO tax_mappings
             (concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at)
           VALUES (?, ?, ?, 0, ?, ?)`,
          row.concept_id,
          current,
          row.saved_filter_id,
          row.manual_note,
          now,
        )
        copied.push(row.concept_id)
      }
    }
    const hasRows = await txn.getFirstAsync(
      'SELECT 1 FROM tax_mappings WHERE tax_year = ?',
      current,
    )
    await txn.runAsync(
      `INSERT INTO tax_profile (id, rollover_year, updated_at) VALUES (1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET rollover_year = excluded.rollover_year`,
      current,
      nowIso(),
    )
    if (hasRows) await raiseSetupYear(txn, current)
    const known = new Set<string>(conceptListFor(current).concepts.map((c) => c.id))
    result = {
      taxYear: current,
      fromYear,
      copied,
      needsReview: copied.filter((id) => !known.has(id)),
    }
  })
  return result
}

/** Totals, caps and warnings for one tax year, from the ledger. */
export async function loadTaxOverview(taxYear: TaxYear): Promise<TaxOverview> {
  const [profile, mappings, savedFilters, transactions] = await Promise.all([
    loadTaxProfile(),
    loadTaxMappings(taxYear),
    loadSavedFilters(),
    loadTransactions(taxYearRange(taxYear)),
  ])
  return computeTaxOverview({ taxYear, profile, mappings, savedFilters, transactions })
}
