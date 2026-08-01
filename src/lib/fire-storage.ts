import {
  defaultFireValues,
  parseFireFormValues,
  type FireFormValues,
} from '@/components/fire/schema'

export const FIRE_STORAGE_KEY = 'finpal-fire-inputs'

export function loadFireValues(): FireFormValues {
  if (typeof window === 'undefined') return defaultFireValues
  try {
    const raw = localStorage.getItem(FIRE_STORAGE_KEY)
    if (!raw) return defaultFireValues
    const parsed = JSON.parse(raw) as Partial<FireFormValues> & {
      currentCorpus?: unknown
      goals?: unknown
      annualExpensesToday?: unknown
    }
    // Discard older shapes
    if (
      parsed &&
      ('currentCorpus' in parsed ||
        'monthlyInvestment' in parsed ||
        'goals' in parsed ||
        'annualExpensesToday' in parsed) &&
      !Array.isArray(parsed.expenses)
    ) {
      return defaultFireValues
    }
    const merged: FireFormValues = {
      ...defaultFireValues,
      ...parsed,
      currentAge: parsed.currentAge ?? defaultFireValues.currentAge,
      fireAge: parsed.fireAge ?? defaultFireValues.fireAge,
      expectedLife: parsed.expectedLife ?? defaultFireValues.expectedLife,
      investments:
        Array.isArray(parsed.investments) && parsed.investments.length > 0
          ? parsed.investments
          : defaultFireValues.investments,
      expenses:
        Array.isArray(parsed.expenses) && parsed.expenses.length > 0
          ? parsed.expenses
          : defaultFireValues.expenses,
      withdrawalRates:
        Array.isArray(parsed.withdrawalRates) && parsed.withdrawalRates.length > 0
          ? parsed.withdrawalRates
          : defaultFireValues.withdrawalRates,
    }
    const result = parseFireFormValues(merged)
    return result.success ? result.data : defaultFireValues
  } catch {
    return defaultFireValues
  }
}

export function saveFireValues(values: FireFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultFireValues)) {
      localStorage.removeItem(FIRE_STORAGE_KEY)
      return
    }
    localStorage.setItem(FIRE_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearFireValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(FIRE_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedFireValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(FIRE_STORAGE_KEY) != null
}
