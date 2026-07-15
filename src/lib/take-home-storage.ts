import {
  defaultTakeHomeValues,
  takeHomeFormSchema,
  type TakeHomeFormValues,
} from '@/components/take-home/schema'

export const TAKE_HOME_STORAGE_KEY = 'finpal-take-home-inputs'

export function loadTakeHomeValues(): TakeHomeFormValues {
  if (typeof window === 'undefined') return defaultTakeHomeValues
  try {
    const raw = localStorage.getItem(TAKE_HOME_STORAGE_KEY)
    if (!raw) return defaultTakeHomeValues
    const merged = { ...defaultTakeHomeValues, ...(JSON.parse(raw) as object) }
    const result = takeHomeFormSchema.safeParse(merged)
    return result.success ? result.data : defaultTakeHomeValues
  } catch {
    return defaultTakeHomeValues
  }
}

export function saveTakeHomeValues(values: TakeHomeFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultTakeHomeValues)) {
      localStorage.removeItem(TAKE_HOME_STORAGE_KEY)
      return
    }
    localStorage.setItem(TAKE_HOME_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearTakeHomeValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(TAKE_HOME_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedTakeHomeValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(TAKE_HOME_STORAGE_KEY) != null
}
