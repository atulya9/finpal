import {
  defaultStepUpSipValues,
  stepUpSipFormSchema,
  type StepUpSipFormValues,
} from '@/components/step-up-sip/schema'

export const STEP_UP_SIP_STORAGE_KEY = 'finpal-step-up-sip-inputs'

export function loadStepUpSipValues(): StepUpSipFormValues {
  if (typeof window === 'undefined') return defaultStepUpSipValues
  try {
    const raw = localStorage.getItem(STEP_UP_SIP_STORAGE_KEY)
    if (!raw) return defaultStepUpSipValues
    const parsed: unknown = JSON.parse(raw)
    const merged = { ...defaultStepUpSipValues, ...(parsed as object) }
    const result = stepUpSipFormSchema.safeParse(merged)
    return result.success ? result.data : defaultStepUpSipValues
  } catch {
    return defaultStepUpSipValues
  }
}

export function saveStepUpSipValues(values: StepUpSipFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultStepUpSipValues)) {
      localStorage.removeItem(STEP_UP_SIP_STORAGE_KEY)
      return
    }
    localStorage.setItem(STEP_UP_SIP_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearStepUpSipValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(STEP_UP_SIP_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedStepUpSipValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(STEP_UP_SIP_STORAGE_KEY) != null
}
