import { z } from 'zod'
import type { AdvanceTaxInput } from '@/advance-tax'
import { moneyField } from '@/lib/form-schemas'

export const advanceTaxFormSchema = z.object({
  estimatedTotalTax: moneyField,
  tdsTcsCredit: moneyField,
  otherTaxCredit: moneyField,
  paidByJune: moneyField,
  paidBySeptember: moneyField,
  paidByDecember: moneyField,
  paidByMarch: moneyField,
  financialYear: z.literal('2026-27'),
})

export type AdvanceTaxFormValues = z.infer<typeof advanceTaxFormSchema>

export const defaultAdvanceTaxValues: AdvanceTaxFormValues = {
  estimatedTotalTax: 150_000,
  tdsTcsCredit: 40_000,
  otherTaxCredit: 0,
  paidByJune: 0,
  paidBySeptember: 0,
  paidByDecember: 0,
  paidByMarch: 0,
  financialYear: '2026-27',
}

export function toAdvanceTaxInput(values: AdvanceTaxFormValues): AdvanceTaxInput {
  return {
    estimatedTotalTax: values.estimatedTotalTax,
    tdsTcsCredit: values.tdsTcsCredit,
    otherTaxCredit: values.otherTaxCredit,
    paidByJune: values.paidByJune,
    paidBySeptember: values.paidBySeptember,
    paidByDecember: values.paidByDecember,
    paidByMarch: values.paidByMarch,
    financialYear: values.financialYear,
  }
}
