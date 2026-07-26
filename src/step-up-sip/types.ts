/** Inputs for a monthly SIP that steps up once per year. */
export interface StepUpSipInput {
  /** Starting monthly contribution (₹). */
  monthlySip: number
  /** Expected annual return, percent (e.g. 12 = 12%). */
  annualReturnPercent: number
  /** Investment horizon in whole years. */
  years: number
  /**
   * Annual increase to the SIP amount, percent.
   * Applied at the start of each new year after year 1 (0 = flat SIP).
   */
  stepUpPercent: number
  /** Optional lump sum / existing corpus at t=0 (₹). */
  initialCorpus?: number
  /**
   * Expected inflation % p.a. Used to report purchasing-power (real) values.
   * 0 = no deflation.
   */
  inflationPercent?: number
}

export interface StepUpSipYearPoint {
  year: number
  /** Monthly SIP used during this year (nominal). */
  monthlySip: number
  /** Contributions added this year (nominal). */
  investedThisYear: number
  /** Cumulative SIP contributions (excl. initial corpus), nominal. */
  totalInvested: number
  /**
   * Cumulative SIP contributions in today’s ₹
   * (each payment deflated by inflation from its payment month).
   */
  totalInvestedReal: number
  /** Portfolio value at year end (nominal). */
  corpus: number
  /** corpus − totalInvested − initialCorpus (nominal). */
  gains: number
  /** Corpus in today's ₹: corpus / (1 + inflation)^year. */
  corpusReal: number
  /**
   * Real gains: corpusReal − totalInvestedReal − initialCorpus
   * (all terms in today’s ₹).
   */
  gainsReal: number
}

export interface StepUpSipBreakdown {
  monthlySip: number
  annualReturnPercent: number
  years: number
  stepUpPercent: number
  initialCorpus: number
  inflationPercent: number
  /** Final estimated value (nominal). */
  maturityValue: number
  /** Maturity in today's rupees: maturity / (1+inf)^years. */
  maturityValueReal: number
  /** Sum of all SIP contributions (not including initial corpus). */
  totalInvested: number
  /**
   * Sum of SIP contributions in today’s ₹
   * (each month’s SIP / (1+inf)^(month/12)).
   */
  totalInvestedReal: number
  /** initialCorpus + totalInvested (nominal). */
  totalOutlay: number
  /** initialCorpus + totalInvestedReal (today’s ₹). */
  totalOutlayReal: number
  /** maturityValue − totalOutlay. */
  estimatedGains: number
  /** maturityValueReal − totalOutlayReal (both in today’s ₹). */
  estimatedGainsReal: number
  /** Final monthly SIP after all step-ups. */
  finalMonthlySip: number
  /** Maturity if step-up were 0 (same other inputs). */
  flatSipMaturityValue: number
  yearly: StepUpSipYearPoint[]
  notes: string[]
}
