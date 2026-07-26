import { createContext, useContext, useEffect, type ReactNode } from 'react'
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type UseFormReturn,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  defaultStepUpSipValues,
  stepUpSipFormSchema,
  type StepUpSipFormValues,
} from './schema'

const StepUpSipFormContext = createContext<UseFormReturn<StepUpSipFormValues> | null>(null)

function useStepUpSipForm() {
  const ctx = useContext(StepUpSipFormContext)
  if (!ctx) throw new Error('Step-up SIP form must be used within StepUpSipFormProvider')
  return ctx
}

interface ProviderProps {
  initialValues?: StepUpSipFormValues
  onChange: (values: StepUpSipFormValues) => void
  children: ReactNode
}

export function StepUpSipFormProvider({
  initialValues = defaultStepUpSipValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<StepUpSipFormValues>({
    resolver: zodResolver(stepUpSipFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = stepUpSipFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <StepUpSipFormContext.Provider value={form}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </StepUpSipFormContext.Provider>
  )
}

export function StepUpSipInputsCard() {
  const {
    control,
    reset,
    formState: { errors },
  } = useStepUpSipForm()

  const showInflation = useWatch({ control, name: 'showInflationAdjusted' })

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">SIP plan</CardTitle>
          <CardDescription className="mt-1">
            Monthly contribution that increases once a year at your step-up rate
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => reset(defaultStepUpSipValues)}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="monthlySip"
          label="Starting monthly SIP"
          error={errors.monthlySip?.message}
        />
        <MoneyField
          control={control}
          name="initialCorpus"
          label="Existing corpus (optional)"
          error={errors.initialCorpus?.message}
        />
        <PercentField
          control={control}
          name="annualReturnPercent"
          label="Expected return (% p.a.)"
          error={errors.annualReturnPercent?.message}
        />
        <PercentField
          control={control}
          name="stepUpPercent"
          label="Annual step-up (%)"
          error={errors.stepUpPercent?.message}
        />
        <NumberField
          control={control}
          name="years"
          label="Tenure (years)"
          error={errors.years?.message}
        />

        <div className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 sm:col-span-2">
          <Controller
            control={control}
            name="showInflationAdjusted"
            render={({ field }) => (
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-4 rounded border-input accent-primary"
                  checked={Boolean(field.value)}
                  onChange={(e) => field.onChange(e.target.checked)}
                  onBlur={field.onBlur}
                  ref={field.ref}
                />
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    Also show inflation-adjusted (today’s ₹)
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Keep nominal figures and add purchasing-power figures at your inflation rate
                  </span>
                </span>
              </label>
            )}
          />
          {showInflation ? (
            <PercentField
              control={control}
              name="inflationPercent"
              label="Inflation (% p.a.)"
              error={errors.inflationPercent?.message}
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}

function MoneyField({
  control,
  name,
  label,
  error,
}: {
  control: Control<StepUpSipFormValues>
  name: FieldPath<StepUpSipFormValues>
  label: string
  error?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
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
    </div>
  )
}

function PercentField({
  control,
  name,
  label,
  error,
}: {
  control: Control<StepUpSipFormValues>
  name: FieldPath<StepUpSipFormValues>
  label: string
  error?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <div className="relative">
            <Input
              id={name}
              type="number"
              inputMode="decimal"
              step="0.1"
              min={0}
              max={100}
              className={cn('pr-8 tabular-nums', error && 'border-destructive')}
              value={
                field.value == null
                  ? ''
                  : Number.isFinite(field.value as number)
                    ? (field.value as number)
                    : ''
              }
              onChange={(e) => {
                const v = e.target.value
                if (v === '' || v === '-') {
                  field.onChange(null)
                  return
                }
                const num = Number(v)
                if (Number.isFinite(num)) field.onChange(num)
              }}
              onBlur={field.onBlur}
              ref={field.ref}
              aria-invalid={Boolean(error)}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
              %
            </span>
          </div>
        )}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

function NumberField({
  control,
  name,
  label,
  error,
}: {
  control: Control<StepUpSipFormValues>
  name: FieldPath<StepUpSipFormValues>
  label: string
  error?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Input
            id={name}
            type="number"
            inputMode="numeric"
            step="1"
            min={0}
            max={50}
            className={cn('tabular-nums', error && 'border-destructive')}
            value={
              field.value == null
                ? ''
                : Number.isFinite(field.value as number)
                  ? (field.value as number)
                  : ''
            }
            onChange={(e) => {
              const v = e.target.value
              if (v === '' || v === '-') {
                field.onChange(null)
                return
              }
              const num = Number(v)
              if (Number.isFinite(num)) field.onChange(num)
            }}
            onBlur={field.onBlur}
            ref={field.ref}
            aria-invalid={Boolean(error)}
          />
        )}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}
