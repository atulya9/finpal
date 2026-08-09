import type {
  CashflowFrequency,
  FireBreakdown,
  FireExpenseLine,
  FireInput,
  FireInvestmentLine,
  FireTargetResult,
  FireYearPoint,
} from './types'

export const FIRE_MAX_YEARS_DEFAULT = 80
/** Extra years plotted after the lowest-rate FI date when expected life is unset. */
export const FIRE_CHART_BUFFER_YEARS = 5

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

export function fireNumberForRate(annualExpensesToday: number, swrDecimal: number): number {
  const spend = clampNonNeg(annualExpensesToday)
  if (swrDecimal <= 0) return Number.POSITIVE_INFINITY
  return spend / swrDecimal
}

/** Normalize open-ended vs a positive month count. */
export function normalizeDurationMonths(
  durationMonths: number | null | undefined,
): number | null {
  if (durationMonths == null || !Number.isFinite(durationMonths)) return null
  const d = Math.floor(durationMonths)
  return d > 0 ? d : null
}

/**
 * Whether a recurring cashflow is active in calendar month `monthInYear` (0–11)
 * of projection year `year` (0 = first year).
 */
export function isRecurringActiveAtMonth(
  year: number,
  monthInYear: number,
  durationMonths: number | null | undefined,
): boolean {
  const d = normalizeDurationMonths(durationMonths)
  if (d == null) return true
  const y = Math.max(0, Math.floor(year))
  const m = Math.min(11, Math.max(0, Math.floor(monthInYear)))
  return y * 12 + m < d
}

/**
 * Fraction of a projection year still inside the active window (0–1).
 * Prefer paymentCountInYear for cash amounts — pro-rating annualized
 * every-N spend is wrong when payments are not monthly.
 */
export function activeFractionOfYear(
  year: number,
  durationMonths: number | null | undefined,
): number {
  const d = normalizeDurationMonths(durationMonths)
  if (d == null) return 1
  const y = Math.max(0, Math.floor(year))
  const yearStart = y * 12
  const yearEnd = yearStart + 12
  if (d <= yearStart) return 0
  if (d >= yearEnd) return 1
  return (d - yearStart) / 12
}

/** @deprecated Prefer isRecurringActiveAtMonth / paymentCountInYear */
export function isRecurringActiveAtYear(
  year: number,
  _currentAge: number,
  line: { durationMonths?: number | null },
): boolean {
  return activeFractionOfYear(year, line.durationMonths) > 0
}

/** Months between payments for an `every` line (default 1). */
export function everyMonthsOf(line: {
  frequency: CashflowFrequency
  everyMonths?: number | null
}): number {
  if (line.frequency !== 'every') return 0
  const n = Math.floor(line.everyMonths ?? 1)
  return Number.isFinite(n) && n >= 1 ? n : 1
}

/** Annualize an every-N-months amount (today’s ₹), open-ended full year. */
export function annualizeEveryAmount(amount: number, everyMonths: number): number {
  const a = clampNonNeg(amount)
  const n = Math.max(1, Math.floor(everyMonths))
  return a * (12 / n)
}

/** True when absolute month index (0-based from now) is a payment month. */
export function isPaymentMonth(
  year: number,
  monthInYear: number,
  everyMonths: number,
): boolean {
  const n = Math.max(1, Math.floor(everyMonths))
  const abs = Math.max(0, Math.floor(year)) * 12 + Math.min(11, Math.max(0, Math.floor(monthInYear)))
  return abs % n === 0
}

/**
 * How many payments fall in projection year `year` while the line is still
 * active (same month rules as investment contributions).
 */
export function paymentCountInYear(
  year: number,
  everyMonths: number,
  durationMonths: number | null | undefined,
): number {
  const y = Math.max(0, Math.floor(year))
  const n = Math.max(1, Math.floor(everyMonths))
  let count = 0
  for (let month = 0; month < 12; month++) {
    if (!isRecurringActiveAtMonth(y, month, durationMonths)) continue
    if (!isPaymentMonth(y, month, n)) continue
    count++
  }
  return count
}

/** Annualize recurring expense lines (today’s ₹). One-time lines contribute 0. */
export function annualizeRecurringExpenses(
  expenses: Array<{
    amount: number
    frequency: CashflowFrequency
    everyMonths?: number | null
    durationMonths?: number | null
  }>,
  year = 0,
): number {
  const y = Math.max(0, Math.floor(year))
  let annual = 0
  for (const e of expenses) {
    if (e.frequency === 'once') continue
    const every = everyMonthsOf(e)
    const count = paymentCountInYear(y, every, e.durationMonths)
    if (count <= 0) continue
    annual += clampNonNeg(e.amount) * count
  }
  return roundRupee(annual)
}

