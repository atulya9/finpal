import { useEffect, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FireFormContext, useFireForm } from './form-context'
import { AgesCard } from './AgesCard'
import { ExpensesCard } from './ExpensesCard'
import { InvestmentsCard } from './InvestmentsCard'
import { WithdrawalRatesCard } from './WithdrawalRatesCard'
import { defaultFireValues, fireFormSchema, type FireFormValues } from './schema'

interface ProviderProps {
  initialValues?: FireFormValues
  onChange: (values: FireFormValues) => void
  children: ReactNode
}

export function FireFormProvider({
  initialValues = defaultFireValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<FireFormValues>({
    resolver: zodResolver(fireFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = fireFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <FireFormContext.Provider value={form}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </FireFormContext.Provider>
  )
}

export function FireInputsCard() {
  const { reset } = useFireForm()

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => reset(defaultFireValues)}>
          <RotateCcw className="size-3.5" />
          Reset all
        </Button>
      </div>

      <AgesCard />
      <ExpensesCard />
      <InvestmentsCard />
      <WithdrawalRatesCard />
    </div>
  )
}
