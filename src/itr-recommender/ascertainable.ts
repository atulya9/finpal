import { TOTAL_INCOME_LIMIT, hasBusinessHead } from './recommend'
import type { ItrResidency } from './types'

export interface BasicItrSignals {
  residency?: ItrResidency
  salaryIncome?: number
  otherIncome?: number
  businessIncome?: number
  housePropertyIncome?: number
  ltcg112A?: number
  otherCapitalGains?: number
}

function n(v: number | undefined): number {
  if (v == null || !Number.isFinite(v) || v < 0) return 0
  return v
}

export interface ItrAscertainability {
  /**
   * True only when even without optional flags the form is forced to ITR-2
   * and there is no business income that would push to ITR-3.
   * Used for provisional UI messaging — fields are always editable.
   */
  ascertainable: boolean
  reason: string
  formWhenAscertainable?: 'ITR-2'
}

/**
 * Hints whether a simple ITR-2 path is likely from income/residency alone.
 * Does NOT hide form fields; business income always forces re-evaluation via recommendItr.
 */
export function getItrAscertainability(input: BasicItrSignals): ItrAscertainability {
  const residency = input.residency ?? 'resident'
  const basicTotal =
    n(input.salaryIncome) +
    n(input.otherIncome) +
    n(input.housePropertyIncome) +
    n(input.businessIncome) +
    n(input.ltcg112A) +
    n(input.otherCapitalGains)
  const hasBusiness = hasBusinessHead(input.businessIncome)

  if (hasBusiness) {
    return {
      ascertainable: false,
      reason:
        'Business/profession (including a loss) needs ITR-3 or ITR-4 depending on presumptive taxation.',
    }
  }

  if (residency === 'nonResident') {
    return {
      ascertainable: true,
      reason:
        'Non-residents cannot use ITR-1 or ITR-4; without business income ITR-2 typically applies.',
      formWhenAscertainable: 'ITR-2',
    }
  }

  if (residency === 'rnor') {
    return {
      ascertainable: true,
      reason: 'RNOR cannot use ITR-1 or ITR-4; without business income ITR-2 typically applies.',
      formWhenAscertainable: 'ITR-2',
    }
  }

  if (basicTotal > TOTAL_INCOME_LIMIT) {
    return {
      ascertainable: true,
      reason: 'Estimated total income exceeds ₹50 lakh, so ITR-1 and ITR-4 are ruled out.',
      formWhenAscertainable: 'ITR-2',
    }
  }

  return {
    ascertainable: false,
    reason:
      'As a resident with income within ₹50 lakh, the right form depends on capital gains, business income, foreign assets, and similar details.',
  }
}

/** Always true — additional profile fields stay available for tax + ITR. */
export function needsItrDetailQuestions(_input?: BasicItrSignals): boolean {
  return true
}
