import {
  defaultAdvanceTaxValues,
  advanceTaxFormSchema,
  type AdvanceTaxFormValues,
} from '@/components/advance-tax/schema'

export const ADVANCE_TAX_STORAGE_KEY = 'finpal-advance-tax-inputs'

export function loadAdvanceTaxValues(): AdvanceTaxFormValues {
  if (typeof window === 'undefined') return defaultAdvanceTaxValues
  try {
    const raw = localStorage.getItem(ADVANCE_TAX_STORAGE_KEY)
    if (!raw) return defaultAdvanceTaxValues
    const merged = { ...defaultAdvanceTaxValues, ...(JSON.parse(raw) as object) }
    const result = advanceTaxFormSchema.safeParse(merged)
    return result.success ? result.data : defaultAdvanceTaxValues
  } catch {
    return defaultAdvanceTaxValues
  }
}

export function saveAdvanceTaxValues(values: AdvanceTaxFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultAdvanceTaxValues)) {
      localStorage.removeItem(ADVANCE_TAX_STORAGE_KEY)
      return
    }
    localStorage.setItem(ADVANCE_TAX_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearAdvanceTaxValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(ADVANCE_TAX_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedAdvanceTaxValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(ADVANCE_TAX_STORAGE_KEY) != null
}
