/**
 * One-shot cross-tool handoffs.
 * Payload lives in localStorage until the target tool consumes it (on-device only).
 */

import type { AdvanceTaxFormValues } from '@/components/advance-tax/schema'
import type { CalculatorFormValues } from '@/components/calculator/schema'
import {
  newExpenseLine,
  newInvestmentLine,
  type ExpenseLineForm,
  type FireFormValues,
  type InvestmentLineForm,
} from '@/components/fire/schema'
import type { StepUpSipFormValues } from '@/components/step-up-sip/schema'
import type { CapitalGainsBreakdown } from '@/capital-gains'
import type { HraFormValues } from '@/components/hra/schema'
import type { TakeHomeFormValues } from '@/components/take-home/schema'
import { formatInr, formatMonthsAsYearsMonths } from '@/lib/format'
import type { LoanPrepaymentInput, PrepaymentImpact } from '@/loan-emi'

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

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isNonNegNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

function isToolId(v: unknown): v is ToolId {
  return typeof v === 'string' && v in TOOL_LABELS
}

/** Normalize once | every | legacy monthly/annual → form frequency + everyMonths. */
function parseFireFrequency(
  raw: Record<string, unknown>,
): { frequency: 'once' | 'every'; everyMonths: number } | null {
  const em =
    typeof raw.everyMonths === 'number' && Number.isFinite(raw.everyMonths) && raw.everyMonths >= 1
      ? Math.floor(raw.everyMonths)
      : null
  if (raw.frequency === 'once') return { frequency: 'once', everyMonths: 1 }
  if (raw.frequency === 'every') return { frequency: 'every', everyMonths: em ?? 1 }
  if (raw.frequency === 'monthly') return { frequency: 'every', everyMonths: em ?? 1 }
  if (raw.frequency === 'annual') return { frequency: 'every', everyMonths: em ?? 12 }
  return null
}

/** Optional “ends after” years/months from a handoff line (null = open / omitted). */
function parseEndAfter(raw: Record<string, unknown>): {
  endAfterYears: number | null
  endAfterMonths: number | null
} {
  const years =
    raw.endAfterYears == null
      ? null
      : isNonNegNumber(raw.endAfterYears)
        ? Math.floor(raw.endAfterYears)
        : null
  const months =
    raw.endAfterMonths == null
      ? null
      : isNonNegNumber(raw.endAfterMonths) && raw.endAfterMonths <= 11
        ? Math.floor(raw.endAfterMonths)
        : null
  return { endAfterYears: years, endAfterMonths: months }
}

function parseFireInvestment(raw: unknown): FireTransferInvestment | null {
  if (!isRecord(raw)) return null
  if (typeof raw.label !== 'string') return null
  if (!isNonNegNumber(raw.amount)) return null
  const freq = parseFireFrequency(raw)
  if (!freq) return null
  if (!isNonNegNumber(raw.returnPercent)) return null
  if (!isNonNegNumber(raw.stepUpPercent)) return null
  const ends = parseEndAfter(raw)
  return {
    label: raw.label,
    amount: raw.amount,
    frequency: freq.frequency,
    everyMonths: freq.everyMonths,
    returnPercent: raw.returnPercent,
    stepUpPercent: raw.stepUpPercent,
    endAfterYears: ends.endAfterYears,
    endAfterMonths: ends.endAfterMonths,
  }
}

function parseFireExpense(raw: unknown): FireTransferExpense | null {
  if (!isRecord(raw)) return null
  if (typeof raw.label !== 'string') return null
  if (!isNonNegNumber(raw.amount)) return null
  const freq = parseFireFrequency(raw)
  if (!freq) return null
  if (!isNonNegNumber(raw.inflationPercent)) return null
  if (!isNonNegNumber(raw.yearsFromNow)) return null
  const ends = parseEndAfter(raw)
  return {
    label: raw.label,
    amount: raw.amount,
    frequency: freq.frequency,
    everyMonths: freq.everyMonths,
    inflationPercent: raw.inflationPercent,
    yearsFromNow: raw.yearsFromNow,
    endAfterYears: ends.endAfterYears,
    endAfterMonths: ends.endAfterMonths,
  }
}

