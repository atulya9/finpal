import type { AgeBand, ParentsAgeBand, TaxYear } from '@finpal/shared'

export type RegimeIntent = 'new' | 'old' | 'undecided'

/**
 * The few facts that change what the app shows (#119 §3). Age bands only:
 * no date of birth, PAN, employer or payslip numbers.
 */
export type TaxProfile = {
  ageBand: AgeBand
  parentsAgeBand: ParentsAgeBand
  /** HRA 50% vs 40%; passed through to the website. Null when not answered. */
  metro: boolean | null
  regimeIntent: RegimeIntent
}

export const DEFAULT_TAX_PROFILE: TaxProfile = {
  ageBand: 'under60',
  parentsAgeBand: 'none',
  metro: null,
  regimeIntent: 'undecided',
}

/**
 * A concept for one tax year → saved filter, plus money that never hits a tracked
 * account (#119 §2). `conceptId` is a string, not `ConceptId`: a rolled-over row can
 * name a concept that the year's list no longer has, and it is kept for review.
 */
export type TaxMapping = {
  conceptId: string
  taxYear: TaxYear
  /** Null when never set, or after its saved filter was deleted. */
  savedFilterId: string | null
  manualAmountPaise: number
  manualNote: string | null
  updatedAt: string
}
