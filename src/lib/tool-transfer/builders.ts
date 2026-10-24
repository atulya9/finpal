/**
 * Build handoff payloads from source tool values.
 */

import type { CapitalGainsBreakdown } from '@/capital-gains'
import { hraFormToCompact, hraFormToNpsBasicAndDa } from '@/components/hra/mapping'
import type { HraFormValues } from '@/components/hra/schema'
import type { StepUpSipFormValues } from '@/components/step-up-sip/schema'
import type { TakeHomeFormValues } from '@/components/take-home/schema'
import { formatInr, formatMonthsAsYearsMonths } from '@/lib/format'
import type { LoanPrepaymentInput, PrepaymentImpact } from '@/loan-emi'
import type {
  FireTransferExpense,
  FireTransferInvestment,
  ToolTransfer,
} from './types'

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
  const compact = hraFormToCompact(values)
  return {
    version: 1,
    source: 'hra',
    target: 'income-tax',
    createdAt: new Date().toISOString(),
    summary: `HRA ${formatInr(compact.hraReceived)}, rent ${formatInr(compact.rentPaid)}`,
    fields: {
      hraReceived: compact.hraReceived,
      rentPaid: compact.rentPaid,
      basicAndDa: compact.basicAndDa,
      npsBasicAndDa: hraFormToNpsBasicAndDa(values),
      isMetro: compact.isMetro,
    },
  }
}

/**
 * Build capital-gains → income-tax transfer.
 * Equity LTCG after set-off (before §112A exemption) → ltcg112A;
 * non-equity STCG → slabCapitalGains (slab rates);
 * equity STCG + non-equity LTCG → otherCapitalGains (simplified in the tax engine).
 */
export function buildCapitalGainsToIncomeTaxTransfer(
  breakdown: CapitalGainsBreakdown,
): IncomeTaxHandoff {
  const ltcg112A = Math.max(0, Math.round(breakdown.equityLtcg))
  const otherCapitalGains = Math.max(
    0,
    Math.round(breakdown.equityStcg + breakdown.otherLtcg),
  )
  const slabCapitalGains = Math.max(0, Math.round(breakdown.otherStcg))
  return {
    version: 1,
    source: 'capital-gains',
    target: 'income-tax',
    createdAt: new Date().toISOString(),
    summary: `Equity LTCG ${formatInr(ltcg112A)}, other CG ${formatInr(otherCapitalGains)}, slab-rate STCG ${formatInr(slabCapitalGains)}`,
    fields: {
      ltcg112A,
      otherCapitalGains,
      slabCapitalGains,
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
      npsBasicAndDa: values.basicAnnual,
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
