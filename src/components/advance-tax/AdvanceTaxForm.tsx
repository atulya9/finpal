import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Controller,
  useForm,
  type Control,
  type FieldPath,
  type UseFormReturn,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Label } from '@/components/ui/label'
import {
  advanceTaxFormSchema,
  defaultAdvanceTaxValues,
  type AdvanceTaxFormValues,
} from './schema'

const AdvanceTaxFormContext = createContext<UseFormReturn<AdvanceTaxFormValues> | null>(null)

function useAdvanceTaxForm() {
  const ctx = useContext(AdvanceTaxFormContext)
  if (!ctx) throw new Error('Advance tax form must be used within AdvanceTaxFormProvider')
  return ctx
}

interface ProviderProps {
  initialValues?: AdvanceTaxFormValues
  onChange: (values: AdvanceTaxFormValues) => void
  children: ReactNode
}

export function AdvanceTaxFormProvider({
  initialValues = defaultAdvanceTaxValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<AdvanceTaxFormValues>({
    resolver: zodResolver(advanceTaxFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = advanceTaxFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <AdvanceTaxFormContext.Provider value={form}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </AdvanceTaxFormContext.Provider>
  )
}

export function AdvanceTaxInputsCard() {
  const {
    control,
    reset,
    formState: { errors },
  } = useAdvanceTaxForm()

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Tax estimate & payments</CardTitle>
          <CardDescription className="mt-1">
            FY 2026–27 · enter estimated annual tax and what you have already paid
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => reset(defaultAdvanceTaxValues)}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="estimatedTotalTax">Estimated total tax (annual)</Label>
            <MoneyField
              control={control}
              name="estimatedTotalTax"
              error={errors.estimatedTotalTax?.message}
            />
            <p className="text-xs text-muted-foreground">
              Total income tax including cess for the year. Use the{' '}
              <Link
                to="/tools/income-tax"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                income tax calculator
              </Link>{' '}
              if you need a figure.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="tdsTcsCredit">TDS / TCS credit (annual)</Label>
            <MoneyField control={control} name="tdsTcsCredit" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="otherTaxCredit">Other tax credits</Label>
            <MoneyField control={control} name="otherTaxCredit" />
            <p className="text-xs text-muted-foreground">
              Optional — relief or tax already paid outside advance tax / TDS.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Advance tax already paid (cumulative)
          </p>
          <p className="-mt-1 text-xs text-muted-foreground">
            Enter the <span className="font-medium text-foreground">total</span> paid on or before
            each due date. Paying more early reduces later instalments only — it does not rewrite an
            earlier shortfall for interest.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="paidByJune">Total paid by 15 Jun 2026</Label>
              <MoneyField control={control} name="paidByJune" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paidBySeptember">Total paid by 15 Sep 2026</Label>
              <MoneyField control={control} name="paidBySeptember" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paidByDecember">Total paid by 15 Dec 2026</Label>
              <MoneyField control={control} name="paidByDecember" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paidByMarch">Total paid by 15 Mar 2027</Label>
              <MoneyField control={control} name="paidByMarch" />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function MoneyField({
  control,
  name,
  error,
}: {
  control: Control<AdvanceTaxFormValues>
  name: FieldPath<AdvanceTaxFormValues>
  error?: string
}) {
  return (
    <>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <CurrencyInput
            id={name}
            value={typeof field.value === 'number' ? field.value : 0}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
            aria-invalid={Boolean(error)}
          />
        )}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </>
  )
}
