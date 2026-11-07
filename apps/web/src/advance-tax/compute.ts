import type {
  AdvanceTaxBreakdown,
  AdvanceTaxInput,
  InstalmentRow,
  Interest234BDetail,
} from './types'

/** Advance tax required when tax after TDS/TCS is this amount or more (Section 208). */
export const ADVANCE_TAX_THRESHOLD = 10_000

/** Cumulative % of net tax to be paid by each instalment (non-company). */
export const INSTALMENT_CUMULATIVE_PERCENTS = [15, 45, 75, 100] as const

/**
 * §234C is not charged if cumulative paid meets these lower harbours
 * (targets remain 15% / 45%). Dec / Mar have no extra harbour.
 */
export const EASE_234C_PERCENTS = [12, 36, null, null] as const

/** §234C / §234B simple interest rate per month. */
export const INTEREST_RATE_PER_MONTH = 0.01

/** Simplified months used for §234B from 1 Apr of assessment year. */
export const INTEREST_234B_MONTHS = 3

const FY_META = {
  '2026-27': {
    assessmentYear: '2027-28',
    dueDates: [
      { id: 'june' as const, label: '15 Jun 2026', months234C: 3 },
      { id: 'september' as const, label: '15 Sep 2026', months234C: 3 },
      { id: 'december' as const, label: '15 Dec 2026', months234C: 3 },
      { id: 'march' as const, label: '15 Mar 2027', months234C: 1 },
    ],
  },
} as const

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

/**
 * Build running totals paid by each due date.
 *
 * Form fields are “total advance tax paid on or before this due date” (cumulative).
 * Values are forced non-decreasing so an early payment always counts for later dates
 * (excess adjusts succeeding instalments only — never rewrites an earlier due date).
 */
export function cumulativePaidByDueDate(paidWindows: number[]): number[] {
  const out: number[] = []
  let running = 0
  for (const raw of paidWindows) {
    const p = roundRupee(clampNonNeg(raw))
    running = Math.max(running, p)
    out.push(running)
  }
  return out
}

/**
 * Advance tax schedule and simplified 234B/234C interest for individuals
 * (and other non-company assessees) for tax year 2026–27.
 *
 * §234C per due date: shortfall × 1% × months (3 / 3 / 3 / 1).
 * No 234C if paid ≥ 12% by 15 Jun (vs 15% target) or ≥ 36% by 15 Sep (vs 45%).
 * When interest applies, shortfall is still vs the 15% / 45% / 75% / 100% target.
 * §234B: if year-end advance paid &lt; 90% of net tax, unpaid × 1% × 3 months (sketch).
 */
