import { z } from 'zod'
import type { FireInput } from '@/fire'

const moneyField = z
  .number({ error: 'Enter a valid amount' })
  .min(0, 'Cannot be negative')
  .max(1_000_000_000_000, 'Amount is too large')
  .finite()

/** Number field that may be cleared in the UI (null while empty). */
const optionalNumber = z.number().finite().nullable()

const optionalPercent = optionalNumber.refine(
  (v) => v == null || (v >= 0 && v <= 100),
  'Must be between 0 and 100',
)

const optionalAge = optionalNumber.refine(
  (v) => v == null || (v >= 0 && v <= 120),
  'Must be between 0 and 120',
)

const optionalYears = optionalNumber.refine(
  (v) => v == null || (v >= 0 && v <= 100),
  'Must be between 0 and 100',
)

/** Extra months for “ends after” (0–11); empty = null. */
const optionalEndMonths = optionalNumber.refine(
  (v) => v == null || (Number.isInteger(v) && v >= 0 && v <= 11),
  'Months must be 0–11',
)
function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function n(v: number | null | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/**
 * Form frequency: once | every (with everyMonths).
 * Legacy monthly/annual are rewritten by migrateFireFormRaw before parse.
 */
const frequencySchema = z.enum(['once', 'every'])

/** Interval months for `every` (1–120). Empty in UI = null; engine defaults to 1. */
const everyMonthsSchema = optionalNumber.refine(
  (v) => v == null || (Number.isInteger(v) && v >= 1 && v <= 120),
  'Must be 1–120 months',
)
export const investmentLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: moneyField,
  frequency: frequencySchema,
  everyMonths: everyMonthsSchema,
  returnPercent: optionalPercent,
  stepUpPercent: optionalPercent,
  /** “Ends after” — both empty = open-ended. */
  endAfterYears: optionalYears,
  endAfterMonths: optionalEndMonths,
})

export const expenseLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: moneyField,
  frequency: frequencySchema,
  everyMonths: everyMonthsSchema,
  inflationPercent: optionalPercent,
  yearsFromNow: optionalYears,
  endAfterYears: optionalYears,
  endAfterMonths: optionalEndMonths,
})
export const withdrawalRateSchema = z.object({
  id: z.string(),
  label: z.string(),
  ratePercent: optionalPercent,
})

export const fireFormSchema = z.object({
  currentAge: optionalAge,
  fireAge: optionalAge,
  expectedLife: optionalAge,
  investments: z.array(investmentLineSchema).min(1),
  expenses: z.array(expenseLineSchema).min(1),
  withdrawalRates: z.array(withdrawalRateSchema).min(1),
})

export type FireFormValues = z.infer<typeof fireFormSchema>
export type InvestmentLineForm = z.infer<typeof investmentLineSchema>
export type ExpenseLineForm = z.infer<typeof expenseLineSchema>
export type WithdrawalRateForm = z.infer<typeof withdrawalRateSchema>

/** Rewrite legacy monthly → every/1, annual → every/12; fill missing everyMonths/ends. */
export function migrateCashflowLine(raw: unknown): unknown {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const o = { ...(raw as Record<string, unknown>) }
  if (o.frequency === 'monthly') {
    o.frequency = 'every'
    if (o.everyMonths == null || o.everyMonths === '') o.everyMonths = 1
  } else if (o.frequency === 'annual') {
    o.frequency = 'every'
    if (o.everyMonths == null || o.everyMonths === '') o.everyMonths = 12
  }
  if (o.frequency === 'every' && (o.everyMonths == null || o.everyMonths === '')) {
    o.everyMonths = 1
  }
  if (o.frequency === 'once' && (o.everyMonths == null || o.everyMonths === '')) {
    o.everyMonths = 1
  }
  if (o.endAfterYears === undefined) o.endAfterYears = null
  if (o.endAfterMonths === undefined) o.endAfterMonths = null
  return o
}

/** Migrate saved form / handoff-shaped payloads before fireFormSchema.safeParse. */
export function migrateFireFormRaw(raw: unknown): unknown {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const o = raw as Record<string, unknown>
  return {
    ...o,
    investments: Array.isArray(o.investments)
      ? o.investments.map(migrateCashflowLine)
      : o.investments,
    expenses: Array.isArray(o.expenses) ? o.expenses.map(migrateCashflowLine) : o.expenses,
  }
}

/** safeParse after legacy frequency migration (localStorage load, tests). */
export function parseFireFormValues(raw: unknown) {
  return fireFormSchema.safeParse(migrateFireFormRaw(raw))
}

/** Accept legacy monthly/annual when building lines (handoffs / partials). */
function resolveFrequency(
  frequency: string | undefined,
  everyMonths: number | undefined,
): { frequency: 'once' | 'every'; everyMonths: number } {
  if (frequency === 'once') return { frequency: 'once', everyMonths: 1 }
  if (frequency === 'monthly') return { frequency: 'every', everyMonths: 1 }
  if (frequency === 'annual') {
    return {
      frequency: 'every',
      everyMonths:
        typeof everyMonths === 'number' && everyMonths >= 1
          ? Math.floor(everyMonths)
          : 12,
    }
  }
  // every (or unknown → treat as every)
  return {
    frequency: 'every',
    everyMonths:
      typeof everyMonths === 'number' && everyMonths >= 1
        ? Math.floor(everyMonths)
        : 1,
  }
}

