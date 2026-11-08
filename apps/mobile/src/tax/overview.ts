import {
  SUPPORTED_TAX_YEARS,
  capFor,
  compareTaxYears,
  conceptsForTaxYear,
  type CapLimit,
  type ConceptId,
  type Regime,
  type TaxConcept,
  type TaxYear,
} from '@finpal/shared'
import { matchesFilter, type Filter } from '../filter'
import { purposeOf } from '../txnKind'
import type { ManualTransaction } from '../types'
import type { RegimeIntent, TaxMapping, TaxProfile } from './types'

/**
 * Concept totals, cap usage and warnings for one tax year (#119 §2–3). Pure: the caller
 * loads the profile, mappings, saved filters and the year's transactions.
 */

export type ConceptList = {
  concepts: readonly TaxConcept[]
  /**
   * True when this build has no list for the year and borrows the newest one it has,
   * e.g. on 1 April before an app update ships the new year's concepts.
   */
  provisional: boolean
}

/** The year's concepts, or the newest list for a later year this build does not know yet. */
export function conceptListFor(taxYear: TaxYear): ConceptList {
  const own = conceptsForTaxYear(taxYear)
  if (own.length > 0) return { concepts: own, provisional: false }
  const newest = SUPPORTED_TAX_YEARS[SUPPORTED_TAX_YEARS.length - 1]
  if (newest && compareTaxYears(taxYear, newest) > 0) {
    return { concepts: conceptsForTaxYear(newest), provisional: true }
  }
  return { concepts: [], provisional: false }
}

/**
 * - `mapped`: a saved filter is linked (manual amount optional).
 * - `manual-only`: no filter, but a manual amount.
 * - `not-mapped`: neither; also what a mapping becomes when its saved filter is deleted.
 */
export type MappingStatus = 'mapped' | 'manual-only' | 'not-mapped'

export type RowSet = { transactionIds: string[]; paise: number }

export type CapUsage = {
  /** The regime caps were read for: `old` unless the profile says `new`. */
  regime: Regime
  limit: CapLimit
  /** For an amount cap shared with other concepts, the group's total; otherwise this concept's. */
  usedPaise: number
  /** Amount caps only: what is left of the limit, never below zero. */
  remainingPaise: number | null
  /** Amount caps only: how far the used amount is past the limit. */
  overPaise: number
  /** Other concepts drawing on the same limit, in list order. Empty when not shared. */
  sharedWith: ConceptId[]
}

export type ConceptTotal = {
  conceptId: string
  /** Null when the year's list does not have this concept (a rolled-over row kept for review). */
  concept: TaxConcept | null
  needsReview: boolean
  status: MappingStatus
  savedFilterId: string | null
  savedFilterName: string | null
  /** Sum of rows that count. */
  matchedPaise: number
  manualPaise: number
  manualNote: string | null
  totalPaise: number
  /** Rows that make up `matchedPaise`, newest first as given. */
  transactionIds: string[]
  /** Matched rows going the wrong way for the concept (e.g. a refund credit on a payment). Not counted. */
  wrongFlow: RowSet
  /** Matched rows that are transfers. Not counted: an investment booked as a transfer lands here. */
  transfersExcluded: RowSet
  cap: CapUsage | null
  /**
   * The concept has a cap, but its limit for this profile is `none` in every regime the
   * cap lists, so no regime gives anything (e.g. parents' health insurance with no parents set, or the
   * senior-citizen interest deduction for someone under 60). Income still counts as income.
   */
  notDeductible: boolean
}

export type TaxWarning =
  /** Mapped concepts whose deduction does not apply under the regime the person expects (or may pick). */
  | { kind: 'regime'; regimeIntent: Exclude<RegimeIntent, 'old'>; conceptIds: ConceptId[] }
  | ({ kind: 'flow'; conceptId: string; expected: 'outflow' | 'inflow' } & RowSet)
  | ({ kind: 'transfer-excluded'; conceptId: string } & RowSet)
  /** One counted row in more than one concept. Some overlaps are fine (home-loan principal and interest). */
  | { kind: 'double-count'; transactionId: string; conceptIds: string[] }
  /** Mappings for concepts the year's list does not have. Kept, never dropped. */
  | { kind: 'needs-review'; conceptIds: string[] }
  /** Mapped deductions or exemptions that give nothing for the saved profile under any regime. */
  | { kind: 'not-deductible'; conceptIds: ConceptId[] }

