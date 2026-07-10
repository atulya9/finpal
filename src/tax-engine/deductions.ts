import { clampNonNegative, roundRupee } from './math'
import type { AgeCategory } from './types'

/** Metro cities for HRA: Delhi, Mumbai, Kolkata, Chennai (classic Rule 2A). */
export interface HraInput {
  hraReceived?: number
  rentPaid?: number
  /** Basic salary + DA forming part of retirement benefits (HRA “salary”). */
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
 * HRA exemption u/s 10(13A) — least of:
 * 1) actual HRA received
 * 2) rent paid − 10% of (basic + DA)
 * 3) 50% (metro) / 40% (non-metro) of (basic + DA)
 */
export function computeHraExemption(input: HraInput): HraResult {
  const actualHra = clampNonNegative(input.hraReceived ?? 0)
  const rentPaid = clampNonNegative(input.rentPaid ?? 0)
  const basicAndDa = clampNonNegative(input.basicAndDa ?? 0)
  const metroRate = input.isMetro ? 0.5 : 0.4

  if (actualHra === 0 || basicAndDa === 0) {
    return {
      exemption: 0,
      actualHra,
      rentMinus10Percent: Math.max(0, rentPaid - 0.1 * basicAndDa),
      percentOfSalary: metroRate * basicAndDa,
    }
  }

  const rentMinus10Percent = Math.max(0, rentPaid - 0.1 * basicAndDa)
  const percentOfSalary = metroRate * basicAndDa
  const exemption = roundRupee(Math.min(actualHra, rentMinus10Percent, percentOfSalary))

  return {
    exemption: Math.max(0, exemption),
    actualHra,
    rentMinus10Percent: roundRupee(rentMinus10Percent),
    percentOfSalary: roundRupee(percentOfSalary),
  }
}

export interface SalaryExemptionInput {
  hra?: HraInput
  /** LTA exemption claimed u/s 10(5) — simplified amount. */
  ltaExemption?: number
  /** Professional tax u/s 16(iii), typically capped at ₹5,000. */
  professionalTax?: number
  /** Other salary exemptions / allowances (simplified lump). */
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

/** Chapter VI-A style inputs (primarily old regime). */
export interface ChapterViaInput {
  /** Section 80C (PPF, EPF, ELSS, life insurance, tuition, principal, etc.) — max ₹1.5L */
  section80C?: number
  /** Section 80CCD(1B) additional NPS — max ₹50,000 */
  section80Ccd1b?: number
  /** Section 80D medical insurance — self/family (capped by age) */
  section80DSelf?: number
  /** Section 80D medical insurance — parents (capped; higher if senior parents simplified as same field) */
  section80DParents?: number
  /** Parents are senior citizens (60+) for higher 80D cap */
  section80DParentsSenior?: boolean
  /** Section 80E education loan interest — no upper limit */
  section80E?: number
  /** Section 80G donations — simplified full amount (no 50% restriction modeling) */
  section80G?: number
  /** Section 80TTA savings interest (non-senior) — max ₹10,000 */
  section80Tta?: number
  /** Section 80TTB deposit interest (senior) — max ₹50,000 */
  section80Ttb?: number
  /** Other Chapter VI-A (80EEA, 80U, etc.) — uncapped simplified */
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
 * Apply statutory caps to Chapter VI-A claims.
 * Senior self (60+) gets higher 80D self limit; 80TTB vs 80TTA by age.
 */
export function computeChapterVia(input: ChapterViaInput): ChapterViaResult {
  const age = input.ageCategory ?? 'below60'
  const isSeniorSelf = age === 'senior' || age === 'superSenior'
  const notes: string[] = []

  const section80C = Math.min(clampNonNegative(input.section80C ?? 0), LIMIT_80C)
  if ((input.section80C ?? 0) > LIMIT_80C) {
    notes.push(`Section 80C capped at ₹${LIMIT_80C.toLocaleString('en-IN')}.`)
  }

  const section80Ccd1b = Math.min(clampNonNegative(input.section80Ccd1b ?? 0), LIMIT_80CCD1B)
  if ((input.section80Ccd1b ?? 0) > LIMIT_80CCD1B) {
    notes.push(`Section 80CCD(1B) capped at ₹${LIMIT_80CCD1B.toLocaleString('en-IN')}.`)
  }

  const selfCap = isSeniorSelf ? LIMIT_80D_SENIOR : LIMIT_80D_NORMAL
  const parentsCap = input.section80DParentsSenior ? LIMIT_80D_SENIOR : LIMIT_80D_NORMAL
  const section80DSelf = Math.min(clampNonNegative(input.section80DSelf ?? 0), selfCap)
  const section80DParents = Math.min(clampNonNegative(input.section80DParents ?? 0), parentsCap)
  const section80D = section80DSelf + section80DParents

  const section80E = clampNonNegative(input.section80E ?? 0)
  const section80G = clampNonNegative(input.section80G ?? 0)
  const section80Other = clampNonNegative(input.section80Other ?? 0)

  let section80Tta = 0
  let section80Ttb = 0
  if (isSeniorSelf) {
    section80Ttb = Math.min(clampNonNegative(input.section80Ttb ?? 0), LIMIT_80TTB)
    if ((input.section80Tta ?? 0) > 0) {
      notes.push('Section 80TTA does not apply to senior citizens; use Section 80TTB instead.')
    }
  } else {
    section80Tta = Math.min(clampNonNegative(input.section80Tta ?? 0), LIMIT_80TTA)
    if ((input.section80Ttb ?? 0) > 0) {
      notes.push('Section 80TTB is for senior citizens only; amount ignored.')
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

export const DEDUCTION_LIMITS = {
  section80C: LIMIT_80C,
  section80Ccd1b: LIMIT_80CCD1B,
  section80DNormal: LIMIT_80D_NORMAL,
  section80DSenior: LIMIT_80D_SENIOR,
  section80Tta: LIMIT_80TTA,
  section80Ttb: LIMIT_80TTB,
  professionalTax: PROFESSIONAL_TAX_CAP,
} as const
