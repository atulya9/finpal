import { defaultHraValues, hraFormSchema, type HraFormValues } from '@/components/hra/schema'

export const HRA_STORAGE_KEY = 'finpal-hra-inputs'

export function loadHraValues(): HraFormValues {
  if (typeof window === 'undefined') return defaultHraValues
  try {
    const raw = localStorage.getItem(HRA_STORAGE_KEY)
    if (!raw) return defaultHraValues
    const merged = { ...defaultHraValues, ...(JSON.parse(raw) as object) }
    const result = hraFormSchema.safeParse(merged)
    return result.success ? result.data : defaultHraValues
  } catch {
    return defaultHraValues
  }
}

export function saveHraValues(values: HraFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultHraValues)) {
      localStorage.removeItem(HRA_STORAGE_KEY)
      return
    }
    localStorage.setItem(HRA_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearHraValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(HRA_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedHraValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(HRA_STORAGE_KEY) != null
}
