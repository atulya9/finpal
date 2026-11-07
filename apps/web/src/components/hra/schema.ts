import { z } from 'zod'
import type { HraInput } from '@/hra'
import { hraFormToFullEngineInput } from '@/components/hra/mapping'
import { moneyField } from '@/lib/form-schemas'

export const hraFormSchema = z.object({
  basicAnnual: moneyField,
  dearnessAllowanceAnnual: moneyField,
  commissionAnnual: moneyField,
  hraReceivedAnnual: moneyField,
  rentPaidAnnual: moneyField,
  cityType: z.enum(['metro', 'nonMetro']),
})

export type HraFormValues = z.infer<typeof hraFormSchema>

export const defaultHraValues: HraFormValues = {
  basicAnnual: 600_000,
  dearnessAllowanceAnnual: 0,
  commissionAnnual: 0,
  hraReceivedAnnual: 240_000,
  rentPaidAnnual: 300_000,
  cityType: 'metro',
}

/** Map form values to the full HRA engine (`@/hra`). */
export function toHraInput(values: HraFormValues): HraInput {
  return hraFormToFullEngineInput(values)
}
