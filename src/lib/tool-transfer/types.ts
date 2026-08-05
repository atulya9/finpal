/**
 * Tool ids, labels, paths, and transfer payload types.
 */

import type { CalculatorFormValues } from '@/components/income-tax/schema'
import type {
  ExpenseLineForm,
  InvestmentLineForm,
} from '@/components/fire/schema'

export const TOOL_TRANSFER_STORAGE_KEY = 'finpal-tool-transfer'

export type ToolId =
  | 'income-tax'
  | 'take-home'
  | 'hra'
  | 'capital-gains'
  | 'advance-tax'
  | 'fire'
  | 'step-up-sip'
  | 'loan-emi'

export const TOOL_LABELS: Record<ToolId, string> = {
  'income-tax': 'Income tax',
  'take-home': 'Take-home salary',
  hra: 'HRA exemption',
  'capital-gains': 'Capital gains',
  'advance-tax': 'Advance tax',
  fire: 'FIRE calculator',
  'step-up-sip': 'Step-up SIP',
  'loan-emi': 'Loan EMI',
}

export const TOOL_PATHS: Record<ToolId, string> = {
  'income-tax': '/tools/income-tax',
  'take-home': '/tools/take-home',
  hra: '/tools/hra',
  'capital-gains': '/tools/capital-gains',
  'advance-tax': '/tools/advance-tax',
  fire: '/tools/fire',
  'step-up-sip': '/tools/step-up-sip',
  'loan-emi': '/tools/loan-emi',
}

/** Documented handoff paths (source → target). */
export const HANDOFF_PATHS: ReadonlyArray<{ source: ToolId; target: ToolId; what: string }> = [
  {
    source: 'income-tax',
    target: 'advance-tax',
    what: 'Recommended regime total tax → estimated annual tax',
  },
  {
    source: 'hra',
    target: 'income-tax',
    what: 'HRA / rent / basic → salary exemption fields',
  },
  {
    source: 'capital-gains',
    target: 'income-tax',
    what: 'Equity LTCG + other CG → capital gains fields',
  },
  {
    source: 'take-home',
    target: 'income-tax',
    what: 'CTC, age, PT, employer NPS → salary & 80CCD(2)',
  },
  {
    source: 'step-up-sip',
    target: 'fire',
    what: 'SIP (+ optional corpus) → FIRE investment lines',
  },
  {
    source: 'loan-emi',
    target: 'fire',
    what: 'Monthly EMI + prepayments → FIRE expense lines (Phase A)',
  },
]

export type AdvanceTaxTransferFields = {
  estimatedTotalTax: number
}

export type IncomeTaxTransferFields = Partial<
  Pick<
    CalculatorFormValues,
    | 'salaryIncome'
    | 'ageCategory'
    | 'professionalTax'
    | 'section80Ccd2'
    | 'hraReceived'
    | 'rentPaid'
    | 'basicAndDa'
    | 'isMetro'
    | 'ltcg112A'
    | 'otherCapitalGains'
  >
>

/** Investment lines to append into the FIRE calculator (ids assigned on apply). */
export type FireTransferInvestment = {
  label: string
  amount: number
  frequency: InvestmentLineForm['frequency']
  /** Interval months when frequency is `every` (1 = monthly, 12 = annual). */
  everyMonths?: number
  returnPercent: number
  stepUpPercent: number
  /** Optional “ends after” for recurring contributions (#19). */
  endAfterYears?: number | null
  endAfterMonths?: number | null
}

/** Expense lines to append into the FIRE calculator (ids assigned on apply). */
export type FireTransferExpense = {
  label: string
  amount: number
  frequency: ExpenseLineForm['frequency']
  /** Interval months when frequency is `every` (1 = monthly, 12 = annual). */
  everyMonths?: number
  inflationPercent: number
  yearsFromNow: number
  /** Optional “ends after” for recurring spend (#19). */
  endAfterYears?: number | null
  endAfterMonths?: number | null
}

export type FireTransferFields = {
  investments?: FireTransferInvestment[]
  expenses?: FireTransferExpense[]
}

type TransferBase = {
  version: 1
  source: ToolId
  createdAt: string
  /** Short human summary shown on the target page. */
  summary: string
}

export type ToolTransfer =
  | (TransferBase & {
      target: 'advance-tax'
      fields: AdvanceTaxTransferFields
    })
  | (TransferBase & {
      target: 'income-tax'
      fields: IncomeTaxTransferFields
    })
  | (TransferBase & {
      target: 'fire'
      fields: FireTransferFields
    })

export type ConsumedTransfer = {
  source: ToolId
  sourceLabel: string
  summary: string
}
