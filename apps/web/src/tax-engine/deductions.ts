import { computeHraExemption as computeFullHraExemption } from '../hra'
import { clampNonNegative, roundRupee } from './math'
import type { AgeCategory, EmployerKind, TaxRegime } from './types'

export interface HraInput {
  hraReceived?: number
  rentPaid?: number
  basicAndDa?: number
  isMetro?: boolean
}

export interface HraResult {
  exemption: number
  actualHra: number
  rentMinus10Percent: number
  percentOfSalary: number
}

/**
 * HRA exemption u/s 10(13A) / Rule 2A — façade over `@/hra` (sole formula owner).
 * Compact tax-form input: basic+DA (+ commission) as one field, metro as boolean.
 */
export function computeHraExemption(input: HraInput): HraResult {
  const full = computeFullHraExemption({
    basicAnnual: clampNonNegative(input.basicAndDa ?? 0),
    dearnessAllowanceAnnual: 0,
    commissionAnnual: 0,
    hraReceivedAnnual: clampNonNegative(input.hraReceived ?? 0),
    rentPaidAnnual: clampNonNegative(input.rentPaid ?? 0),
    cityType: input.isMetro ? 'metro' : 'nonMetro',
  })
  return {
    exemption: full.exemptHra,
    actualHra: full.actualHra,
    rentMinus10Percent: full.rentMinus10PercentSalary,
    percentOfSalary: full.percentOfSalary,
  }
}

export interface SalaryExemptionInput {
  hra?: HraInput
  ltaExemption?: number
  professionalTax?: number
  otherExemptions?: number
}

export interface SalaryExemptionResult {
  hra: number
  lta: number
  professionalTax: number
  other: number
  total: number
}

const PROFESSIONAL_TAX_CAP = 5_000
/** Old regime, private / other employers — 10% of basic + DA. */
const LIMIT_80CCD2_PCT_OLD_PRIVATE = 0.1
/** New regime (all employers) and government employers (either regime) — 14% of basic + DA. */
const LIMIT_80CCD2_PCT_NEW = 0.14
const LIMIT_80CCD2_PCT_GOVERNMENT = 0.14

export function computeSalaryExemptions(input: SalaryExemptionInput): SalaryExemptionResult {
  const hra = computeHraExemption(input.hra ?? {}).exemption
  const lta = clampNonNegative(input.ltaExemption ?? 0)
  const professionalTax = Math.min(
    clampNonNegative(input.professionalTax ?? 0),
    PROFESSIONAL_TAX_CAP,
  )
  const other = clampNonNegative(input.otherExemptions ?? 0)
  const total = roundRupee(hra + lta + professionalTax + other)
  return { hra, lta, professionalTax, other, total }
}

export interface ChapterViaInput {
  section80C?: number
  section80Ccd1b?: number
  section80DSelf?: number
  section80DParents?: number
  section80DParentsSenior?: boolean
  section80E?: number
  section80G?: number
  section80Tta?: number
  section80Ttb?: number
  section80Other?: number
  ageCategory?: AgeCategory
}

export interface ChapterViaResult {
  section80C: number
  section80Ccd1b: number
  section80D: number
  section80E: number
  section80G: number
  section80Tta: number
  section80Ttb: number
  section80Other: number
  total: number
  notes: string[]
}

const LIMIT_80C = 150_000
const LIMIT_80CCD1B = 50_000
const LIMIT_80D_NORMAL = 25_000
const LIMIT_80D_SENIOR = 50_000
const LIMIT_80TTA = 10_000
const LIMIT_80TTB = 50_000

/**
 * Chapter VI-A claims for the **old** regime (excludes 80CCD(2)).
 */
