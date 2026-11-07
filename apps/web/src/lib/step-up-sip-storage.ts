import {
  defaultStepUpSipValues,
  stepUpSipFormSchema,
  type StepUpSipFormValues,
} from '@/components/step-up-sip/schema'
import { createFormStorage } from '@/lib/form-storage'

export const STEP_UP_SIP_STORAGE_KEY = 'finpal-step-up-sip-inputs'

const storage = createFormStorage<StepUpSipFormValues>({
  key: STEP_UP_SIP_STORAGE_KEY,
  schema: stepUpSipFormSchema,
  defaults: defaultStepUpSipValues,
})

export const loadStepUpSipValues = storage.load
export const saveStepUpSipValues = storage.save
export const clearStepUpSipValues = storage.clear
export const hasSavedStepUpSipValues = storage.hasSaved
