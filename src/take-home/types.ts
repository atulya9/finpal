import type { AgeCategory } from '@/tax-engine'

export interface TakeHomeInput {
  /** Annual cost to company (₹). */
  annualCtc: number
  /** Monthly basic salary (₹). */
  monthlyBasic: number
  /** Employee PF contribution per month (₹). */
  employeePfMonthly: number
  /** Employer PF contribution per month, counted in CTC but not cash (₹). */
  employerPfMonthly: number
  /**
   * Other monthly cash income outside CTC (side income, etc.).
   * Added to cash earnings and taxable salary for TDS.
   */
  otherIncomeMonthly: number
  /** Employer NPS per month (in CTC, not cash; annual amount used for 80CCD(2)). */
  employerNpsMonthly: number
  /** Annual professional tax (₹). Split evenly across 12 months for payroll. */
  professionalTaxAnnual: number
  /** Auto ESI when wages ≤ ceiling. */
  esiEnabled: boolean
  ageCategory: AgeCategory
  /** Apply standard deduction when computing TDS. */
  applyStandardDeduction: boolean
  /** Employer NPS annual contribution for 80CCD(2) tax deduction. */
  employerNpsAnnual?: number
}

export interface TakeHomeBreakdown {
  annualCtc: number
  monthlyCtc: number
  /** Cash earnings from CTC structure (before other income). */
  monthlyGrossFromCtc: number
  /** Other cash income (monthly). */
  otherIncomeMonthly: number
  /** Total cash earnings before employee deductions. */
  monthlyGross: number
  annualGross: number
  monthlyBasic: number
  monthlyOtherAllowance: number
  employeePfMonthly: number
  employerPfMonthly: number
  employerNpsMonthly: number
  employeeEsiMonthly: number
  employerEsiMonthly: number
  professionalTaxMonthly: number
  professionalTaxAnnual: number
  /** Annual income tax (incl. cess) used for TDS estimate — always new regime. */
  annualIncomeTax: number
  monthlyTds: number
  monthlyTakeHome: number
  annualTakeHome: number
  notes: string[]
}
