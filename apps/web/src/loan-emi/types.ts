/** How prepayments affect the remaining schedule. */
export type PrepaymentImpact = 'reduceTenure' | 'reduceEmi'

/** Fixed-EMI reducing-balance loan inputs. */
export interface LoanEmiInput {
  /** Loan principal (₹). */
  principal: number
  /** Annual interest rate, percent (e.g. 8.5). */
  annualRatePercent: number
  /** Tenure in whole months (years × 12 + extra months). */
  tenureMonths: number
  /** Optional part-prepayments (principal reductions). */
  prepayments?: LoanPrepaymentInput[]
  /**
   * After each prepayment:
   * - reduceTenure: keep EMI fixed; loan may close early (default)
   * - reduceEmi: recalculate EMI so the original end date is kept
   */
  prepaymentImpact?: PrepaymentImpact
}

/**
 * Additional principal payment(s).
 * - every: repeat every N months from loan start (months N, 2N, 3N, …)
 * - after: single payment at absolute year+month from loan start (year 1, month 6 = month 6)
 */
export interface LoanPrepaymentInput {
  id: string
  label: string
  amount: number
  schedule: 'every' | 'after'
  /** Interval in months when schedule is `every` (e.g. 12 = each year). */
  everyMonths?: number
  /** 1-based year from loan start (`after` only). */
  atYear?: number
  /** 1–12 month within that year (`after` only). */
  atMonth?: number
}

export interface LoanEmiMonthRow {
  month: number
  /** Calendar year index from start (1-based). */
  year: number
  emi: number
  principalComponent: number
  interestComponent: number
  /** Extra principal paid this month (prepayment). */
  prepayment: number
  balanceAfter: number
}

export interface LoanEmiYearRow {
  year: number
  principalPaid: number
  interestPaid: number
  prepaymentPaid: number
  totalPaid: number
  /** Outstanding principal at year end. */
  balanceAfter: number
}

export interface LoanEmiBreakdown {
  principal: number
  annualRatePercent: number
  tenureMonths: number
  tenureYears: number
  tenureExtraMonths: number
  monthlyRate: number
  /**
   * Original monthly EMI from principal + full tenure (before prepayment impact).
   * With reduceEmi + prepays, later months use a lower instalment — see revisedEmi.
   */
  emi: number
  /**
   * EMI after the last prepayment recalculation (reduceEmi), or same as emi (reduceTenure).
   */
  revisedEmi: number
  /** How prepayments were applied. */
  prepaymentImpact: PrepaymentImpact
  /** Months until balance clears (may be shorter when reduceTenure). */
  monthsToClose: number
  totalPayment: number
  totalInterest: number
  totalPrepayments: number
  /** Interest if no prepayments (same P, rate, scheduled tenure). */
  interestWithoutPrepayments: number
  /** Max(0, interestWithout − totalInterest). */
  interestSaved: number
  monthly: LoanEmiMonthRow[]
  yearly: LoanEmiYearRow[]
  notes: string[]
  /**
   * Soft warnings (e.g. prepayment scheduled after tenure).
   * Not errors — calculation still runs; those lines may have no effect.
   */
  warnings: string[]
}