export function newInvestmentLine(
  partial?: Partial<InvestmentLineForm> & { frequency?: string },
): InvestmentLineForm {
  const { frequency, everyMonths } = resolveFrequency(
    partial?.frequency,
    typeof partial?.everyMonths === 'number' ? partial.everyMonths : undefined,
  )
  return {
    id: partial?.id ?? newId('inv'),
    label: partial?.label ?? '',
    amount: partial?.amount ?? 50_000,
    frequency,
    everyMonths,
    returnPercent: partial?.returnPercent ?? 12,
    stepUpPercent: partial?.stepUpPercent ?? 5,
    endAfterYears: partial?.endAfterYears ?? null,
    endAfterMonths: partial?.endAfterMonths ?? null,
  }
}

export function newExpenseLine(
  partial?: Partial<ExpenseLineForm> & { frequency?: string },
): ExpenseLineForm {
  const { frequency, everyMonths } = resolveFrequency(
    partial?.frequency,
    typeof partial?.everyMonths === 'number' ? partial.everyMonths : undefined,
  )
  return {
    id: partial?.id ?? newId('exp'),
    label: partial?.label ?? '',
    amount: partial?.amount ?? 100_000,
    frequency,
    everyMonths,
    inflationPercent: partial?.inflationPercent ?? 6,
    yearsFromNow: partial?.yearsFromNow ?? 0,
    endAfterYears: partial?.endAfterYears ?? null,
    endAfterMonths: partial?.endAfterMonths ?? null,
  }
}

/**
 * Empty years+months → open-ended (null).
 * Otherwise total months = years×12 + months (0,0 stays open).
 */
export function durationMonthsFromEndAfter(
  frequency: 'once' | 'every',
  endAfterYears: number | null | undefined,
  endAfterMonths: number | null | undefined,
): number | null {
  if (frequency === 'once') return null
  if (endAfterYears == null && endAfterMonths == null) return null
  const y =
    typeof endAfterYears === 'number' && Number.isFinite(endAfterYears)
      ? Math.max(0, Math.floor(endAfterYears))
      : 0
  const m =
    typeof endAfterMonths === 'number' && Number.isFinite(endAfterMonths)
      ? Math.min(11, Math.max(0, Math.floor(endAfterMonths)))
      : 0
  const total = y * 12 + m
  return total > 0 ? total : null
}

export function newWithdrawalRate(
  partial?: Partial<WithdrawalRateForm>,
): WithdrawalRateForm {
  return {
    id: partial?.id ?? newId('wr'),
    label: partial?.label ?? '',
    ratePercent: partial?.ratePercent ?? 4,
  }
}

export const defaultFireValues: FireFormValues = {
  currentAge: 30,
  fireAge: 50,
  /** Optional — when empty, chart ends 5 years after lowest-rate FI. */
  expectedLife: null,
  investments: [
    newInvestmentLine({
      label: 'Existing corpus',
      amount: 5_000_000,
      frequency: 'once',
      returnPercent: 11,
      stepUpPercent: 0,
    }),
    newInvestmentLine({
      label: 'Equity SIP',
      amount: 50_000,
      frequency: 'every',
      everyMonths: 1,
      returnPercent: 12,
      stepUpPercent: 5,
    }),
  ],
  expenses: [
    newExpenseLine({
      label: 'Living costs',
      amount: 80_000,
      frequency: 'every',
      everyMonths: 1,
      inflationPercent: 7,
      yearsFromNow: 0,
    }),
    newExpenseLine({
      label: 'Insurance / annual',
      amount: 240_000,
      frequency: 'every',
      everyMonths: 12,
      inflationPercent: 7,
      yearsFromNow: 0,
    }),
    newExpenseLine({
      label: 'Child education',
      amount: 2_500_000,
      frequency: 'once',
      inflationPercent: 10,
      yearsFromNow: 12,
    }),
  ],
  withdrawalRates: [
    // Higher SWR → smaller corpus / earlier FI (leaner bar)
    newWithdrawalRate({ label: 'Lean', ratePercent: 5 }),
    newWithdrawalRate({ label: 'Base', ratePercent: 4 }),
  ],
}

export function toFireInput(values: FireFormValues): FireInput {
  const currentAge = n(values.currentAge, 30)
  let fireAge = n(values.fireAge, 50)
  if (fireAge < currentAge) fireAge = currentAge
  const expectedLife =
    values.expectedLife == null
      ? null
      : Math.max(fireAge, Math.floor(n(values.expectedLife, fireAge)))

  return {
    currentAge,
    fireAge,
    expectedLife,
    investments: values.investments.map((l) => {
      const frequency = l.frequency === 'once' ? 'once' : 'every'
      return {
        id: l.id,
        label: l.label,
        amount: l.amount,
        frequency,
        everyMonths: frequency === 'every' ? Math.max(1, Math.floor(n(l.everyMonths, 1))) : 1,
        returnPercent: n(l.returnPercent, 0),
        stepUpPercent: frequency === 'once' ? 0 : n(l.stepUpPercent, 0),
        durationMonths: durationMonthsFromEndAfter(
          frequency,
          l.endAfterYears,
          l.endAfterMonths,
        ),
      }
    }),
    expenses: values.expenses.map((e) => {
      const frequency = e.frequency === 'once' ? 'once' : 'every'
      return {
        id: e.id,
        label: e.label,
        amount: e.amount,
        frequency,
        everyMonths: frequency === 'every' ? Math.max(1, Math.floor(n(e.everyMonths, 1))) : 1,
        inflationPercent: n(e.inflationPercent, 0),
        yearsFromNow: frequency === 'once' ? n(e.yearsFromNow, 0) : 0,
        durationMonths: durationMonthsFromEndAfter(
          frequency,
          e.endAfterYears,
          e.endAfterMonths,
        ),
      }
    }),
    withdrawalRates: values.withdrawalRates
      .map((w) => ({
        id: w.id,
        label: w.label,
        ratePercent: n(w.ratePercent, 0),
      }))
      .filter((w) => w.ratePercent > 0),
  }
}