export function computeChapterVia(input: ChapterViaInput): ChapterViaResult {
  const age = input.ageCategory ?? 'below60'
  const isSeniorSelf = age === 'senior' || age === 'superSenior'
  const notes: string[] = []

  const section80C = Math.min(clampNonNegative(input.section80C ?? 0), LIMIT_80C)
  if ((input.section80C ?? 0) > LIMIT_80C) {
    notes.push(`§80C (now s.123) capped at ₹${LIMIT_80C.toLocaleString('en-IN')}.`)
  }

  const section80Ccd1b = Math.min(clampNonNegative(input.section80Ccd1b ?? 0), LIMIT_80CCD1B)
  if ((input.section80Ccd1b ?? 0) > LIMIT_80CCD1B) {
    notes.push(`§80CCD(1B) (now s.124(3)) capped at ₹${LIMIT_80CCD1B.toLocaleString('en-IN')}.`)
  }

  const selfCap = isSeniorSelf ? LIMIT_80D_SENIOR : LIMIT_80D_NORMAL
  const parentsCap = input.section80DParentsSenior ? LIMIT_80D_SENIOR : LIMIT_80D_NORMAL
  const section80DSelf = Math.min(clampNonNegative(input.section80DSelf ?? 0), selfCap)
  const section80DParents = Math.min(clampNonNegative(input.section80DParents ?? 0), parentsCap)
  const section80D = section80DSelf + section80DParents

  const section80E = clampNonNegative(input.section80E ?? 0)
  const section80G = clampNonNegative(input.section80G ?? 0)
  if (section80G > 0) {
    notes.push(
      '§80G (now s.133) applied at full amount entered (simplified — real claims may be 50% and/or limited to 10% of AGI).',
    )
  }
  const section80Other = clampNonNegative(input.section80Other ?? 0)

  let section80Tta = 0
  let section80Ttb = 0
  if (isSeniorSelf) {
    section80Ttb = Math.min(clampNonNegative(input.section80Ttb ?? 0), LIMIT_80TTB)
    if ((input.section80Tta ?? 0) > 0) {
      notes.push('§80TTA does not apply to senior citizens; use §80TTB instead (both now s.153).')
    }
  } else {
    section80Tta = Math.min(clampNonNegative(input.section80Tta ?? 0), LIMIT_80TTA)
    if ((input.section80Ttb ?? 0) > 0) {
      notes.push('§80TTB (now s.153) is for senior citizens only; amount ignored.')
    }
  }

  const total = roundRupee(
    section80C +
      section80Ccd1b +
      section80D +
      section80E +
      section80G +
      section80Tta +
      section80Ttb +
      section80Other,
  )

  return {
    section80C,
    section80Ccd1b,
    section80D,
    section80E,
    section80G,
    section80Tta,
    section80Ttb,
    section80Other,
    total,
    notes,
  }
}

/** Statutory §80CCD(2) cap rate: 14% new regime / government; 10% old regime private. */
export function section80Ccd2CapRate(
  regime: TaxRegime,
  employerKind: EmployerKind = 'private',
): number {
  if (employerKind === 'government') return LIMIT_80CCD2_PCT_GOVERNMENT
  return regime === 'new' ? LIMIT_80CCD2_PCT_NEW : LIMIT_80CCD2_PCT_OLD_PRIVATE
}

export interface Section80Ccd2Result {
  amount: number
  notes: string[]
  /** Statutory ceiling (₹); 0 when basic+DA is missing. */
  cap: number
  rate: number
}

/**
 * Employer contribution to NPS u/s 80CCD(2) — allowed under old and new regimes.
 * Cap is a % of basic + DA (not gross salary). Private default; government is 14% either regime.
 */
export function computeSection80Ccd2(
  claimed: number | undefined,
  salaryForCcd2: number,
  options: { regime: TaxRegime; employerKind?: EmployerKind },
): Section80Ccd2Result {
  const notes: string[] = []
  const employerKind = options.employerKind ?? 'private'
  const rate = section80Ccd2CapRate(options.regime, employerKind)
  const raw = clampNonNegative(claimed ?? 0)
  if (raw === 0) return { amount: 0, notes, cap: 0, rate }

  const base = clampNonNegative(salaryForCcd2)
  if (base <= 0) {
    notes.push(
      '§80CCD(2) (now s.124(1)) needs basic + DA to apply the statutory cap; enter that amount or the employer NPS deduction cannot be applied.',
    )
    return { amount: 0, notes, cap: 0, rate }
  }

  const cap = roundRupee(base * rate)
  const amount = Math.min(raw, cap)
  if (raw > cap) {
    const pct = Math.round(rate * 100)
    // 14% for government employers is s.124(1)(a); 10% for others is s.124(1)(b),
    // raised to 14% under the new regime by s.124(2).
    const kindLabel =
      employerKind === 'government'
        ? 'government employer, s.124(1)(a)'
        : options.regime === 'new'
          ? 'new regime, s.124(2)'
          : 'old regime for a private employer, s.124(1)(b)'
    notes.push(
      `§80CCD(2) (now s.124(1)) capped at ${pct}% of basic + DA (₹${cap.toLocaleString('en-IN')}) under the ${kindLabel}.`,
    )
  }
  return { amount, notes, cap, rate }
}

export const DEDUCTION_LIMITS = {
  section80C: LIMIT_80C,
  section80Ccd1b: LIMIT_80CCD1B,
  section80DNormal: LIMIT_80D_NORMAL,
  section80DSenior: LIMIT_80D_SENIOR,
  section80Tta: LIMIT_80TTA,
  section80Ttb: LIMIT_80TTB,
  professionalTax: PROFESSIONAL_TAX_CAP,
  section80Ccd2PctOldPrivate: LIMIT_80CCD2_PCT_OLD_PRIVATE,
  section80Ccd2PctNew: LIMIT_80CCD2_PCT_NEW,
  section80Ccd2PctGovernment: LIMIT_80CCD2_PCT_GOVERNMENT,
} as const
