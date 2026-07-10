import { TOTAL_INCOME_LIMIT } from './recommend'
import type { ItrResidency } from './types'

/** Minimum inputs used to decide whether we need more ITR profile questions. */
export interface BasicItrSignals {
  residency?: ItrResidency
  salaryIncome?: number
  otherIncome?: number
}

function n(v: number | undefined): number {
  if (v == null || !Number.isFinite(v) || v < 0) return 0
  return v
}

export interface ItrAscertainability {
  /**
   * True when basic tax fields alone force a clear form choice
   * (no need to ask about capital gains, business, director, etc.).
   */
  ascertainable: boolean
  /** Short explanation shown in the UI. */
  reason: string
  /** Form we can recommend from basics alone when ascertainable. */
  formWhenAscertainable?: 'ITR-2'
}

/**
 * ITR form is ascertainable from basics when residency or the ₹50L ceiling
 * already rules out ITR-1/ITR-4. Otherwise a resident under ₹50L may still
 * need ITR-2/3/4 depending on capital gains, business, foreign assets, etc.
 */
export function getItrAscertainability(input: BasicItrSignals): ItrAscertainability {
  const residency = input.residency ?? 'resident'
  const basicTotal = n(input.salaryIncome) + n(input.otherIncome)

  if (residency === 'nonResident') {
    return {
      ascertainable: true,
      reason: 'Non-residents cannot use ITR-1 or ITR-4, so ITR-2 applies for non-business profiles.',
      formWhenAscertainable: 'ITR-2',
    }
  }

  if (residency === 'rnor') {
    return {
      ascertainable: true,
      reason: 'RNOR taxpayers cannot use ITR-1 or ITR-4, so ITR-2 applies for non-business profiles.',
      formWhenAscertainable: 'ITR-2',
    }
  }

  if (basicTotal > TOTAL_INCOME_LIMIT) {
    return {
      ascertainable: true,
      reason: 'Income from salary and other sources already exceeds ₹50 lakh, so ITR-1 and ITR-4 are ruled out.',
      formWhenAscertainable: 'ITR-2',
    }
  }

  return {
    ascertainable: false,
    reason:
      'As a resident with income within ₹50 lakh, the right form depends on capital gains, business income, foreign assets, and similar details.',
  }
}

export function needsItrDetailQuestions(input: BasicItrSignals): boolean {
  return !getItrAscertainability(input).ascertainable
}
