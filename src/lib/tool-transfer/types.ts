/**
 * Tool transfer payload types (handoff fields).
 * Tool ids / labels / paths live in `@/tools/registry`.
 */

import type { CalculatorFormValues } from '@/components/income-tax/schema'
import type {
  ExpenseLineForm,
  InvestmentLineForm,
} from '@/components/fire/schema'
import type { ToolId } from '@/tools/registry'

export type { ToolId }
export {
  TOOL_LABELS,
  TOOL_PATHS,
  isToolId,
} from '@/tools/registry'

export const TOOL_TRANSFER_STORAGE_KEY = 'finpal-tool-transfer'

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
    what: 'HRA / rent / Rule 2A salary → exemptions; basic+DA → 80CCD(2) base',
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
    | 'npsBasicAndDa'
    | 'hraReceived'
    | 'rentPaid'
    | 'basicAndDa'
    | 'isMetro'
    | 'ltcg112A'
    | 'otherCapitalGains'
    | 'slabCapitalGains'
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