export type TaxOverview = {
  taxYear: TaxYear
  provisional: boolean
  concepts: ConceptTotal[]
  warnings: TaxWarning[]
}

export type OverviewInput = {
  taxYear: TaxYear
  profile: TaxProfile
  mappings: readonly TaxMapping[]
  savedFilters: readonly { id: string; name: string; filter: Filter }[]
  /** Rows to consider; anything outside the tax year is ignored, so a wider list is fine. */
  transactions: readonly ManualTransaction[]
}

/** The saved filter with its date facet replaced: the window is always the concept's tax year. */
export function taxYearFilter(filter: Filter, taxYear: TaxYear): Filter {
  return { ...filter, date: { preset: 'taxYear', year: taxYear } }
}

const EXPECTED_PURPOSE = { outflow: 'spend', inflow: 'income' } as const

function emptyRows(): RowSet {
  return { transactionIds: [], paise: 0 }
}

function addRow(set: RowSet, row: ManualTransaction): void {
  set.transactionIds.push(row.id)
  set.paise += row.amountPaise
}

type Matched = {
  counted: RowSet
  wrongFlow: RowSet
  transfersExcluded: RowSet
}

/**
 * Rows the filter matches inside the tax year, split three ways. Pending (unconfirmed)
 * and ignored rows never count and are not reported: neither is booked spending or income.
 */
function matchRows(
  filter: Filter,
  taxYear: TaxYear,
  concept: TaxConcept | null,
  rows: readonly ManualTransaction[],
): Matched {
  const scoped = taxYearFilter(filter, taxYear)
  const out: Matched = {
    counted: emptyRows(),
    wrongFlow: emptyRows(),
    transfersExcluded: emptyRows(),
  }
  for (const row of rows) {
    if (!matchesFilter(row, scoped)) continue
    if (row.confirmed === false || row.ignored) continue
    const purpose = purposeOf(row)
    if (purpose === 'transfer') addRow(out.transfersExcluded, row)
    else if (concept && purpose !== EXPECTED_PURPOSE[concept.flow]) addRow(out.wrongFlow, row)
    else addRow(out.counted, row)
  }
  return out
}

function capRegime(intent: RegimeIntent): Regime {
  return intent === 'new' ? 'new' : 'old'
}

function amountGroup(limit: CapLimit | null): string | null {
  return limit?.kind === 'amount' && limit.sharedGroup ? limit.sharedGroup : null
}

export function computeTaxOverview(input: OverviewInput): TaxOverview {
  const { taxYear, profile } = input
  const list = conceptListFor(taxYear)
  const known = new Map<string, TaxConcept>(list.concepts.map((c) => [c.id, c]))
  const filters = new Map(input.savedFilters.map((f) => [f.id, f]))
  const byConcept = new Map<string, TaxMapping>()
  for (const mapping of input.mappings) {
    if (mapping.taxYear === taxYear) byConcept.set(mapping.conceptId, mapping)
  }

  // List order first, then rolled-over concepts the list no longer has.
  const ids: string[] = list.concepts.map((c) => c.id)
  for (const id of byConcept.keys()) if (!known.has(id)) ids.push(id)

  const concepts: ConceptTotal[] = ids.map((conceptId) => {
    const concept = known.get(conceptId) ?? null
    const mapping = byConcept.get(conceptId)
    const saved = mapping?.savedFilterId ? filters.get(mapping.savedFilterId) : undefined
    const matched = saved
      ? matchRows(saved.filter, taxYear, concept, input.transactions)
      : { counted: emptyRows(), wrongFlow: emptyRows(), transfersExcluded: emptyRows() }
    const manualPaise = mapping?.manualAmountPaise ?? 0
    const status: MappingStatus = saved ? 'mapped' : manualPaise > 0 ? 'manual-only' : 'not-mapped'
    return {
      conceptId,
      concept,
      needsReview: concept === null,
      status,
      savedFilterId: saved?.id ?? null,
      savedFilterName: saved?.name ?? null,
      matchedPaise: matched.counted.paise,
      manualPaise,
      manualNote: mapping?.manualNote ?? null,
      totalPaise: matched.counted.paise + manualPaise,
      transactionIds: matched.counted.transactionIds,
      wrongFlow: matched.wrongFlow,
      transfersExcluded: matched.transfersExcluded,
      cap: null,
      notDeductible: concept?.cap
        ? concept.cap.regimes.every((r) => capFor(concept, profile, r)?.kind === 'none')
        : false,
    }
  })

  applyCaps(concepts, profile)
  return {
    taxYear,
    provisional: list.provisional,
    concepts,
    warnings: buildWarnings(concepts, profile),
  }
}