/**
 * Recurring annual spend at a future year: each still-due payment grown by
 * that line’s inflation: amount × (1+eInf)^year × payment count in year.
 */
export function recurringSpendRealAtYear(
  expenses: FireExpenseLine[],
  year: number,
): number {
  const y = Math.max(0, Math.floor(year))
  let annual = 0
  for (const e of expenses) {
    if (e.frequency === 'once') continue
    const every = everyMonthsOf(e)
    const count = paymentCountInYear(y, every, e.durationMonths)
    if (count <= 0) continue
    const eInf = clampNonNeg(e.inflationPercent) / 100
    annual += clampNonNeg(e.amount) * count * Math.pow(1 + eInf, y)
  }
  return roundRupee(annual)
}

/**
 * One-time expense at the due year: today’s amount grown by that expense’s inflation.
 * amountToday × (1+expenseInflation)^yearsFromNow
 */
export function expenseCostReal(
  amountToday: number,
  yearsFromNow: number,
  expenseInflation: number,
): number {
  const t = Math.max(0, yearsFromNow)
  const g = 1 + clampNonNeg(expenseInflation)
  return clampNonNeg(amountToday) * Math.pow(g, t)
}

/** @deprecated Use expenseCostReal */
export const goalCostReal = expenseCostReal

/**
 * Recurring contribution after annual step-up: amount × (1+stepUp)^year
 */
export function steppedContributionInYear(
  baseAmount: number,
  stepUpRate: number,
  yearIndex: number,
): number {
  const base = clampNonNeg(baseAmount)
  const step = clampNonNeg(stepUpRate)
  const y = Math.max(0, Math.floor(yearIndex))
  return base * Math.pow(1 + step, y)
}

/** @deprecated Use steppedContributionInYear */
export function realContributionInYear(
  baseAmount: number,
  stepUpNominal: number,
  yearIndex: number,
): number {
  return steppedContributionInYear(baseAmount, stepUpNominal, yearIndex)
}

function monthlyRateFromAnnual(annual: number): number {
  return Math.pow(1 + annual, 1 / 12) - 1
}

/**
 * Configurable FIRE simulation in real (today’s) rupees.
 * Recurring expenses size FIRE numbers; one-time expenses draw corpus when due.
 */
