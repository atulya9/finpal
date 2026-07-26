import type { StepUpSipBreakdown, StepUpSipInput, StepUpSipYearPoint } from './types'

export const STEP_UP_SIP_MAX_YEARS = 50

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

/**
 * Deflate a cash amount paid `yearsFromNow` into today’s rupees.
 * yearsFromNow may be fractional (e.g. month 7 → 7/12).
 */
export function deflateToToday(
  amount: number,
  inflationPercent: number,
  yearsFromNow: number,
): number {
  const a = clampNonNeg(amount)
  const inf = clampNonNeg(inflationPercent) / 100
  const t = Math.max(0, yearsFromNow)
  if (inf === 0 || t === 0 || a === 0) return a
  return a / Math.pow(1 + inf, t)
}

/**
 * Project a monthly SIP with annual step-up.
 *
 * Nominal model:
 * - Monthly rate = annualReturn / 12
 * - End-of-month contribution: corpus = corpus×(1+r) + SIP
 * - SIP steps up once per year: base × (1+stepUp)^yearIndex
 *
 * Real (inflation-adjusted) model:
 * - Maturity real = nominal maturity / (1+inf)^years
 * - Each SIP paid at end of month m is worth SIP / (1+inf)^(m/12) today
 * - Initial corpus is already in today’s ₹ (t = 0)
 * - Real gains = maturity real − (initial + sum of deflated SIPs)
 */
export function computeStepUpSip(input: StepUpSipInput): StepUpSipBreakdown {
  const monthlySip = clampNonNeg(input.monthlySip)
  const annualReturnPercent = clampNonNeg(input.annualReturnPercent)
  const years = Math.min(
    STEP_UP_SIP_MAX_YEARS,
    Math.max(0, Math.floor(clampNonNeg(input.years))),
  )
  const stepUpPercent = clampNonNeg(input.stepUpPercent)
  const initialCorpus = clampNonNeg(input.initialCorpus ?? 0)
  const inflationPercent = clampNonNeg(input.inflationPercent ?? 0)

  const notes: string[] = [
    'Assumes constant monthly returns and end-of-month contributions — actual NAV path will differ.',
    'Step-up is applied once a year to the SIP amount (not intra-year).',
  ]

  if (inflationPercent > 0) {
    notes.push(
      'Inflation-adjusted figures convert future corpus and each SIP payment into today’s rupees, then gains = real maturity − real outlay.',
    )
  }

  const empty = (): StepUpSipBreakdown => ({
    monthlySip,
    annualReturnPercent,
    years,
    stepUpPercent,
    initialCorpus,
    inflationPercent,
    maturityValue: roundRupee(initialCorpus),
    maturityValueReal: roundRupee(initialCorpus),
    totalInvested: 0,
    totalInvestedReal: 0,
    totalOutlay: roundRupee(initialCorpus),
    totalOutlayReal: roundRupee(initialCorpus),
    estimatedGains: 0,
    estimatedGainsReal: 0,
    finalMonthlySip: monthlySip,
    flatSipMaturityValue: roundRupee(initialCorpus),
    yearly: [],
    notes,
  })

  if (years === 0 || (monthlySip === 0 && initialCorpus === 0)) {
    return empty()
  }

  const monthlyRate = annualReturnPercent / 100 / 12
  const stepFactor = 1 + stepUpPercent / 100

  const projected = project({
    monthlySip,
    years,
    monthlyRate,
    stepFactor,
    initialCorpus,
    inflationPercent,
  })

  const flat = project({
    monthlySip,
    years,
    monthlyRate,
    stepFactor: 1,
    initialCorpus,
    inflationPercent,
  })

  const maturityValue = roundRupee(projected.corpus)
  const maturityValueReal = roundRupee(
    deflateToToday(projected.corpus, inflationPercent, years),
  )
  const invested = roundRupee(projected.totalInvested)
  const investedReal = roundRupee(projected.totalInvestedReal)
  const outlay = roundRupee(initialCorpus + projected.totalInvested)
  const outlayReal = roundRupee(initialCorpus + projected.totalInvestedReal)
  const gains = roundRupee(maturityValue - outlay)
  const gainsReal = roundRupee(maturityValueReal - outlayReal)

  if (stepUpPercent > 0 && flat.corpus > 0) {
    const uplift = maturityValue - roundRupee(flat.corpus)
    if (uplift > 0) {
      notes.push(
        `Vs flat SIP (no step-up): nominal maturity is higher by about ${uplift.toLocaleString('en-IN')}.`,
      )
    }
  }

  return {
    monthlySip,
    annualReturnPercent,
    years,
    stepUpPercent,
    initialCorpus,
    inflationPercent,
    maturityValue,
    maturityValueReal,
    totalInvested: invested,
    totalInvestedReal: investedReal,
    totalOutlay: outlay,
    totalOutlayReal: outlayReal,
    estimatedGains: gains,
    estimatedGainsReal: gainsReal,
    finalMonthlySip: roundRupee(projected.finalMonthlySip),
    flatSipMaturityValue: roundRupee(flat.corpus),
    yearly: projected.yearly,
    notes,
  }
}

function project(args: {
  monthlySip: number
  years: number
  monthlyRate: number
  stepFactor: number
  initialCorpus: number
  inflationPercent: number
}): {
  corpus: number
  totalInvested: number
  totalInvestedReal: number
  yearly: StepUpSipYearPoint[]
  finalMonthlySip: number
} {
  let corpus = args.initialCorpus
  let totalInvested = 0
  let totalInvestedReal = 0
  let finalMonthlySip = args.monthlySip
  let monthIndex = 0 // completed months after each contribution
  const yearly: StepUpSipYearPoint[] = []

  for (let y = 0; y < args.years; y++) {
    const sipThisYear = args.monthlySip * Math.pow(args.stepFactor, y)
    finalMonthlySip = sipThisYear
    let investedThisYear = 0

    for (let m = 0; m < 12; m++) {
      corpus = corpus * (1 + args.monthlyRate) + sipThisYear
      investedThisYear += sipThisYear
      totalInvested += sipThisYear
      monthIndex += 1
      // End-of-month payment: m months from t=0 → yearsFromNow = monthIndex/12
      totalInvestedReal += deflateToToday(
        sipThisYear,
        args.inflationPercent,
        monthIndex / 12,
      )
    }

    const yearNum = y + 1
    const roundedCorpus = roundRupee(corpus)
    const corpusReal = roundRupee(
      deflateToToday(corpus, args.inflationPercent, yearNum),
    )
    const invRealRounded = roundRupee(totalInvestedReal)
    const gains = roundRupee(roundedCorpus - totalInvested - args.initialCorpus)
    const gainsReal = roundRupee(corpusReal - invRealRounded - args.initialCorpus)

    yearly.push({
      year: yearNum,
      monthlySip: roundRupee(sipThisYear),
      investedThisYear: roundRupee(investedThisYear),
      totalInvested: roundRupee(totalInvested),
      totalInvestedReal: invRealRounded,
      corpus: roundedCorpus,
      gains,
      corpusReal,
      gainsReal,
    })
  }

  return { corpus, totalInvested, totalInvestedReal, yearly, finalMonthlySip }
}
