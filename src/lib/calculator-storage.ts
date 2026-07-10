import {
  calculatorFormSchema,
  defaultCalculatorValues,
  type CalculatorFormValues,
} from '@/components/calculator/schema'

export const CALCULATOR_STORAGE_KEY = 'finpal-income-tax-inputs'

/**
 * Load saved calculator inputs from localStorage.
 * Returns defaults if missing, corrupt, or schema-incompatible.
 */
export function loadCalculatorValues(): CalculatorFormValues {
  if (typeof window === 'undefined') return defaultCalculatorValues
  try {
    const raw = localStorage.getItem(CALCULATOR_STORAGE_KEY)
    if (!raw) return defaultCalculatorValues
    const parsed: unknown = JSON.parse(raw)
    // Merge with defaults so new fields after an app update get safe values
    const merged = { ...defaultCalculatorValues, ...(parsed as object) }
    const result = calculatorFormSchema.safeParse(merged)
    return result.success ? result.data : defaultCalculatorValues
  } catch {
    return defaultCalculatorValues
  }
}

/** Persist calculator inputs on this device. Defaults are not stored (keeps storage clean). */
export function saveCalculatorValues(values: CalculatorFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (isDefaultCalculatorValues(values)) {
      localStorage.removeItem(CALCULATOR_STORAGE_KEY)
      return
    }
    localStorage.setItem(CALCULATOR_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // Quota / private mode — ignore
  }
}

function isDefaultCalculatorValues(values: CalculatorFormValues): boolean {
  return JSON.stringify(values) === JSON.stringify(defaultCalculatorValues)
}

/** Remove saved calculator inputs (next load uses defaults). */
export function clearCalculatorValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(CALCULATOR_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedCalculatorValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(CALCULATOR_STORAGE_KEY) != null
}