export function computeFire(input: FireInput): FireBreakdown {
  const notes: string[] = []
  const currentAge = Math.max(0, Math.floor(clampNonNeg(input.currentAge)))
  const fireAge = Math.max(currentAge, Math.floor(clampNonNeg(input.fireAge)))
  const expectedLife =
    input.expectedLife != null && Number.isFinite(input.expectedLife)
      ? Math.max(fireAge, Math.floor(clampNonNeg(input.expectedLife)))
      : null
  const lifeHorizon =
    expectedLife != null
      ? Math.max(1, expectedLife - currentAge)
      : FIRE_MAX_YEARS_DEFAULT
  const maxYears = Math.min(
    100,
    Math.max(1, Math.floor(input.maxYears ?? Math.min(FIRE_MAX_YEARS_DEFAULT, lifeHorizon))),
  )
  const investments = input.investments ?? []
  const expenses = input.expenses ?? []
  const withdrawalRates = (input.withdrawalRates ?? []).filter((w) => w.ratePercent > 0)

  const annualExpensesToday = annualizeRecurringExpenses(expenses, 0)
  const oneTimeExpenses = expenses.filter((e) => e.frequency === 'once')
  const hasHorizon =
    expenses.some(
      (e) =>
        e.frequency === 'every' && normalizeDurationMonths(e.durationMonths) != null,
    ) ||
    investments.some(
      (i) =>
        i.frequency === 'every' && normalizeDurationMonths(i.durationMonths) != null,
    )

  notes.push(
    'Investments compound at each line’s return %; recurring contributions use that line’s step-up % and every-N-months cadence.',
  )
  notes.push(
    'Expenses grow by each line’s inflation. FIRE need each year = that year’s recurring spend ÷ withdrawal rate. One-time costs leave the portfolio when due.',
  )
  if (hasHorizon) {
    notes.push(
      'Some lines end after a set years + months. Only still-active recurring spend sizes FIRE need each year; contributions stop after their end.',
    )
  }
  notes.push('Estimates only — not investment or longevity advice.')

  if (annualExpensesToday <= 0) {
    notes.push(
      'Add recurring expenses (every N months) to size FIRE numbers (one-time costs are separate draws).',
    )
  }
  if (investments.length === 0) {
    notes.push('Add at least one investment line (lumpsum and/or recurring).')
  }
  if (withdrawalRates.length === 0) {
    notes.push('Add at least one withdrawal rate (e.g. 3% lean, 4% base).')
  }

  const targets: FireTargetResult[] = withdrawalRates.map((w) => {
    const rate = clampNonNeg(w.ratePercent) / 100
    const fn = fireNumberForRate(annualExpensesToday, rate)
    return {
      id: w.id,
      label: w.label?.trim() || `${trimRate(w.ratePercent)}%`,
      ratePercent: w.ratePercent,
      fireNumber: Number.isFinite(fn) ? roundRupee(fn) : 0,
      fireNumberAtReach: null,
      yearsToReach: null,
      reached: false,
    }
  })

  const sim = simulate({
    investments,
    expenses,
    oneTimeExpenses,
    maxYears,
    targets,
  })

  const earliest = sim.targets
    .filter((t) => t.yearsToReach != null)
    .map((t) => t.yearsToReach as number)
    .sort((a, b) => a - b)[0]

  if (
    targets.length > 0 &&
    annualExpensesToday > 0 &&
    earliest == null &&
    investments.length > 0
  ) {
    notes.push(
      `No withdrawal-rate target was reached within ${maxYears} years under these assumptions.`,
    )
  }

  const earliestYearsToFire = earliest ?? null
  const earliestFireAge =
    earliestYearsToFire != null ? currentAge + earliestYearsToFire : null

  // Lowest withdrawal rate = smallest % (hardest / largest corpus target)
  const lowestRateTarget = sim.targets
    .slice()
    .sort((a, b) => a.ratePercent - b.ratePercent)[0]
  const lowestRateFireAge =
    lowestRateTarget?.yearsToReach != null
      ? currentAge + lowestRateTarget.yearsToReach
      : null

  const chartEndAge = resolveChartEndAge({
    currentAge,
    expectedLife,
    lowestRateFireAge,
    maxYears,
  })

  return {
    annualExpensesToday,
    currentAge,
    fireAge,
    expectedLife,
    earliestFireAge,
    lowestRateFireAge,
    chartEndAge,
    maxYears,
    targets: sim.targets,
    earliestYearsToFire,
    projection: sim.projection,
    notes,
  }
}

/**
 * Chart truncation:
 * 1. Expected life when provided
 * 2. Else 5 years after FI at the lowest withdrawal rate
 * 3. Else full simulation horizon
 */
export function resolveChartEndAge(input: {
  currentAge: number
  expectedLife: number | null
  lowestRateFireAge: number | null
  maxYears: number
}): number {
  const { currentAge, expectedLife, lowestRateFireAge, maxYears } = input
  if (expectedLife != null && expectedLife > currentAge) {
    return expectedLife
  }
  if (lowestRateFireAge != null) {
    return lowestRateFireAge + FIRE_CHART_BUFFER_YEARS
  }
  return currentAge + maxYears
}

