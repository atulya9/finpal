import { createContext, useContext } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { LoanEmiFormValues } from './schema'

export const LoanEmiFormContext = createContext<UseFormReturn<LoanEmiFormValues> | null>(null)

export function useLoanEmiForm() {
  const ctx = useContext(LoanEmiFormContext)
  if (!ctx) throw new Error('Loan EMI form must be used within LoanEmiFormProvider')
  return ctx
}
