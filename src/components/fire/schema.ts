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

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function n(v: number | null | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

export const investmentLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: moneyField,
  frequency: z.enum(['once', 'monthly', 'annual']),
  returnPercent: optionalPercent,
  stepUpPercent: optionalPercent,
})

export const expenseLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: moneyField,
  frequency: z.enum(['once', 'monthly', 'annual']),
  inflationPercent: optionalPercent,
  yearsFromNow: optionalYears,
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

export function newInvestmentLine(
  partial?: Partial<InvestmentLineForm>,
): InvestmentLineForm {
  return {
    id: partial?.id ?? newId('inv'),
    label: partial?.label ?? '',
    amount: partial?.amount ?? 50_000,
    frequency: partial?.frequency ?? 'monthly',
    returnPercent: partial?.returnPercent ?? 12,
    stepUpPercent: partial?.stepUpPercent ?? 5,
  }
}

export function newExpenseLine(partial?: Partial<ExpenseLineForm>): ExpenseLineForm {
  return {
    id: partial?.id ?? newId('exp'),
    label: partial?.label ?? '',
    amount: partial?.amount ?? 100_000,
    frequency: partial?.frequency ?? 'monthly',
    inflationPercent: partial?.inflationPercent ?? 6,
    yearsFromNow: partial?.yearsFromNow ?? 0,
  }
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
      frequency: 'monthly',
      returnPercent: 12,
      stepUpPercent: 5,
    }),
  ],
  expenses: [
    newExpenseLine({
      label: 'Living costs',
      amount: 80_000,
      frequency: 'monthly',
      inflationPercent: 7,
      yearsFromNow: 0,
    }),
    newExpenseLine({
      label: 'Insurance / annual',
      amount: 240_000,
      frequency: 'annual',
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
    investments: values.investments.map((l) => ({
      id: l.id,
      label: l.label,
      amount: l.amount,
      frequency: l.frequency,
      returnPercent: n(l.returnPercent, 0),
      stepUpPercent: l.frequency === 'once' ? 0 : n(l.stepUpPercent, 0),
    })),
    expenses: values.expenses.map((e) => ({
      id: e.id,
      label: e.label,
      amount: e.amount,
      frequency: e.frequency,
      inflationPercent: n(e.inflationPercent, 0),
      yearsFromNow: e.frequency === 'once' ? n(e.yearsFromNow, 0) : 0,
    })),
    withdrawalRates: values.withdrawalRates
      .map((w) => ({
        id: w.id,
        label: w.label,
        ratePercent: n(w.ratePercent, 0),
      }))
      .filter((w) => w.ratePercent > 0),
  }
}
