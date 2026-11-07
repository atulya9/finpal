import { createContext, useContext } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { CapitalGainsFormValues } from './schema'

export const CapitalGainsFormContext = createContext<UseFormReturn<CapitalGainsFormValues> | null>(
  null,
)

export function useCapitalGainsForm() {
  const ctx = useContext(CapitalGainsFormContext)
  if (!ctx) throw new Error('Capital gains form must be used within CapitalGainsFormProvider')
  return ctx
}
