import { createContext, useContext } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { FireFormValues } from './schema'

export const FireFormContext = createContext<UseFormReturn<FireFormValues> | null>(null)

export function useFireForm() {
  const ctx = useContext(FireFormContext)
  if (!ctx) throw new Error('FIRE form must be used within FireFormProvider')
  return ctx
}
