import type { ItrDisqualification, ItrForm, ItrProfileInput, ItrRecommendation } from './types'

const TOTAL_INCOME_LIMIT = 5_000_000
const LTCG_112A_ITR1_LIMIT = 125_000
const MAX_HOUSE_PROPERTIES_ITR1 = 2

const FORM_LABELS: Record<ItrForm, string> = {
  'ITR-1': 'ITR-1 (Sahaj)',
  'ITR-2': 'ITR-2',
  'ITR-3': 'ITR-3',
  'ITR-4': 'ITR-4 (Sugam)',
}

function n(v: number | undefined): number {
  if (v == null || !Number.isFinite(v) || v < 0) return 0
  return v
}

/** True when a business/profession head is present (profit or loss). */
export function hasBusinessHead(v: number | undefined): boolean {
  return v != null && Number.isFinite(v) && v !== 0
}

function isBusinessLoss(v: number | undefined): boolean {
  return hasBusinessHead(v) && (v as number) < 0
}

function estimateTotalIncome(input: ItrProfileInput): number {
  if (input.totalIncomeOverride != null && Number.isFinite(input.totalIncomeOverride)) {
    return Math.max(0, input.totalIncomeOverride)
  }
  // Conservative sum of major heads (before Chapter VI-A). Prefer slightly
  // over-estimating so we do not recommend ITR-1/4 when income may exceed ₹50L.
  return (
    n(input.salaryIncome) +
    n(input.otherIncome) +
    n(input.housePropertyIncome) +
    n(input.businessIncome) +
    n(input.ltcg112A) +
    n(input.otherCapitalGains)
  )
}

