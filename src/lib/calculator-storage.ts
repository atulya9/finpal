import {
  calculatorFormSchema,
  defaultCalculatorValues,
  type CalculatorFormValues,
} from '@/components/calculator/schema'
import { createFormStorage } from '@/lib/form-storage'

export const CALCULATOR_STORAGE_KEY = 'finpal-income-tax-inputs'

const storage = createFormStorage<CalculatorFormValues>({
  key: CALCULATOR_STORAGE_KEY,
  schema: calculatorFormSchema,
  defaults: defaultCalculatorValues,
})

export const loadCalculatorValues = storage.load
export const saveCalculatorValues = storage.save
export const clearCalculatorValues = storage.clear
export const hasSavedCalculatorValues = storage.hasSaved
