import type { TaxYear } from '../taxYear'
import { TAX_CONCEPTS_2026_27, TAX_YEAR_2026_27_UNVERIFIED } from './2026-27'
import type { CapLimit, CapProfile, ConceptId, Regime, TaxConcept } from './types'

export type {
  AgeBand,
  CapLimit,
  CapProfile,
  CapRule,
  ConceptCap,
  ConceptFeed,
  ConceptFlow,
  ConceptGroup,
  ConceptId,
  ConceptSource,
  ParentsAgeBand,
  Regime,
  TaxConcept,
} from './types'
export { TAX_CONCEPTS_2026_27, TAX_YEAR_2026_27_UNVERIFIED }

const BY_YEAR: Readonly<Record<string, readonly TaxConcept[]>> = {
  '2026-27': TAX_CONCEPTS_2026_27,
}

/** Tax years with a concept list, oldest first. */
export const SUPPORTED_TAX_YEARS: readonly TaxYear[] = ['2026-27']

/** Concepts for a tax year, or an empty list when that year has none yet. */
export function conceptsForTaxYear(taxYear: TaxYear): readonly TaxConcept[] {
  return BY_YEAR[taxYear] ?? []
}

export function findConcept(taxYear: TaxYear, id: ConceptId): TaxConcept | undefined {
  return conceptsForTaxYear(taxYear).find((concept) => concept.id === id)
}

/**
 * The deduction or exemption limit for one tax profile and regime, or null when the
 * concept carries no cap (plain income). A regime the cap does not apply in gives `none`.
 */
export function capFor(concept: TaxConcept, profile: CapProfile, regime: Regime): CapLimit | null {
  const cap = concept.cap
  if (!cap) return null
  if (!cap.regimes.includes(regime)) return { kind: 'none' }
  for (const rule of cap.byProfile ?? []) {
    const { ageBand, parentsAgeBand } = rule.when
    if (ageBand && !ageBand.includes(profile.ageBand)) continue
    if (parentsAgeBand && !parentsAgeBand.includes(profile.parentsAgeBand)) continue
    return rule.limit
  }
  return cap.default
}
