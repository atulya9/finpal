import { createContext, useContext } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { CalculatorFormValues } from './schema'

export const IncomeTaxFormContext = createContext<UseFormReturn<CalculatorFormValues> | null>(null)

export function useIncomeTaxForm() {
  const ctx = useContext(IncomeTaxFormContext)
  if (!ctx) throw new Error('Income tax form sections must be used within IncomeTaxFormProvider')
  return ctx
}
