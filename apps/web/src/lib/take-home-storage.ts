import {
  defaultTakeHomeValues,
  takeHomeFormSchema,
  type TakeHomeFormValues,
} from '@/components/take-home/schema'
import { createFormStorage } from '@/lib/form-storage'

export const TAKE_HOME_STORAGE_KEY = 'finpal-take-home-inputs'

const storage = createFormStorage<TakeHomeFormValues>({
  key: TAKE_HOME_STORAGE_KEY,
  schema: takeHomeFormSchema,
  defaults: defaultTakeHomeValues,
})

export const loadTakeHomeValues = storage.load
export const saveTakeHomeValues = storage.save
export const clearTakeHomeValues = storage.clear
export const hasSavedTakeHomeValues = storage.hasSaved