function collectDisqualifications(
  input: ItrProfileInput,
  totalIncome: number,
): ItrDisqualification[] {
  const d: ItrDisqualification[] = []
  const residency = input.residency ?? 'resident'
  const houseCount = input.housePropertyCount ?? 0
  const hasBusiness = hasBusinessHead(input.businessIncome)
  const ltcg112A = n(input.ltcg112A)
  const otherCg = n(input.otherCapitalGains)

  if (residency !== 'resident') {
    d.push({
      code: 'residency',
      message:
        residency === 'rnor'
          ? 'Resident but not ordinarily resident (RNOR) cannot use ITR-1 or ITR-4.'
          : 'Non-residents cannot use ITR-1 or ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (totalIncome > TOTAL_INCOME_LIMIT) {
    d.push({
      code: 'total_income_50l',
      message: `Estimated total income exceeds ₹50 lakh (₹${totalIncome.toLocaleString('en-IN')}).`,
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (houseCount > MAX_HOUSE_PROPERTIES_ITR1) {
    d.push({
      code: 'house_properties',
      message: `More than ${MAX_HOUSE_PROPERTIES_ITR1} house properties — ITR-1/ITR-4 not allowed.`,
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (input.agriculturalIncomeAbove5k) {
    d.push({
      code: 'agri_income',
      message: 'Agricultural income above ₹5,000 rules out ITR-1 and ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (otherCg > 0) {
    d.push({
      code: 'other_capital_gains',
      message:
        'Capital gains other than LTCG under §112A (now s.198) (e.g. STCG or other LTCG) rule out ITR-1 and ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (ltcg112A > LTCG_112A_ITR1_LIMIT) {
    d.push({
      code: 'ltcg_112a_limit',
      message: `LTCG under §112A (now s.198) above ₹1.25 lakh (₹${ltcg112A.toLocaleString('en-IN')}) rules out ITR-1 and ITR-4.`,
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (hasBusiness) {
    d.push({
      code: 'business_income',
      message:
        'Income or loss from business or profession rules out ITR-1 and ITR-2 (use ITR-3 or ITR-4).',
      blocks: ['ITR-1', 'ITR-2'],
    })
  }

  if (input.isCompanyDirector) {
    d.push({
      code: 'director',
      message: 'Company directors cannot file ITR-1 or ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (input.heldUnlistedEquityShares) {
    d.push({
      code: 'unlisted_shares',
      message: 'Holding unlisted equity shares rules out ITR-1 and ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (input.hasForeignAssetsOrIncome) {
    d.push({
      code: 'foreign',
      message:
        'Foreign assets, foreign income, or foreign account signing authority rules out ITR-1 and ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (input.hasBroughtForwardLoss) {
    d.push({
      code: 'brought_forward_loss',
      message: 'Brought-forward losses (or losses to be carried forward) rule out ITR-1 and ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  if (input.hasEsopTaxDeferred) {
    d.push({
      code: 'esop_deferred',
      message: 'Deferred tax on ESOPs rules out ITR-1 and ITR-4.',
      blocks: ['ITR-1', 'ITR-4'],
    })
  }

  // ITR-4 is only for presumptive *profits* u/s 44AD / 44ADA / 44AE.
  // Portal: cannot use ITR-4 if there is a loss (or loss to be carried forward) under any head.
  if (isBusinessLoss(input.businessIncome)) {
    d.push({
      code: 'business_loss',
      message:
        'A loss under business or profession cannot be filed in ITR-4 (Sugam is for presumptive profits only). Use ITR-3.',
      blocks: ['ITR-4'],
    })
  } else if (hasBusiness && !input.usesPresumptiveTaxation) {
    d.push({
      code: 'not_presumptive',
      message:
        'Business/profession income is not under presumptive taxation (§44AD / §44ADA / §44AE, now s.58) — ITR-4 not available.',
      blocks: ['ITR-4'],
    })
  }

  return d
}

function isBlocked(form: ItrForm, disqualifications: ItrDisqualification[]): boolean {
  return disqualifications.some((d) => d.blocks.includes(form))
}

/**
 * Recommend an ITR form for an individual based on income profile flags.
 * Pure function — mirrors Income Tax Department eligibility guidance (individuals).
 */
export function recommendItr(input: ItrProfileInput): ItrRecommendation {
  const estimatedTotalIncome = estimateTotalIncome(input)
  const disqualifications = collectDisqualifications(input, estimatedTotalIncome)
  const hasBusiness = hasBusinessHead(input.businessIncome)
  const notes: string[] = [
    'Guidance only for individuals — confirm against the latest ITR instructions on the Income Tax e-filing portal before filing.',
    'Total income for the ₹50 lakh limit is estimated from the amounts you entered (before many deductions).',
  ]

  const eligibleForms: ItrForm[] = (['ITR-1', 'ITR-4', 'ITR-2', 'ITR-3'] as ItrForm[]).filter(
    (f) => !isBlocked(f, disqualifications),
  )

  // Prefer simplest applicable form: ITR-1 → ITR-4 → ITR-2 → ITR-3
  let recommended: ItrForm
  const reasons: string[] = []

  if (!isBlocked('ITR-1', disqualifications) && !hasBusiness) {
    recommended = 'ITR-1'
    reasons.push('Resident individual (ordinarily resident) with total income within ₹50 lakh.')
    reasons.push(
      'Income appears limited to salary/pension, up to two house properties, other sources, and/or LTCG under §112A (now s.198) within ₹1.25 lakh.',
    )
    reasons.push(
      'No business income, foreign assets/income, directorship, or other ITR-1 blockers indicated.',
    )
  } else if (
    !isBlocked('ITR-4', disqualifications) &&
    hasBusiness &&
    input.usesPresumptiveTaxation
  ) {
    recommended = 'ITR-4'
    reasons.push(
      'Business/profession income under presumptive taxation (§44AD / §44ADA / §44AE, now s.58).',
    )
    reasons.push(
      'Resident with estimated total income within ₹50 lakh and no ITR-4 disqualifiers indicated.',
    )
    reasons.push('ITR-4 (Sugam) is optional — you may still use ITR-3 if preferred.')
  } else if (!isBlocked('ITR-2', disqualifications) && !hasBusiness) {
    recommended = 'ITR-2'
    reasons.push('Not eligible for ITR-1 based on the details provided.')
    reasons.push(
      'No business or profession income — ITR-2 covers capital gains, multiple properties, foreign assets, etc.',
    )
    const blockers = disqualifications.filter((d) => d.blocks.includes('ITR-1'))
    for (const b of blockers.slice(0, 4)) {
      reasons.push(`ITR-1 blocked: ${b.message}`)
    }
  } else {
    recommended = 'ITR-3'
    reasons.push(
      'Income includes business/profession, or simpler forms are not available for this profile.',
    )
    if (isBusinessLoss(input.businessIncome)) {
      reasons.push(
        'A business/profession loss is reported in ITR-3; ITR-4 only covers presumptive profits.',
      )
    } else if (hasBusiness && !input.usesPresumptiveTaxation) {
      reasons.push('Regular (non-presumptive) business/profession income is reported in ITR-3.')
    }
    const blockers = disqualifications.filter(
      (d) => d.blocks.includes('ITR-1') || d.blocks.includes('ITR-4') || d.blocks.includes('ITR-2'),
    )
    for (const b of blockers.slice(0, 4)) {
      reasons.push(b.message)
    }
  }

  // Ensure recommended is listed first in eligibleForms
  const orderedEligible = [recommended, ...eligibleForms.filter((f) => f !== recommended)]
  // ITR-3 is almost always available for individuals with complex income
  if (!orderedEligible.includes('ITR-3')) {
    orderedEligible.push('ITR-3')
  }

  return {
    recommended,
    formLabel: FORM_LABELS[recommended],
    summary: summaryFor(recommended, hasBusiness),
    reasons,
    disqualifications: disqualifications.filter((d) => d.blocks.length > 0),
    eligibleForms: orderedEligible,
    estimatedTotalIncome,
    notes,
  }
}

function summaryFor(form: ItrForm, hasBusiness: boolean): string {
  switch (form) {
    case 'ITR-1':
      return 'Simplest form for resident salaried individuals with straightforward income.'
    case 'ITR-4':
      return 'Presumptive business/profession income with limited other sources.'
    case 'ITR-2':
      return hasBusiness
        ? 'Capital gains, multiple properties, or other non-business complexity.'
        : 'Use when ITR-1 is not allowed (capital gains, foreign assets, high income, etc.).'
    case 'ITR-3':
      return 'Full form for business/profession income or situations not covered by ITR-1/2/4.'
  }
}

export { FORM_LABELS, TOTAL_INCOME_LIMIT, LTCG_112A_ITR1_LIMIT }
