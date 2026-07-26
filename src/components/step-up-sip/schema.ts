import { z } from 'zod'
import type { StepUpSipInput } from '@/step-up-sip'
import { STEP_UP_SIP_MAX_YEARS } from '@/step-up-sip'

const moneyField = z
  .number({ error: 'Enter a valid amount' })
  .min(0, 'Cannot be negative')
  .max(1_000_000_000, 'Amount is too large')
  .finite()

/** Number field that may be cleared in the UI (null while empty) — same pattern as FIRE. */
const optionalNumber = z.number().finite().nullable()

const optionalPercent = optionalNumber.refine(
  (v) => v == null || (v >= 0 && v <= 100),
  'Must be between 0 and 100',
)

const optionalYears = optionalNumber.refine(
  (v) =>
    v == null ||
    (Number.isInteger(v) && v >= 0 && v <= STEP_UP_SIP_MAX_YEARS),
  `Must be a whole number between 0 and ${STEP_UP_SIP_MAX_YEARS}`,
)

export const stepUpSipFormSchema = z.object({
  monthlySip: moneyField,
  annualReturnPercent: optionalPercent,
  years: optionalYears,
  stepUpPercent: optionalPercent,
  initialCorpus: moneyField,
  showInflationAdjusted: z.boolean(),
  inflationPercent: optionalPercent,
})

export type StepUpSipFormValues = z.infer<typeof stepUpSipFormSchema>

export const defaultStepUpSipValues: StepUpSipFormValues = {
  monthlySip: 10_000,
  annualReturnPercent: 12,
  years: 15,
  stepUpPercent: 10,
  initialCorpus: 0,
  showInflationAdjusted: false,
  inflationPercent: 6,
}

function n(v: number | null | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

export function toStepUpSipInput(values: StepUpSipFormValues): StepUpSipInput {
  return {
    monthlySip: values.monthlySip,
    annualReturnPercent: n(values.annualReturnPercent),
    years: n(values.years),
    stepUpPercent: n(values.stepUpPercent),
    initialCorpus: values.initialCorpus,
    inflationPercent: values.showInflationAdjusted ? n(values.inflationPercent) : 0,
  }
}
