/** Shared frequency for investments and expenses. */
export type CashflowFrequency = 'once' | 'monthly' | 'annual'

/** @deprecated Use CashflowFrequency */
export type InvestmentFrequency = CashflowFrequency

export interface FireInvestmentLine {
  id: string
  label: string
  /** Contribution amount in today’s rupees (per frequency unit). */
  amount: number
  frequency: CashflowFrequency
  /** Expected nominal return for this bucket (% / year). */
  returnPercent: number
  /**
   * Annual step-up of the contribution (%), recurring only.
   * Applied nominally; real contribution uses general inflation.
   */
  stepUpPercent: number
}

/**
 * Spending line — same shape as investments, but inflation instead of return,
 * and “due in years” for one-time costs.
 */
export interface FireExpenseLine {
  id: string
  label: string
  /** Amount in today’s rupees (per frequency unit). */
  amount: number
  frequency: CashflowFrequency
  /** Inflation for this line (% / year). */
  inflationPercent: number
  /**
   * Years from now when a one-time expense is paid (ignored for monthly/annual).
   */
  yearsFromNow: number
}

export interface FireWithdrawalRate {
  id: string
  /** Optional label e.g. Lean / Fat. */
  label: string
  /** Safe withdrawal rate (% / year), e.g. 4. */
  ratePercent: number
}

export interface FireInput {
  /** Current age (years). */
  currentAge: number
  /** Target age for financial independence. */
  fireAge: number
  /**
   * Expected lifespan (years). When set, the chart ends at this age.
   * When omitted, the chart ends 5 years after FI at the lowest withdrawal rate.
   */
  expectedLife: number | null
  investments: FireInvestmentLine[]
  expenses: FireExpenseLine[]
  withdrawalRates: FireWithdrawalRate[]
  /** Simulation horizon (years). Defaults from ages. */
  maxYears?: number
}

export interface FireTargetResult {
  id: string
  label: string
  ratePercent: number
  /** Corpus needed today (year 0) for ongoing spend at this SWR. */
  fireNumber: number
  /**
   * Corpus needed at the year FIRE is reached (today’s ₹), after expense inflation.
   * Equals fireNumber when expense inflation matches general CPI every year.
   */
  fireNumberAtReach: number | null
  /** First year when corpus ≥ that year’s required FIRE corpus. */
  yearsToReach: number | null
  reached: boolean
}

export interface FireYearPoint {
  year: number
  /** Total portfolio in today’s (real) rupees at year end. */
  corpusReal: number
  /** One-time expenses paid this year (real ₹). */
  goalsPaidReal: number
  /** Recurring annual spend in today’s ₹ after expense-line inflation. */
  annualSpendReal: number
  /**
   * Required corpus this year for each withdrawal-rate target (today’s ₹).
   * Grows when expense inflation exceeds general CPI.
   */
  fireNeededByTargetId: Record<string, number>
}

export interface FireBreakdown {
  /** Annualized recurring expenses in today’s ₹ (monthly×12 + annual). */
  annualExpensesToday: number
  currentAge: number
  fireAge: number
  expectedLife: number | null
  /** Age when earliest withdrawal target is hit (if any). */
  earliestFireAge: number | null
  /**
   * Age when the lowest withdrawal-rate target is hit (hardest FI / smallest SWR).
   * Used for chart buffer when expected life is not set.
   */
  lowestRateFireAge: number | null
  /** Suggested chart end age (expected life, or FI@lowest rate + 5 years). */
  chartEndAge: number
  maxYears: number
  targets: FireTargetResult[]
  earliestYearsToFire: number | null
  projection: FireYearPoint[]
  notes: string[]
}
