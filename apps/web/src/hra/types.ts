/** City category for Rule 2A percentage of salary. */
export type HraCityType = 'metro' | 'nonMetro'

export interface HraInput {
  /** Annual basic salary (₹). */
  basicAnnual: number
  /**
   * Annual dearness allowance, if the terms of employment provide for it (₹).
   * Included in “salary” for Rule 2A.
   */
  dearnessAllowanceAnnual: number
  /**
   * Annual commission as a percentage of turnover (₹).
   * Included in “salary” for Rule 2A when applicable.
   */
  commissionAnnual: number
  /** Annual HRA received from employer (₹). */
  hraReceivedAnnual: number
  /** Annual rent paid for residential accommodation (₹). */
  rentPaidAnnual: number
  cityType: HraCityType
}

export interface HraBreakdown {
  /** Salary for Rule 2A = basic + DA + commission. */
  salaryForHra: number
  hraReceived: number
  rentPaid: number
  cityType: HraCityType
  /** Actual HRA received (leg 1). */
  actualHra: number
  /** Rent paid − 10% of salary (leg 2), floored at 0. */
  rentMinus10PercentSalary: number
  /** 50% (metro) or 40% (non-metro) of salary (leg 3). */
  percentOfSalary: number
  /** Least of the three legs — exempt under Section 10(13A). */
  exemptHra: number
  /** HRA that remains taxable. */
  taxableHra: number
  /** Which leg(s) equal the exempt amount. */
  limitingFactors: Array<'actualHra' | 'rentMinus10' | 'percentOfSalary'>
  notes: string[]
}
