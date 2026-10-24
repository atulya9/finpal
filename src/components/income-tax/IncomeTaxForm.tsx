import { useEffect, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  calculatorFormSchema,
  defaultCalculatorValues,
  type CalculatorFormValues,
} from './schema'
import { IncomeTaxFormContext } from './form-context'

interface ProviderProps {
  /** Initial values (typically loaded from localStorage). */
  initialValues?: CalculatorFormValues
  onChange: (values: CalculatorFormValues) => void
  children: ReactNode
}

export function IncomeTaxFormProvider({
  initialValues = defaultCalculatorValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<CalculatorFormValues>({
    resolver: zodResolver(calculatorFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch, reset } = form

  useEffect(() => {
    const subscription = watch((next) => {
      const parsed = calculatorFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => subscription.unsubscribe()
  }, [watch, onChange])

  return (
    <IncomeTaxFormContext.Provider value={{ ...form, reset }}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </IncomeTaxFormContext.Provider>
  )
}

export { ResetFormButton } from './ResetFormButton'
export { BasicsSection } from './BasicsSection'
export { SalaryExemptionsSection } from './SalaryExemptionsSection'
export { Section80Section } from './Section80Section'
export { AdditionalInfoSection } from './AdditionalInfoSection'