function trimRate(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function simulate(input: {
  investments: FireInvestmentLine[]
  expenses: FireExpenseLine[]
  oneTimeExpenses: FireExpenseLine[]
  maxYears: number
  targets: FireTargetResult[]
}): { projection: FireYearPoint[]; targets: FireTargetResult[] } {
  const { investments, expenses, oneTimeExpenses, maxYears } = input
  const targets = input.targets.map((t) => ({ ...t }))
  const rateById = new Map(
    targets.map((t) => [t.id, clampNonNeg(t.ratePercent) / 100] as const),
  )

  const buckets = investments.map((line) => ({
    line,
    corpus: 0,
    monthlyReturn: monthlyRateFromAnnual(clampNonNeg(line.returnPercent) / 100),
  }))

  for (const b of buckets) {
    if (b.line.frequency === 'once') {
      b.corpus += clampNonNeg(b.line.amount)
    }
  }

  // floor(yearsFromNow): 0 (including [0, 1)) is paid at t=0; k≥1 at end of year k.
  const expensesByYearEnd = new Map<number, FireExpenseLine[]>()
  for (const e of oneTimeExpenses) {
    const y = Math.max(0, Math.min(maxYears, Math.floor(clampNonNeg(e.yearsFromNow))))
    const list = expensesByYearEnd.get(y) ?? []
    list.push(e)
    expensesByYearEnd.set(y, list)
  }

  const reachedAt = new Map<string, { year: number; fireNeeded: number }>()
  const projectionMid: FireYearPoint[] = []

  const totalCorpus = () => buckets.reduce((s, b) => s + b.corpus, 0)

  const fireNeededMap = (year: number): Record<string, number> => {
    const spend = recurringSpendRealAtYear(expenses, year)
    const map: Record<string, number> = {}
    for (const t of targets) {
      const rate = rateById.get(t.id) ?? 0
      const needed = rate > 0 ? spend / rate : 0
      map[t.id] = Number.isFinite(needed) ? roundRupee(needed) : 0
    }
    return map
  }

  const markTargets = (year: number, total: number, needed: Record<string, number>) => {
    for (const t of targets) {
      if (reachedAt.has(t.id)) continue
      const need = needed[t.id] ?? 0
      if (need > 0 && total + 1e-6 >= need) {
        reachedAt.set(t.id, { year, fireNeeded: need })
      }
    }
  }

  const payDueAt = (yearKey: number): number => {
    let goalsPaid = 0
    for (const e of expensesByYearEnd.get(yearKey) ?? []) {
      const cost = expenseCostReal(
        e.amount,
        e.yearsFromNow,
        clampNonNeg(e.inflationPercent) / 100,
      )
      goalsPaid += cost
      withdrawProRata(buckets, cost)
    }
    return goalsPaid
  }

  // Due now (yearsFromNow < 1): leave the portfolio before year-0 FIRE check / chart.
  const goalsPaid0 = payDueAt(0)
  const spend0 = recurringSpendRealAtYear(expenses, 0)
  const needed0 = fireNeededMap(0)
  const startCorpus = roundRupee(Math.max(0, totalCorpus()))
  markTargets(0, startCorpus, needed0)

  const year0Point: FireYearPoint = {
    year: 0,
    corpusReal: startCorpus,
    goalsPaidReal: roundRupee(goalsPaid0),
    annualSpendReal: spend0,
    fireNeededByTargetId: needed0,
  }

  for (let year = 0; year < maxYears; year++) {
    for (let month = 0; month < 12; month++) {
      for (const b of buckets) {
        b.corpus = b.corpus * (1 + b.monthlyReturn)
      }

      for (const b of buckets) {
        const line = b.line
        if (line.frequency !== 'every') continue
        if (!isRecurringActiveAtMonth(year, month, line.durationMonths)) continue
        if (!isPaymentMonth(year, month, everyMonthsOf(line))) continue
        b.corpus += steppedContributionInYear(
          line.amount,
          clampNonNeg(line.stepUpPercent) / 100,
          year,
        )
      }
    }

    const yearEnd = year + 1
    const goalsPaid = payDueAt(yearEnd)
    const total = totalCorpus()
    const spend = recurringSpendRealAtYear(expenses, yearEnd)
    const needed = fireNeededMap(yearEnd)
    markTargets(yearEnd, total, needed)

    projectionMid.push({
      year: yearEnd,
      corpusReal: roundRupee(Math.max(0, total)),
      goalsPaidReal: roundRupee(goalsPaid),
      annualSpendReal: spend,
      fireNeededByTargetId: needed,
    })
  }

  const fullProjection: FireYearPoint[] = [year0Point, ...projectionMid]

  for (const t of targets) {
    const hit = reachedAt.get(t.id)
    if (hit != null) {
      t.yearsToReach = hit.year
      t.fireNumberAtReach = hit.fireNeeded
      t.reached = true
    }
  }

  return { projection: fullProjection, targets }
}

function withdrawProRata(buckets: Array<{ corpus: number }>, amount: number): void {
  let left = clampNonNeg(amount)
  if (left <= 0) return
  const total = buckets.reduce((s, b) => s + Math.max(0, b.corpus), 0)
  if (total <= 0) return
  if (left >= total) {
    for (const b of buckets) b.corpus = 0
    return
  }
  for (const b of buckets) {
    const share = (Math.max(0, b.corpus) / total) * left
    b.corpus = Math.max(0, b.corpus - share)
  }
}