/** Validate and narrow a raw payload (e.g. from localStorage). */
export function parseToolTransfer(raw: unknown): ToolTransfer | null {
  if (!isRecord(raw)) return null
  if (raw.version !== 1) return null
  if (!isToolId(raw.source)) return null
  if (typeof raw.createdAt !== 'string' || !raw.createdAt) return null
  if (typeof raw.summary !== 'string') return null
  if (!isRecord(raw.fields)) return null

  if (raw.target === 'advance-tax') {
    if (!isNonNegNumber(raw.fields.estimatedTotalTax)) return null
    return {
      version: 1,
      source: raw.source,
      target: 'advance-tax',
      createdAt: raw.createdAt,
      summary: raw.summary,
      fields: { estimatedTotalTax: raw.fields.estimatedTotalTax },
    }
  }

  if (raw.target === 'income-tax') {
    const fields: IncomeTaxTransferFields = {}
    const f = raw.fields

    if (isNonNegNumber(f.salaryIncome)) fields.salaryIncome = f.salaryIncome
    if (f.ageCategory === 'below60' || f.ageCategory === 'senior' || f.ageCategory === 'superSenior') {
      fields.ageCategory = f.ageCategory
    }
    if (isNonNegNumber(f.professionalTax)) fields.professionalTax = f.professionalTax
    if (isNonNegNumber(f.section80Ccd2)) fields.section80Ccd2 = f.section80Ccd2
    if (isNonNegNumber(f.hraReceived)) fields.hraReceived = f.hraReceived
    if (isNonNegNumber(f.rentPaid)) fields.rentPaid = f.rentPaid
    if (isNonNegNumber(f.basicAndDa)) fields.basicAndDa = f.basicAndDa
    if (typeof f.isMetro === 'boolean') fields.isMetro = f.isMetro
    if (isNonNegNumber(f.ltcg112A)) fields.ltcg112A = f.ltcg112A
    if (isNonNegNumber(f.otherCapitalGains)) fields.otherCapitalGains = f.otherCapitalGains

    if (Object.keys(fields).length === 0) return null

    return {
      version: 1,
      source: raw.source,
      target: 'income-tax',
      createdAt: raw.createdAt,
      summary: raw.summary,
      fields,
    }
  }

  if (raw.target === 'fire') {
    const investments: FireTransferInvestment[] = []
    if (Array.isArray(raw.fields.investments)) {
      for (const item of raw.fields.investments) {
        const inv = parseFireInvestment(item)
        if (inv && inv.amount > 0) investments.push(inv)
      }
    }
    const expenses: FireTransferExpense[] = []
    if (Array.isArray(raw.fields.expenses)) {
      for (const item of raw.fields.expenses) {
        const exp = parseFireExpense(item)
        if (exp && exp.amount > 0) expenses.push(exp)
      }
    }
    if (investments.length === 0 && expenses.length === 0) return null
    return {
      version: 1,
      source: raw.source,
      target: 'fire',
      createdAt: raw.createdAt,
      summary: raw.summary,
      fields: {
        ...(investments.length > 0 ? { investments } : {}),
        ...(expenses.length > 0 ? { expenses } : {}),
      },
    }
  }

  return null
}

export function writeToolTransfer(transfer: ToolTransfer): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(TOOL_TRANSFER_STORAGE_KEY, JSON.stringify(transfer))
  } catch {
    // Quota / private mode — ignore
  }
}

/**
 * Read and remove a pending transfer for `target`.
 * Returns null if missing, corrupt, or for a different target.
 */
export function consumeToolTransfer(
  target: 'advance-tax',
): Extract<ToolTransfer, { target: 'advance-tax' }> | null
export function consumeToolTransfer(
  target: 'income-tax',
): Extract<ToolTransfer, { target: 'income-tax' }> | null
export function consumeToolTransfer(
  target: 'fire',
): Extract<ToolTransfer, { target: 'fire' }> | null
export function consumeToolTransfer(
  target: ToolTransfer['target'],
): ToolTransfer | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(TOOL_TRANSFER_STORAGE_KEY)
    if (!raw) return null
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      localStorage.removeItem(TOOL_TRANSFER_STORAGE_KEY)
      return null
    }
    const transfer = parseToolTransfer(parsed)
    // Always clear so a stale/wrong-target payload does not stick forever
    localStorage.removeItem(TOOL_TRANSFER_STORAGE_KEY)
    if (!transfer || transfer.target !== target) return null
    return transfer
  } catch {
    return null
  }
}