export function computeAdvanceTax(input: AdvanceTaxInput): AdvanceTaxBreakdown {
  const notes: string[] = []
  const fy = input.financialYear
  const meta = FY_META[fy]
  const estimatedTotalTax = roundRupee(clampNonNeg(input.estimatedTotalTax))
  const tdsTcsCredit = roundRupee(clampNonNeg(input.tdsTcsCredit))
  const otherTaxCredit = roundRupee(clampNonNeg(input.otherTaxCredit))
  const paidWindows = [
    input.paidByJune,
    input.paidBySeptember,
    input.paidByDecember,
    input.paidByMarch,
  ]
  const paidByDate = cumulativePaidByDueDate(paidWindows)

  const netTaxLiability = Math.max(0, estimatedTotalTax - tdsTcsCredit - otherTaxCredit)
  const advanceTaxRequired = netTaxLiability >= ADVANCE_TAX_THRESHOLD
  const advanceTaxBase = advanceTaxRequired ? netTaxLiability : 0

  if (!advanceTaxRequired) {
    notes.push(
      `Advance tax is not required when tax after TDS/TCS is less than ₹${ADVANCE_TAX_THRESHOLD.toLocaleString('en-IN')} (§208, now s.404).`,
    )
  }

  const instalments: InstalmentRow[] = []
  let priorCumulativeRequired = 0
  let interest234C = 0

  for (let i = 0; i < 4; i++) {
    const due = meta.dueDates[i]
    const cumulativePercent = INSTALMENT_CUMULATIVE_PERCENTS[i]
    const cumulativeRequired = roundRupee((advanceTaxBase * cumulativePercent) / 100)
    const instalmentRequired = Math.max(0, cumulativeRequired - priorCumulativeRequired)
    const cumulativePaid = paidByDate[i]
    const paidInWindow = i === 0 ? cumulativePaid : Math.max(0, cumulativePaid - paidByDate[i - 1])

    const availableForThisInstalment = Math.max(0, cumulativePaid - priorCumulativeRequired)
    const appliedToThisInstalment = Math.min(instalmentRequired, availableForThisInstalment)
    const remaining = Math.max(0, instalmentRequired - appliedToThisInstalment)
    const cumulativeShortfall = Math.max(0, cumulativeRequired - cumulativePaid)

    let shortfallFor234C = cumulativeShortfall
    let easePercentApplied: number | null = null
    const easePercent = EASE_234C_PERCENTS[i]
    if (easePercent != null && advanceTaxBase > 0) {
      const easeThreshold = roundRupee((advanceTaxBase * easePercent) / 100)
      if (cumulativePaid >= easeThreshold) {
        shortfallFor234C = 0
        if (cumulativeShortfall > 0) {
          easePercentApplied = easePercent
        }
      }
    }

    const lineInterest =
      shortfallFor234C > 0 && advanceTaxBase > 0
        ? roundRupee(shortfallFor234C * INTEREST_RATE_PER_MONTH * due.months234C)
        : 0
    interest234C += lineInterest

    instalments.push({
      id: due.id,
      dueDateLabel: due.label,
      cumulativePercent,
      cumulativeRequired,
      instalmentRequired,
      paid: paidInWindow,
      remaining,
      cumulativePaid,
      cumulativeShortfall,
      shortfallFor234C,
      interestMonths234C: due.months234C,
      interest234C: lineInterest,
      easePercentApplied,
    })

    priorCumulativeRequired = cumulativeRequired
  }

  const totalPaid = paidByDate[3] ?? 0
  const totalRemaining = Math.max(0, advanceTaxBase - totalPaid)

  const ninetyPercentThreshold = roundRupee(netTaxLiability * 0.9)
  let interest234BDetail: Interest234BDetail = {
    ninetyPercentThreshold,
    totalPaid,
    unpaidAmount: 0,
    months: INTEREST_234B_MONTHS,
    interest: 0,
    waived: true,
  }

  if (advanceTaxRequired) {
    if (totalPaid < ninetyPercentThreshold) {
      const unpaidAmount = Math.max(0, netTaxLiability - totalPaid)
      const interest = roundRupee(unpaidAmount * INTEREST_RATE_PER_MONTH * INTEREST_234B_MONTHS)
      interest234BDetail = {
        ninetyPercentThreshold,
        totalPaid,
        unpaidAmount,
        months: INTEREST_234B_MONTHS,
        interest,
        waived: false,
      }
      notes.push(
        `§234B (now s.424): paid ${totalPaid.toLocaleString('en-IN')} is below 90% threshold ${ninetyPercentThreshold.toLocaleString('en-IN')}; interest ≈ unpaid × 1% × ${INTEREST_234B_MONTHS} months (sketch from 1 Apr ${meta.assessmentYear.slice(0, 4)}).`,
      )
    } else {
      notes.push(
        '§234B (now s.424): not charged in this sketch because advance tax paid is at least 90% of net tax.',
      )
    }
  }

  const interest234B = interest234BDetail.interest
  const totalInterest = interest234C + interest234B

  notes.push(
    'Instalments: 15% by 15 Jun, 45% by 15 Sep, 75% by 15 Dec, 100% by 15 Mar (non-company).',
  )
  notes.push(
    '§234C (now s.425) per due date: shortfall × 1% × months (3 months for Jun/Sep/Dec, 1 month for Mar). No §234C if ≥12% paid by 15 Jun or ≥36% by 15 Sep (shortfall still vs 15% / 45% when interest applies).',
  )
  notes.push(
    'Enter total paid on or before each due date. Paying more early reduces later “still due” (succeeding quarters only).',
  )
  notes.push(
    'A later payment does not cancel a shortfall that already existed on an earlier due date (§234C looks at each date).',
  )
  notes.push(
    'Capital gains / lottery timing exceptions and exact day-count interest are not modelled — planning estimates only.',
  )

  return {
    financialYear: fy,
    assessmentYear: meta.assessmentYear,
    estimatedTotalTax,
    tdsTcsCredit,
    otherTaxCredit,
    netTaxLiability,
    advanceTaxRequired,
    advanceTaxBase,
    instalments,
    totalPaid,
    totalRemaining,
    interest234C: roundRupee(interest234C),
    interest234B: roundRupee(interest234B),
    totalInterest: roundRupee(totalInterest),
    interest234BDetail,
    notes,
  }
}
