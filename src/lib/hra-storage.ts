import { defaultHraValues, hraFormSchema, type HraFormValues } from '@/components/hra/schema'
import { createFormStorage } from '@/lib/form-storage'

export const HRA_STORAGE_KEY = 'finpal-hra-inputs'

const storage = createFormStorage<HraFormValues>({
  key: HRA_STORAGE_KEY,
  schema: hraFormSchema,
  defaults: defaultHraValues,
})

export const loadHraValues = storage.load
export const saveHraValues = storage.save
export const clearHraValues = storage.clear
export const hasSavedHraValues = storage.hasSaved
