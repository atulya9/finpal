import {
  defaultAdvanceTaxValues,
  advanceTaxFormSchema,
  type AdvanceTaxFormValues,
} from '@/components/advance-tax/schema'
import { createFormStorage } from '@/lib/form-storage'

export const ADVANCE_TAX_STORAGE_KEY = 'finpal-advance-tax-inputs'

const storage = createFormStorage<AdvanceTaxFormValues>({
  key: ADVANCE_TAX_STORAGE_KEY,
  schema: advanceTaxFormSchema,
  defaults: defaultAdvanceTaxValues,
})

export const loadAdvanceTaxValues = storage.load
export const saveAdvanceTaxValues = storage.save
export const clearAdvanceTaxValues = storage.clear
export const hasSavedAdvanceTaxValues = storage.hasSaved
