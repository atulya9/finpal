import { z } from 'zod'
import type { LoanEmiInput, LoanPrepaymentInput } from '@/loan-emi'
import { LOAN_EMI_MAX_MONTHS } from '@/loan-emi'

const moneyField = z
  .number({ error: 'Enter a valid amount' })
  .min(0, 'Cannot be negative')
  .max(1_000_000_000_000, 'Amount is too large')
  .finite()

const optionalNumber = z.number().finite().nullable()

const optionalPercent = optionalNumber.refine(
  (v) => v == null || (v >= 0 && v <= 100),
  'Must be between 0 and 100',
)

const optionalYears = optionalNumber.refine(
  (v) =>
    v == null ||
    (Number.isInteger(v) && v >= 0 && v <= Math.floor(LOAN_EMI_MAX_MONTHS / 12)),
  `Must be a whole number between 0 and ${Math.floor(LOAN_EMI_MAX_MONTHS / 12)}`,
)

const optionalMonths = z
  .union([
    z.null(),
    z
      .number({ error: 'Enter a valid number of months' })
      .int('Use whole months')
      .min(0, 'Cannot be negative')
      .max(11, 'Months must be 0–11 — put additional time under Years'),
  ])
  .nullable()

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function n(v: number | null | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

const everyMonthsField = optionalNumber.refine(
  (v) =>
    v == null ||
    (Number.isInteger(v) && v >= 1 && v <= LOAN_EMI_MAX_MONTHS),
  `Must be a whole number between 1 and ${LOAN_EMI_MAX_MONTHS}`,
)

export const prepaymentLineSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: moneyField,
  schedule: z.enum(['every', 'after']),
  /** Interval in months when schedule is `every`. */
  everyMonths: everyMonthsField,
  atYear: optionalNumber,
  atMonth: optionalNumber,
})

export type PrepaymentLineForm = z.infer<typeof prepaymentLineSchema>

export function newPrepaymentLine(
  partial?: Partial<PrepaymentLineForm>,
): PrepaymentLineForm {
  return {
    id: partial?.id ?? newId('prepay'),
    label: partial?.label ?? '',
    /** Default 0 so empty rows do not change EMI until the user enters an amount. */
    amount: partial?.amount ?? 0,
    schedule: partial?.schedule ?? 'every',
    everyMonths: partial?.everyMonths ?? 12,
    atYear: partial?.atYear ?? 1,
    atMonth: partial?.atMonth ?? 12,
  }
}

/** Map legacy prepayment shapes (recurring/once + annual/semiAnnual) to current form. */
export function migratePrepaymentLine(raw: unknown): PrepaymentLineForm | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>

  let schedule: 'every' | 'after' = 'every'
  if (p.schedule === 'after' || p.schedule === 'once') schedule = 'after'
  else if (p.schedule === 'every' || p.schedule === 'recurring') schedule = 'every'

  let everyMonths = 12
  if (typeof p.everyMonths === 'number' && Number.isFinite(p.everyMonths)) {
    everyMonths = Math.max(1, Math.floor(p.everyMonths))
  } else if (p.frequency === 'semiAnnual') {
    everyMonths = 6
  } else if (p.frequency === 'annual') {
    everyMonths = 12
  }

  return newPrepaymentLine({
    id: typeof p.id === 'string' ? p.id : undefined,
    label: typeof p.label === 'string' ? p.label : '',
    amount: typeof p.amount === 'number' && Number.isFinite(p.amount) ? p.amount : 0,
    schedule,
    everyMonths,
    atYear:
      typeof p.atYear === 'number' && Number.isFinite(p.atYear) ? p.atYear : 1,
    atMonth:
      typeof p.atMonth === 'number' && Number.isFinite(p.atMonth) ? p.atMonth : 12,
  })
}

export const loanEmiFormSchema = z.object({
  principal: moneyField,
  annualRatePercent: optionalPercent,
  tenureYears: optionalYears,
  tenureExtraMonths: optionalMonths,
  /** Global impact of all prepayments on the remaining schedule. */
  prepaymentImpact: z.enum(['reduceTenure', 'reduceEmi']),
  prepayments: z.array(prepaymentLineSchema),
})

export type LoanEmiFormValues = z.infer<typeof loanEmiFormSchema>

export const defaultLoanEmiValues: LoanEmiFormValues = {
  principal: 5_000_000,
  annualRatePercent: 8.5,
  tenureYears: 20,
  tenureExtraMonths: 0,
  prepaymentImpact: 'reduceTenure',
  prepayments: [],
}

export function tenureMonthsFromForm(values: LoanEmiFormValues): number {
  return n(values.tenureYears) * 12 + n(values.tenureExtraMonths)
}

export function toLoanEmiInput(values: LoanEmiFormValues): LoanEmiInput {
  const prepayments: LoanPrepaymentInput[] = values.prepayments
    .filter((p) => p.amount > 0)
    .map((p) => ({
      id: p.id,
      label: p.label,
      amount: p.amount,
      schedule: p.schedule,
      everyMonths: Math.max(1, Math.floor(n(p.everyMonths, 12))),
      atYear: n(p.atYear, 1),
      atMonth: Math.min(12, Math.max(1, n(p.atMonth, 1))),
    }))

  return {
    principal: values.principal,
    annualRatePercent: n(values.annualRatePercent),
    tenureMonths: tenureMonthsFromForm(values),
    prepaymentImpact: values.prepaymentImpact,
    prepayments,
  }
}