export function clearToolTransfer(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(TOOL_TRANSFER_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasPendingToolTransfer(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(TOOL_TRANSFER_STORAGE_KEY) != null
}

export function toConsumedNotice(transfer: ToolTransfer): ConsumedTransfer {
  return {
    source: transfer.source,
    sourceLabel: TOOL_LABELS[transfer.source],
    summary: transfer.summary,
  }
}

export function applyAdvanceTaxTransfer(
  base: AdvanceTaxFormValues,
  transfer: Extract<ToolTransfer, { target: 'advance-tax' }>,
): AdvanceTaxFormValues {
  return {
    ...base,
    estimatedTotalTax: transfer.fields.estimatedTotalTax,
  }
}

export function applyIncomeTaxTransfer(
  base: CalculatorFormValues,
  transfer: Extract<ToolTransfer, { target: 'income-tax' }>,
): CalculatorFormValues {
  return {
    ...base,
    ...transfer.fields,
  }
}

/** Append transferred investment/expense lines (new ids) onto the current FIRE form. */
export function applyFireTransfer(
  base: FireFormValues,
  transfer: Extract<ToolTransfer, { target: 'fire' }>,
): FireFormValues {
  const invIn = transfer.fields.investments ?? []
  const expIn = transfer.fields.expenses ?? []
  const appendedInv = invIn.map((inv) =>
    newInvestmentLine({
      label: inv.label,
      amount: inv.amount,
      frequency: inv.frequency,
      everyMonths: inv.everyMonths,
      returnPercent: inv.returnPercent,
      stepUpPercent: inv.stepUpPercent,
      endAfterYears: inv.endAfterYears ?? null,
      endAfterMonths: inv.endAfterMonths ?? null,
    }),
  )
  const appendedExp = expIn.map((exp) =>
    newExpenseLine({
      label: exp.label,
      amount: exp.amount,
      frequency: exp.frequency,
      everyMonths: exp.everyMonths,
      inflationPercent: exp.inflationPercent,
      yearsFromNow: exp.yearsFromNow,
      endAfterYears: exp.endAfterYears ?? null,
      endAfterMonths: exp.endAfterMonths ?? null,
    }),
  )
  return {
    ...base,
    investments:
      appendedInv.length > 0 ? [...base.investments, ...appendedInv] : base.investments,
    expenses: appendedExp.length > 0 ? [...base.expenses, ...appendedExp] : base.expenses,
  }
}

type AdvanceTaxHandoff = Extract<ToolTransfer, { target: 'advance-tax' }>
type IncomeTaxHandoff = Extract<ToolTransfer, { target: 'income-tax' }>
type FireHandoff = Extract<ToolTransfer, { target: 'fire' }>

/** Build income-tax → advance-tax transfer from recommended (or either) regime tax. */
export function buildIncomeTaxToAdvanceTaxTransfer(totalTax: number): AdvanceTaxHandoff {
  const amount = Math.max(0, Math.round(totalTax))
  return {
    version: 1,
    source: 'income-tax',
    target: 'advance-tax',
    createdAt: new Date().toISOString(),
    summary: `Estimated tax ${formatInr(amount)} from the income tax calculator`,
    fields: { estimatedTotalTax: amount },
  }
}

/** Build HRA → income-tax transfer (salary exemption inputs). */
export function buildHraToIncomeTaxTransfer(values: HraFormValues): IncomeTaxHandoff {
  const basicAndDa =
    values.basicAnnual + values.dearnessAllowanceAnnual + values.commissionAnnual
  return {
    version: 1,
    source: 'hra',
    target: 'income-tax',
    createdAt: new Date().toISOString(),
    summary: `HRA ${formatInr(values.hraReceivedAnnual)}, rent ${formatInr(values.rentPaidAnnual)}`,
    fields: {
      hraReceived: values.hraReceivedAnnual,
      rentPaid: values.rentPaidAnnual,
      basicAndDa,
      isMetro: values.cityType === 'metro',
    },
  }
}

/**
 * Build capital-gains → income-tax transfer.
 * Equity LTCG after set-off (before §112A exemption) → ltcg112A;
 * remaining positive buckets → otherCapitalGains (simplified in the tax engine).
 */
export function buildCapitalGainsToIncomeTaxTransfer(
  breakdown: CapitalGainsBreakdown,
): IncomeTaxHandoff {
  const ltcg112A = Math.max(0, Math.round(breakdown.equityLtcg))
  const otherCapitalGains = Math.max(
    0,
    Math.round(breakdown.equityStcg + breakdown.otherStcg + breakdown.otherLtcg),
  )
  return {
    version: 1,
    source: 'capital-gains',
    target: 'income-tax',
    createdAt: new Date().toISOString(),
    summary: `Equity LTCG ${formatInr(ltcg112A)}, other CG ${formatInr(otherCapitalGains)}`,
    fields: {
      ltcg112A,
      otherCapitalGains,
    },
  }
}

/** Build take-home → income-tax transfer (salary-oriented fields). */
export function buildTakeHomeToIncomeTaxTransfer(values: TakeHomeFormValues): IncomeTaxHandoff {
  return {
    version: 1,
    source: 'take-home',
    target: 'income-tax',
    createdAt: new Date().toISOString(),
    summary: `CTC ${formatInr(values.annualCtc)} as salary income`,
    fields: {
      salaryIncome: values.annualCtc,
      ageCategory: values.ageCategory,
      professionalTax: values.professionalTaxAnnual,
      section80Ccd2: values.employerNpsAnnual,
    },
  }
}

/** Build step-up SIP → FIRE transfer (append investment lines). */
export function buildStepUpSipToFireTransfer(values: StepUpSipFormValues): FireHandoff {
  const ret = values.annualReturnPercent ?? 0
  const step = values.stepUpPercent ?? 0
  const investments: FireTransferInvestment[] = []
  if (values.initialCorpus > 0) {
    investments.push({
      label: 'Step-up SIP · existing corpus',
      amount: values.initialCorpus,
      frequency: 'once',
      returnPercent: ret,
      stepUpPercent: 0,
    })
  }
  if (values.monthlySip > 0) {
    investments.push({
      label: 'Step-up SIP',
      amount: values.monthlySip,
      frequency: 'every',
      everyMonths: 1,
      returnPercent: ret,
      stepUpPercent: step,
    })
  }
  const summaryParts: string[] = []
  if (values.monthlySip > 0) {
    summaryParts.push(`${formatInr(values.monthlySip)}/mo SIP @ ${step}% step-up`)
  }
  if (values.initialCorpus > 0) {
    summaryParts.push(`corpus ${formatInr(values.initialCorpus)}`)
  }
  return {
    version: 1,
    source: 'step-up-sip',
    target: 'fire',
    createdAt: new Date().toISOString(),
    summary: summaryParts.join(' · ') || 'Step-up SIP plan',
    fields: { investments },
  }
}

/**
 * Inputs for Loan EMI → FIRE handoff.
 * Prepayments map 1:1 into FIRE once / every-N expense lines.
 * Recurring EMI (and recurring prepays) end after the loan horizon
 * (`monthsToClose`, else scheduled `tenureMonths`).
 */
export type LoanEmiToFireTransferInput = {
  /** Monthly EMI to hand off (use revised EMI when reduce-EMI mode applies). */
  emi: number
  principal: number
  prepayments?: LoanPrepaymentInput[]
  /** Actual months until principal is cleared (from compute). */
  monthsToClose?: number
  /** Scheduled tenure in months (fallback when monthsToClose unset). */
  tenureMonths?: number
  totalPrepayments?: number
  interestSaved?: number
  prepaymentImpact?: PrepaymentImpact
}

export type LoanPrepayFireMapResult = {
  expense: FireTransferExpense | null
  /** Reserved for approximate mappings (none for once/every-N). */
  note?: string
}

/** Resolve loan horizon in months for FIRE “ends after” (null = open-ended). */
export function loanHorizonMonths(input: {
  monthsToClose?: number
  tenureMonths?: number
}): number | null {
  const close =
    input.monthsToClose != null && Number.isFinite(input.monthsToClose)
      ? Math.floor(input.monthsToClose)
      : 0
  if (close > 0) return close
  const tenure =
    input.tenureMonths != null && Number.isFinite(input.tenureMonths)
      ? Math.floor(input.tenureMonths)
      : 0
  return tenure > 0 ? tenure : null
}

/** Split total months into FIRE endAfter years + remainder months (0–11). */
export function endAfterFromMonths(totalMonths: number): {
  endAfterYears: number
  endAfterMonths: number
} {
  const m = Math.max(0, Math.floor(totalMonths))
  return {
    endAfterYears: Math.floor(m / 12),
    endAfterMonths: m % 12,
  }
}

/**
 * Map one loan prepayment into a FIRE expense line.
 * - after → once @ yearsFromNow from year+month
 * - every N mo → every + everyMonths: N (exact); optional end after loan horizon
 * Zero amounts return null expense.
 */
export function mapLoanPrepaymentToFireExpense(
  p: LoanPrepaymentInput,
  options?: { durationMonths?: number | null },
): LoanPrepayFireMapResult {
  const amount = Math.max(0, Math.round(p.amount))
  if (amount <= 0) return { expense: null }

  const labelBase = p.label?.trim() || 'Loan prepayment'
  const horizon =
    options?.durationMonths != null && options.durationMonths > 0
      ? Math.floor(options.durationMonths)
      : null
  const ends = horizon != null ? endAfterFromMonths(horizon) : null

  if (p.schedule === 'after') {
    const y = Math.max(1, Math.floor(p.atYear ?? 1))
    const mo = Math.min(12, Math.max(1, Math.floor(p.atMonth ?? 1)))
    const instalmentMonth = (y - 1) * 12 + mo
    // Drop one-time prepays that fall after the loan is already closed.
    if (horizon != null && instalmentMonth > horizon) {
      return { expense: null }
    }
    const yearsFromNow = Math.max(0, Math.floor((instalmentMonth - 1) / 12))
    return {
      expense: {
        label: `${labelBase} (one-time)`,
        amount,
        frequency: 'once',
        inflationPercent: 0,
        yearsFromNow,
      },
    }
  }

  // schedule === 'every' — FIRE supports every-N months directly
  const every = Math.max(1, Math.floor(p.everyMonths ?? 12))
  const label =
    every === 1
      ? `${labelBase} (monthly)`
      : every === 12
        ? `${labelBase} (annual)`
        : `${labelBase} (every ${every} mo)`

  return {
    expense: {
      label,
      amount,
      frequency: 'every',
      everyMonths: every,
      inflationPercent: 0,
      yearsFromNow: 0,
      endAfterYears: ends?.endAfterYears ?? null,
      endAfterMonths: ends?.endAfterMonths ?? null,
    },
  }
}

/**
 * Build loan EMI → FIRE transfer.
 * Monthly EMI (every 1 mo, inflation 0%) plus prepayment lines; recurring
 * outflows end after the loan horizon so FIRE does not run EMI forever.
 */
export function buildLoanEmiToFireTransfer(input: LoanEmiToFireTransferInput): FireHandoff {
  const emi = Math.max(0, Math.round(input.emi))
  const principal = Math.max(0, Math.round(input.principal))
  const expenses: FireTransferExpense[] = []
  const mapNotes: string[] = []
  const horizon = loanHorizonMonths(input)
  const ends = horizon != null ? endAfterFromMonths(horizon) : null

  if (emi > 0) {
    expenses.push({
      label: 'Loan EMI',
      amount: emi,
      frequency: 'every',
      everyMonths: 1,
      inflationPercent: 0,
      yearsFromNow: 0,
      endAfterYears: ends?.endAfterYears ?? null,
      endAfterMonths: ends?.endAfterMonths ?? null,
    })
  }

  for (const p of input.prepayments ?? []) {
    const mapped = mapLoanPrepaymentToFireExpense(p, { durationMonths: horizon })
    if (mapped.expense) expenses.push(mapped.expense)
    if (mapped.note) mapNotes.push(mapped.note)
  }

  const summaryParts: string[] = []
  if (emi > 0) {
    if (horizon != null) {
      summaryParts.push(
        `Loan EMI ${formatInr(emi)}/mo for ${formatMonthsAsYearsMonths(horizon)}`,
      )
    } else {
      summaryParts.push(`Loan EMI ${formatInr(emi)}/mo`)
    }
  }
  summaryParts.push(`principal ${formatInr(principal)}`)

  const prepayLines = (input.prepayments ?? []).filter((p) => p.amount > 0).length
  if (prepayLines > 0) {
    summaryParts.push(
      `${prepayLines} prepayment line${prepayLines === 1 ? '' : 's'} → FIRE expenses`,
    )
  }
  if ((input.totalPrepayments ?? 0) > 0) {
    summaryParts.push(`prepays ${formatInr(input.totalPrepayments!)}`)
  }
  if ((input.interestSaved ?? 0) > 0) {
    summaryParts.push(`interest saved ~${formatInr(input.interestSaved!)}`)
  }
  if (
    horizon != null &&
    input.tenureMonths != null &&
    input.monthsToClose != null &&
    input.monthsToClose > 0 &&
    input.monthsToClose < input.tenureMonths
  ) {
    summaryParts.push(`closes early (scheduled ${formatMonthsAsYearsMonths(input.tenureMonths)})`)
  }
  if (mapNotes.length > 0) {
    summaryParts.push(mapNotes.join(' '))
  }

  return {
    version: 1,
    source: 'loan-emi',
    target: 'fire',
    createdAt: new Date().toISOString(),
    summary: summaryParts.join(' · '),
    fields: { expenses },
  }
}
