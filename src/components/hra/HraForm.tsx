import { createContext, useContext, useEffect, type ReactNode } from 'react'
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
import { Select } from '@/components/ui/select'
import { HRA_METRO_CITIES_SHORT_LABEL } from '@/lib/metro-cities'
import { defaultHraValues, hraFormSchema, type HraFormValues } from './schema'

const HraFormContext = createContext<UseFormReturn<HraFormValues> | null>(null)

function useHraForm() {
  const ctx = useContext(HraFormContext)
  if (!ctx) throw new Error('HRA form must be used within HraFormProvider')
  return ctx
}

interface ProviderProps {
  initialValues?: HraFormValues
  onChange: (values: HraFormValues) => void
  children: ReactNode
}

export function HraFormProvider({
  initialValues = defaultHraValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<HraFormValues>({
    resolver: zodResolver(hraFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = hraFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <HraFormContext.Provider value={form}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </HraFormContext.Provider>
  )
}

export function HraInputsCard() {
  const {
    register,
    control,
    reset,
    formState: { errors },
  } = useHraForm()

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">HRA details</CardTitle>
          <CardDescription className="mt-1">
            Annual amounts for Section 10(13A) / Rule 2A exemption
          </CardDescription>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => reset(defaultHraValues)}>
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200/90"
        >
          HRA exemption is available under the <span className="font-semibold">old tax regime</span>{' '}
          only. The new regime does not allow this exemption.
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="basicAnnual">Basic salary (annual)</Label>
            <MoneyField control={control} name="basicAnnual" error={errors.basicAnnual?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dearnessAllowanceAnnual">Dearness allowance (annual)</Label>
            <MoneyField control={control} name="dearnessAllowanceAnnual" />
            <p className="text-xs text-muted-foreground">
              Include only if DA forms part of retirement benefits.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="commissionAnnual">Commission (annual)</Label>
            <MoneyField control={control} name="commissionAnnual" />
            <p className="text-xs text-muted-foreground">
              Only commission as a percentage of turnover (if any).
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="cityType">City</Label>
            <Select id="cityType" {...register('cityType')}>
              <option value="metro">Metro — 50% of salary (8 cities)</option>
              <option value="nonMetro">Non-metro — 40% of salary</option>
            </Select>
            <p className="text-xs text-muted-foreground">
              Metros (FY 2026–27): {HRA_METRO_CITIES_SHORT_LABEL}.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="hraReceivedAnnual">HRA received (annual)</Label>
            <MoneyField
              control={control}
              name="hraReceivedAnnual"
              error={errors.hraReceivedAnnual?.message}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rentPaidAnnual">Rent paid (annual)</Label>
            <MoneyField
              control={control}
              name="rentPaidAnnual"
              error={errors.rentPaidAnnual?.message}
            />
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
  control: Control<HraFormValues>
  name: FieldPath<HraFormValues>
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
