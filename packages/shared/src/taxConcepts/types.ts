import type { TaxYear } from '../taxYear'

/**
 * A tax concept: a stable meaning plus the rules for it in one tax year (#119 §1).
 * The app maps ledger rows to concepts; the website does the tax maths.
 */

/** Meaning-based ids, never section numbers, so mappings survive renumbering and Budgets. */
export type ConceptId =
  | 'deduction.investments'
  | 'deduction.nps-extra'
  | 'deduction.health-self'
  | 'deduction.health-parents'
  | 'deduction.education-loan'
  | 'deduction.donations'
  | 'exemption.hra-rent'
  | 'loan.home-interest'
  | 'income.salary'
  | 'income.savings-interest'
  | 'income.fd-interest'
  | 'income.freelance'
  | 'income.dividends'

export type ConceptGroup = 'deduction' | 'exemption' | 'income' | 'loan'

/** Payments vs income; used to sanity-check mapped rows (credits on an outflow concept are usually refunds). */
export type ConceptFlow = 'outflow' | 'inflow'

export type Regime = 'old' | 'new'

/** finpal.site calculators a concept pre-fills. */
export type ConceptFeed = 'income-tax' | 'hra' | 'advance-tax' | 'fire'

/** Tax-profile age bands (#119 §3). A senior citizen is 60 or older (Income-tax Act, 2025, s.2(100)). */
export type AgeBand = 'under60' | '60to80' | 'over80'
export type ParentsAgeBand = 'none' | 'under60' | 'over60'

export type CapProfile = { ageBand: AgeBand; parentsAgeBand: ParentsAgeBand }

/** How much of a concept's total can be deducted or exempted for one profile. */
export type CapLimit =
  /** Up to `paise`. Concepts with the same `sharedGroup` share that one limit. */
  | { kind: 'amount'; paise: number; sharedGroup?: string }
  /** Deductible in full (no rupee cap). */
  | { kind: 'unlimited' }
  /** The cap depends on the payee or other facts the app does not hold; show the amount only. */
  | { kind: 'varies' }
  /** Worked out on finpal.site from payslip numbers (e.g. HRA). */
  | { kind: 'computed' }
  /** Nothing is deductible for this profile. */
  | { kind: 'none' }

export type CapRule = {
  /** All listed facets must match; a missing facet matches any value. */
  when: { ageBand?: readonly AgeBand[]; parentsAgeBand?: readonly ParentsAgeBand[] }
  limit: CapLimit
}

export type ConceptCap = {
  /** Regimes in which the deduction or exemption applies. */
  regimes: readonly Regime[]
  /** Applies when no `byProfile` rule matches. */
  default: CapLimit
  /** First matching rule wins. */
  byProfile?: readonly CapRule[]
  /** One-line explanation shown with the cap. */
  note: string
}

/** Where a rule was checked. `ref` is a section, schedule entry or paragraph. */
export type ConceptSource = {
  doc: 'act-2025' | 'act-2025-amended' | 'act-1961' | 'budget-2026' | 'rules-2026'
  ref: string
}

export type TaxConcept = {
  id: ConceptId
  taxYear: TaxYear
  group: ConceptGroup
  name: string
  help: string
  /** Display only. */
  sections: { act1961?: string; act2025?: string }
  flow: ConceptFlow
  /** Absent for plain income with no deduction attached. */
  cap?: ConceptCap
  /** Where the money counts towards total income or a deduction. */
  regimes: readonly Regime[]
  feeds: readonly ConceptFeed[]
  sources: readonly ConceptSource[]
  /**
   * Rules not yet confirmed against an official text. Empty when every rule above
   * was checked. The app should not present an unverified rule as settled.
   */
  unverified: readonly string[]
}
