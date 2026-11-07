import {
  defaultFireValues,
  parseFireFormValues,
  type FireFormValues,
} from '@/components/fire/schema'
import { createFormStorage } from '@/lib/form-storage'

export const FIRE_STORAGE_KEY = 'finpal-fire-inputs'

const storage = createFormStorage<FireFormValues>({
  key: FIRE_STORAGE_KEY,
  schema: { safeParse: parseFireFormValues },
  defaults: defaultFireValues,
  prepare: (parsed) => {
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    const obj = parsed as Partial<FireFormValues> & {
      currentCorpus?: unknown
      goals?: unknown
      annualExpensesToday?: unknown
      monthlyInvestment?: unknown
    }
    // Discard older shapes
    if (
      ('currentCorpus' in obj ||
        'monthlyInvestment' in obj ||
        'goals' in obj ||
        'annualExpensesToday' in obj) &&
      !Array.isArray(obj.expenses)
    ) {
      return null
    }
    return {
      ...defaultFireValues,
      ...obj,
      currentAge: obj.currentAge ?? defaultFireValues.currentAge,
      fireAge: obj.fireAge ?? defaultFireValues.fireAge,
      expectedLife: obj.expectedLife ?? defaultFireValues.expectedLife,
      investments:
        Array.isArray(obj.investments) && obj.investments.length > 0
          ? obj.investments
          : defaultFireValues.investments,
      expenses:
        Array.isArray(obj.expenses) && obj.expenses.length > 0
          ? obj.expenses
          : defaultFireValues.expenses,
      withdrawalRates:
        Array.isArray(obj.withdrawalRates) && obj.withdrawalRates.length > 0
          ? obj.withdrawalRates
          : defaultFireValues.withdrawalRates,
    }
  },
})

export const loadFireValues = storage.load
export const saveFireValues = storage.save
export const clearFireValues = storage.clear
export const hasSavedFireValues = storage.hasSaved
