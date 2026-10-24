import { z } from 'zod'
import type { TakeHomeInput } from '@/take-home'
import { moneyField } from '@/lib/form-schemas'

const percentField = z
  .number({ error: 'Enter a valid percent' })
  .min(0, 'Cannot be negative')
  .max(100, 'Cannot exceed 100%')
  .finite()

export const takeHomeFormSchema = z.object({
  annualCtc: moneyField,
  ageCategory: z.enum(['below60', 'senior', 'superSenior']),

  /** Basic as % of annual CTC. */
  basicPercent: percentField,
  basicAnnual: moneyField,

  /** Employee PF as % of basic. */
  pfPercentOfBasic: percentField,
  pfAnnual: moneyField,
  includeEmployerPf: z.boolean(),

  /**
   * Optional non-salary annual income (interest, side work). Added to cash and
   * taxed at slab rates, without the salary standard deduction. Bonus or
   * variable pay belongs in CTC.
   */
  incomeAnnual: moneyField,
  professionalTaxAnnual: moneyField,

  /** Employer NPS as % of basic (80CCD(2)). */
  employerNpsPercentOfBasic: percentField,
  employerNpsAnnual: moneyField,

  esiEnabled: z.boolean(),
})

export type TakeHomeFormValues = z.infer<typeof takeHomeFormSchema>

const DEFAULT_BASIC_PERCENT = 50
const DEFAULT_PF_PERCENT = 12
const DEFAULT_NPS_PERCENT = 0
const DEFAULT_CTC = 1_200_000

/** Derive annual ₹ fields from CTC + percent structure. Basic is always % of CTC. */
export function amountsFromPercents(
  values: Pick<
    TakeHomeFormValues,
    'annualCtc' | 'basicPercent' | 'pfPercentOfBasic' | 'employerNpsPercentOfBasic'
  >,
): Pick<TakeHomeFormValues, 'basicAnnual' | 'pfAnnual' | 'employerNpsAnnual'> {
  const ctc = Math.max(0, values.annualCtc)
  const basicAnnual = Math.round((clampPercent(values.basicPercent) / 100) * ctc)
  const pfAnnual = Math.round((clampPercent(values.pfPercentOfBasic) / 100) * basicAnnual)
  const employerNpsAnnual = Math.round(
    (clampPercent(values.employerNpsPercentOfBasic) / 100) * basicAnnual,
  )
  return { basicAnnual, pfAnnual, employerNpsAnnual }
}

const seeded = amountsFromPercents({
  annualCtc: DEFAULT_CTC,
  basicPercent: DEFAULT_BASIC_PERCENT,
  pfPercentOfBasic: DEFAULT_PF_PERCENT,
  employerNpsPercentOfBasic: DEFAULT_NPS_PERCENT,
})

export const defaultTakeHomeValues: TakeHomeFormValues = {
  annualCtc: DEFAULT_CTC,
  ageCategory: 'below60',
  basicPercent: DEFAULT_BASIC_PERCENT,
  basicAnnual: seeded.basicAnnual,
  pfPercentOfBasic: DEFAULT_PF_PERCENT,
  pfAnnual: seeded.pfAnnual,
  includeEmployerPf: true,
  incomeAnnual: 0,
  professionalTaxAnnual: 2_400,
  employerNpsPercentOfBasic: DEFAULT_NPS_PERCENT,
  employerNpsAnnual: seeded.employerNpsAnnual,
  esiEnabled: true,
}

export function toTakeHomeInput(values: TakeHomeFormValues): TakeHomeInput {
  const monthlyBasic = Math.round(values.basicAnnual / 12)
  const employeePfMonthly = Math.round(values.pfAnnual / 12)
  const employerNpsMonthly = Math.round(values.employerNpsAnnual / 12)
  return {
    annualCtc: values.annualCtc,
    monthlyBasic,
    employeePfMonthly,
    employerPfMonthly: values.includeEmployerPf ? employeePfMonthly : 0,
    employerNpsMonthly,
    otherIncomeMonthly: Math.round(values.incomeAnnual / 12),
    professionalTaxAnnual: values.professionalTaxAnnual,
    esiEnabled: values.esiEnabled,
    ageCategory: values.ageCategory,
    applyStandardDeduction: true,
    employerNpsAnnual: values.employerNpsAnnual,
  }
}

/** Basic % of CTC from an annual basic amount. */
export function basicPercentFromAmount(basicAnnual: number, annualCtc: number): number {
  if (annualCtc <= 0) return 0
  return round1(Math.min(100, Math.max(0, (basicAnnual / annualCtc) * 100)))
}

export function percentOfBase(amount: number, base: number): number {
  if (base <= 0) return 0
  return round1(Math.min(100, Math.max(0, (amount / base) * 100)))
}

function clampPercent(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  if (n > 100) return 100
  return n
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
