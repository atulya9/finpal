import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type MutableRefObject,
  type ReactNode,
} from 'react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  amountsFromPercents,
  basicPercentFromAmount,
  defaultTakeHomeValues,
  percentOfBase,
  takeHomeFormSchema,
  type TakeHomeFormValues,
} from './schema'

const TakeHomeFormContext = createContext<UseFormReturn<TakeHomeFormValues> | null>(null)

function useTakeHomeForm() {
  const ctx = useContext(TakeHomeFormContext)
  if (!ctx) throw new Error('Take-home form must be used within TakeHomeFormProvider')
  return ctx
}

interface ProviderProps {
  initialValues?: TakeHomeFormValues
  onChange: (values: TakeHomeFormValues) => void
  children: ReactNode
}

export function TakeHomeFormProvider({
  initialValues = defaultTakeHomeValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<TakeHomeFormValues>({
    resolver: zodResolver(takeHomeFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form
  const syncingRef = useRef(false)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    const sub = watch((next) => {
      if (syncingRef.current) return
      const parsed = takeHomeFormSchema.safeParse(next)
      if (parsed.success) onChangeRef.current(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch])

  return (
    <TakeHomeFormContext.Provider value={form}>
      <CtcStructureSync syncingRef={syncingRef} onChangeRef={onChangeRef} />
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </TakeHomeFormContext.Provider>
  )
}

/** When CTC changes, re-seed basic/PF/NPS rupees from their % fields. */
function CtcStructureSync({
  syncingRef,
  onChangeRef,
}: {
  syncingRef: MutableRefObject<boolean>
  onChangeRef: MutableRefObject<(values: TakeHomeFormValues) => void>
}) {
  const { watch, setValue, getValues } = useTakeHomeForm()
  const annualCtc = watch('annualCtc')
  const skipFirst = useRef(true)

  useEffect(() => {
    if (skipFirst.current) {
      skipFirst.current = false
      return
    }

    const v = getValues()
    const next = amountsFromPercents(v)
    if (
      next.basicAnnual === v.basicAnnual &&
      next.pfAnnual === v.pfAnnual &&
      next.employerNpsAnnual === v.employerNpsAnnual
    ) {
      return
    }

    syncingRef.current = true
    setValue('basicAnnual', next.basicAnnual, { shouldDirty: false })
    setValue('pfAnnual', next.pfAnnual, { shouldDirty: false })
    setValue('employerNpsAnnual', next.employerNpsAnnual, { shouldDirty: false })
    syncingRef.current = false

    const parsed = takeHomeFormSchema.safeParse(getValues())
    if (parsed.success) onChangeRef.current(parsed.data)
  }, [annualCtc, getValues, setValue, syncingRef, onChangeRef])

  return null
}

export function TakeHomeInputsCard() {
  const {
    register,
    control,
    reset,
    setValue,
    getValues,
    watch,
    formState: { errors },
  } = useTakeHomeForm()

  const basicPercent = watch('basicPercent')
  const basicAnnual = watch('basicAnnual')
  const pfPercentOfBasic = watch('pfPercentOfBasic')
  const pfAnnual = watch('pfAnnual')
  const employerNpsPercentOfBasic = watch('employerNpsPercentOfBasic')
  const employerNpsAnnual = watch('employerNpsAnnual')

  const applyDerivedFromBasic = useCallback(
    (basic: number, v: TakeHomeFormValues) => {
      setValue('pfAnnual', Math.round((v.pfPercentOfBasic / 100) * basic), { shouldDirty: true })
      setValue('employerNpsAnnual', Math.round((v.employerNpsPercentOfBasic / 100) * basic), {
        shouldDirty: true,
      })
    },
    [setValue],
  )

  const setPercentAndAmount = useCallback(
    (
      percentName: 'basicPercent' | 'pfPercentOfBasic' | 'employerNpsPercentOfBasic',
      percent: number,
    ) => {
      const safe = clampPercent(percent)
      setValue(percentName, safe, { shouldDirty: true, shouldValidate: true })
      const v = getValues()

      if (percentName === 'basicPercent') {
        const amounts = amountsFromPercents({ ...v, basicPercent: safe })
        setValue('basicAnnual', amounts.basicAnnual, { shouldDirty: true })
        setValue('pfAnnual', amounts.pfAnnual, { shouldDirty: true })
        setValue('employerNpsAnnual', amounts.employerNpsAnnual, { shouldDirty: true })
        return
      }
      if (percentName === 'pfPercentOfBasic') {
        setValue('pfAnnual', Math.round((safe / 100) * v.basicAnnual), { shouldDirty: true })
        return
      }
      setValue('employerNpsAnnual', Math.round((safe / 100) * v.basicAnnual), {
        shouldDirty: true,
      })
    },
    [getValues, setValue],
  )

  const setAmountAndPercent = useCallback(
    (amountName: 'basicAnnual' | 'pfAnnual' | 'employerNpsAnnual', amount: number) => {
      const safe = Math.max(0, Math.round(amount) || 0)
      setValue(amountName, safe, { shouldDirty: true, shouldValidate: true })
      const v = getValues()

      if (amountName === 'basicAnnual') {
        setValue('basicPercent', basicPercentFromAmount(safe, v.annualCtc), { shouldDirty: true })
        applyDerivedFromBasic(safe, v)
        return
      }
      if (amountName === 'pfAnnual') {
        setValue('pfPercentOfBasic', percentOfBase(safe, v.basicAnnual), { shouldDirty: true })
        return
      }
      setValue('employerNpsPercentOfBasic', percentOfBase(safe, v.basicAnnual), {
        shouldDirty: true,
      })
    },
    [applyDerivedFromBasic, getValues, setValue],
  )

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Salary details</CardTitle>
          <CardDescription className="mt-1">
            CTC and structure for the monthly take-home estimate
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => reset(defaultTakeHomeValues)}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200/90"
        >
          Only the <span className="font-semibold">new tax regime</span> is supported for TDS right
          now. HRA exemption and most Section 80 deductions are not applied. Use the income tax
          calculator for old regime planning.
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="annualCtc">Annual CTC</Label>
            <MoneyField control={control} name="annualCtc" error={errors.annualCtc?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ageCategory">Age</Label>
            <Select id="ageCategory" {...register('ageCategory')}>
              <option value="below60">Below 60</option>
              <option value="senior">Senior (60–79)</option>
              <option value="superSenior">Super senior (80+)</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <DualField
            label="Basic"
            percentId="basicPercent"
            percentValue={basicPercent}
            onPercentChange={(p) => setPercentAndAmount('basicPercent', p)}
            amountId="basicAnnual"
            amountValue={basicAnnual}
            onAmountChange={(a) => setAmountAndPercent('basicAnnual', a)}
            percentHint="% of CTC"
          />
          <DualField
            label="Employee PF"
            percentId="pfPercentOfBasic"
            percentValue={pfPercentOfBasic}
            onPercentChange={(p) => setPercentAndAmount('pfPercentOfBasic', p)}
            amountId="pfAnnual"
            amountValue={pfAnnual}
            onAmountChange={(a) => setAmountAndPercent('pfAnnual', a)}
            percentHint="% of basic"
          />
          <DualField
            label="Employer NPS"
            percentId="employerNpsPercentOfBasic"
            percentValue={employerNpsPercentOfBasic}
            onPercentChange={(p) => setPercentAndAmount('employerNpsPercentOfBasic', p)}
            amountId="employerNpsAnnual"
            amountValue={employerNpsAnnual}
            onAmountChange={(a) => setAmountAndPercent('employerNpsAnnual', a)}
            percentHint="% of basic · 80CCD(2)"
          />
          <div className="space-y-2">
            <Label htmlFor="incomeAnnual">Income (annual)</Label>
            <MoneyField control={control} name="incomeAnnual" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="professionalTaxAnnual">Professional tax (annual)</Label>
            <MoneyField control={control} name="professionalTaxAnnual" />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex h-full cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-primary"
              {...register('includeEmployerPf')}
            />
            <span>
              <span className="block text-sm font-medium">Employer PF is part of CTC</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Same amount as employee PF; not paid as cash.
              </span>
            </span>
          </label>

          <label className="flex h-full cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-primary"
              {...register('esiEnabled')}
            />
            <span>
              <span className="block text-sm font-medium">Apply ESI</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                When monthly gross wages ≤ ₹21,000.
              </span>
            </span>
          </label>
        </div>
      </CardContent>
    </Card>
  )
}

function DualField({
  label,
  percentId,
  percentValue,
  onPercentChange,
  amountId,
  amountValue,
  onAmountChange,
  percentHint,
}: {
  label: string
  percentId: string
  percentValue: number
  onPercentChange: (n: number) => void
  amountId: string
  amountValue: number
  onAmountChange: (n: number) => void
  percentHint: string
}) {
  return (
    <div className="space-y-2">
      <Label
        htmlFor={percentId}
        className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
      >
        <span>{label}</span>
        <span className="text-xs font-normal text-muted-foreground">{percentHint}</span>
      </Label>
      <div className="flex items-center gap-2">
        <div className="relative w-[4.75rem] shrink-0">
          <Input
            id={percentId}
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step={0.5}
            className="pr-7 tabular-nums"
            value={Number.isFinite(percentValue) ? percentValue : 0}
            onChange={(e) => {
              const n = e.target.value === '' ? 0 : Number(e.target.value)
              if (Number.isFinite(n)) onPercentChange(n)
            }}
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
            %
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <CurrencyInput
            id={amountId}
            value={amountValue}
            onChange={onAmountChange}
            className="w-full"
            aria-label={`${label} annual amount`}
          />
        </div>
      </div>
    </div>
  )
}

function MoneyField({
  control,
  name,
  error,
}: {
  control: Control<TakeHomeFormValues>
  name: FieldPath<TakeHomeFormValues>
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

function clampPercent(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  if (n > 100) return 100
  return Math.round(n * 10) / 10
}