function applyCaps(concepts: ConceptTotal[], profile: TaxProfile): void {
  const regime = capRegime(profile.regimeIntent)
  const limits = concepts.map((total) =>
    total.concept ? capFor(total.concept, profile, regime) : null,
  )
  const groupUsed = new Map<string, number>()
  const groupMembers = new Map<string, ConceptId[]>()
  concepts.forEach((total, i) => {
    const group = amountGroup(limits[i] ?? null)
    if (!group || !total.concept) return
    groupUsed.set(group, (groupUsed.get(group) ?? 0) + total.totalPaise)
    groupMembers.set(group, [...(groupMembers.get(group) ?? []), total.concept.id])
  })
  concepts.forEach((total, i) => {
    const limit = limits[i]
    if (!limit) return
    const group = amountGroup(limit)
    const usedPaise = group ? (groupUsed.get(group) ?? 0) : total.totalPaise
    const sharedWith = group
      ? (groupMembers.get(group) ?? []).filter((id) => id !== total.conceptId)
      : []
    const amount = limit.kind === 'amount' ? limit.paise : null
    total.cap = {
      regime,
      limit,
      usedPaise,
      remainingPaise: amount === null ? null : Math.max(0, amount - usedPaise),
      overPaise: amount === null ? 0 : Math.max(0, usedPaise - amount),
      sharedWith,
    }
  })
}

function buildWarnings(concepts: ConceptTotal[], profile: TaxProfile): TaxWarning[] {
  const warnings: TaxWarning[] = []
  const intent = profile.regimeIntent
  if (intent !== 'old') {
    // Deductions and exemptions the new regime does not give, on concepts the person has set up.
    // Skips concepts the old regime would not give either: that is the profile, not the regime.
    const conceptIds = concepts
      .filter((t) => t.status !== 'not-mapped' && t.concept?.cap && !t.notDeductible)
      .filter((t) => !t.concept!.cap!.regimes.includes('new'))
      .map((t) => t.concept!.id)
    if (conceptIds.length > 0) warnings.push({ kind: 'regime', regimeIntent: intent, conceptIds })
  }
  // Income concepts are left out: the money still counts as income, there is just no deduction on it.
  const notDeductible = concepts
    .filter((t) => t.status !== 'not-mapped' && t.notDeductible && t.concept?.group !== 'income')
    .map((t) => t.concept!.id)
  if (notDeductible.length > 0) warnings.push({ kind: 'not-deductible', conceptIds: notDeductible })
  for (const total of concepts) {
    if (total.concept && total.wrongFlow.transactionIds.length > 0) {
      warnings.push({
        kind: 'flow',
        conceptId: total.conceptId,
        expected: total.concept.flow,
        ...cloneRows(total.wrongFlow),
      })
    }
    if (total.transfersExcluded.transactionIds.length > 0) {
      warnings.push({
        kind: 'transfer-excluded',
        conceptId: total.conceptId,
        ...cloneRows(total.transfersExcluded),
      })
    }
  }
  const owners = new Map<string, string[]>()
  for (const total of concepts) {
    for (const id of total.transactionIds)
      owners.set(id, [...(owners.get(id) ?? []), total.conceptId])
  }
  for (const [transactionId, conceptIds] of owners) {
    if (conceptIds.length > 1) warnings.push({ kind: 'double-count', transactionId, conceptIds })
  }
  const review = concepts.filter((t) => t.needsReview).map((t) => t.conceptId)
  if (review.length > 0) warnings.push({ kind: 'needs-review', conceptIds: review })
  return warnings
}

function cloneRows(set: RowSet): RowSet {
  return { transactionIds: [...set.transactionIds], paise: set.paise }
}
