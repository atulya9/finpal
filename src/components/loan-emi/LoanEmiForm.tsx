import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type UseFormReturn,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { PercentInput } from '@/components/ui/percent-input'
import { Label } from '@/components/ui/label'
import { AddKindMenu } from '@/components/tools/AddKindMenu'
import { CashflowLineSection } from '@/components/tools/CashflowLineSection'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import {
  loadLoanEmiUiState,
  saveLoanEmiUiState,
} from '@/lib/loan-emi-ui-storage'
import { cn } from '@/lib/utils'
import {
  defaultLoanEmiValues,
  loanEmiFormSchema,
  newPrepaymentLine,
  type LoanEmiFormValues,
} from './schema'

type PrepayKind = 'every' | 'after'

function AddLineButton({
  id,
  label,
  onClick,
}: {
  id: string
  label: string
  onClick: () => void
}) {
  return (
    <Button
      id={id}
      type="button"
      variant="outline"
      size="sm"
      className="w-full gap-1.5"
      onClick={() => {
        onClick()
        setTimeout(() => {
          document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
        }, 0)
      }}
    >
      <Plus className="size-3.5" />
      {label}
    </Button>
  )
}

function prepayIndicesOfKind(
  lines: Array<{ schedule?: string } | undefined> | undefined,
  kind: PrepayKind,
): number[] {
  if (!lines) return []
  const out: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i]?.schedule ?? 'every') === kind) out.push(i)
  }
  return out
}

const LoanEmiFormContext = createContext<UseFormReturn<LoanEmiFormValues> | null>(null)

function useLoanEmiForm() {
  const ctx = useContext(LoanEmiFormContext)
  if (!ctx) throw new Error('Loan EMI form must be used within LoanEmiFormProvider')
  return ctx
}

interface ProviderProps {
  initialValues?: LoanEmiFormValues
  onChange: (values: LoanEmiFormValues) => void
  children: ReactNode
}

export function LoanEmiFormProvider({
  initialValues = defaultLoanEmiValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<LoanEmiFormValues>({
    resolver: zodResolver(loanEmiFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
    reValidateMode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = loanEmiFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <LoanEmiFormContext.Provider value={form}>
      {/* Avoid display:contents — Safari can mis-hit form controls (e.g. selects) on mobile */}
      <form onSubmit={(e) => e.preventDefault()} noValidate className="min-w-0">
        {children}
      </form>
    </LoanEmiFormContext.Provider>
  )
}

export function LoanEmiInputsCard() {
  const {
    control,
    register,
    reset,
    getValues,
    formState: { errors },
  } = useLoanEmiForm()

  const prepayments = useFieldArray({ control, name: 'prepayments' })
  const removePrepay = (index: number) => {
    prepayments.replace(getValues('prepayments').filter((_, i) => i !== index))
  }
  const [prepayOpen, setPrepayOpen] = useState(
    () => loadLoanEmiUiState().prepaymentsOpen,
  )
  const persistPrepayOpen = (open: boolean) => {
    setPrepayOpen(open)
    saveLoanEmiUiState({ prepaymentsOpen: open })
  }
  const prepaymentAmounts = useWatch({ control, name: 'prepayments' })
  const configuredPrepayCount = (prepaymentAmounts ?? []).filter(
    (p) => (p?.amount ?? 0) > 0,
  ).length
  // Classify from field-array defaults (`schedule` is not a visible input).
  const recurringIdx = prepayIndicesOfKind(prepayments.fields, 'every')
  const onceIdx = prepayIndicesOfKind(prepayments.fields, 'after')
  // Only mount one prepayment UI — dual mobile+desktop trees register the same
  // fields twice and break controls on narrow viewports.
  const isLg = useMediaQuery('(min-width: 1024px)')

  const monthsError = errors.tenureExtraMonths?.message
  const yearsError = errors.tenureYears?.message

  const appendPrepay = (kind: PrepayKind) => {
    prepayments.append(newPrepaymentLine({ schedule: kind }))
    persistPrepayOpen(true)
  }

  return (
    <div className="flex flex-col gap-10">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Loan details</CardTitle>
            <CardDescription className="mt-1">
              Fixed EMI reducing-balance loan (home, personal, auto style)
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              reset(defaultLoanEmiValues)
              persistPrepayOpen(false)
            }}
          >
            <RotateCcw className="size-3.5" />
            Reset
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <MoneyField
            control={control}
            name="principal"
            label="Loan amount (principal)"
            error={errors.principal?.message}
          />
          <PercentField
            control={control}
            name="annualRatePercent"
            label="Interest rate (% p.a.)"
            error={errors.annualRatePercent?.message}
          />
          <div className="space-y-1.5 sm:col-span-2">
            <Label id="tenure-label">Tenure</Label>
            <div
              className="flex flex-wrap items-start gap-3"
              role="group"
              aria-labelledby="tenure-label"
            >
              <NumberField
                control={control}
                name="tenureYears"
                ariaLabel="Tenure years"
                error={yearsError}
                min={0}
                max={50}
                suffix="years"
              />
              <NumberField
                control={control}
                name="tenureExtraMonths"
                ariaLabel="Tenure months"
                error={monthsError}
                min={0}
                max={11}
                suffix="months"
              />
            </div>
            {monthsError || yearsError ? (
              <p className="text-xs font-medium text-destructive" role="alert">
                {monthsError ?? yearsError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                e.g. 20 years 0 months, or 5 years 6 months
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <button
          type="button"
          onClick={() => persistPrepayOpen(!prepayOpen)}
          aria-expanded={prepayOpen}
          className="flex w-full cursor-pointer items-center gap-3 rounded-lg text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold tracking-tight text-foreground">
              Additional payments
            </span>
            {!prepayOpen && (
              <span className="mt-0.5 block text-xs font-normal normal-case tracking-normal text-muted-foreground">
                Optional prepayments — recurring or one-time
                {configuredPrepayCount > 0
                  ? ` · ${configuredPrepayCount} configured`
                  : ''}
              </span>
            )}
          </span>
          <ChevronDown
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              prepayOpen && 'rotate-180',
            )}
          />
        </button>

        {prepayOpen ? (
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="text-base">Prepayments</CardTitle>
                <CardDescription className="mt-1">
                  Recurring every N months, or one-time after a year + month
                </CardDescription>
              </div>
              {isLg ? (
                <AddKindMenu
                  label="Add prepayment"
                  options={[
                    {
                      value: 'every' as const,
                      label: 'Recurring',
                      description: 'Every N months for the loan tenure',
                    },
                    {
                      value: 'after' as const,
                      label: 'One-time',
                      description: 'Once after a year + month from start',
                    },
                  ]}
                  onSelect={appendPrepay}
                />
              ) : null}
            </CardHeader>
            <CardContent className="space-y-6">
              <fieldset className="rounded-lg border bg-muted/10 p-3">
                <legend className="px-1 text-xs font-medium text-muted-foreground">
                  Prepayment impact
                </legend>
                <div className="mt-1 flex flex-col gap-2.5 sm:flex-row sm:gap-6">
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <input
                      type="radio"
                      value="reduceTenure"
                      className="mt-0.5 size-4 accent-primary"
                      {...register('prepaymentImpact')}
                    />
                    <span>
                      <span className="font-medium text-foreground">Reduce tenure</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Keep EMI fixed — loan may close early
                      </span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <input
                      type="radio"
                      value="reduceEmi"
                      className="mt-0.5 size-4 accent-primary"
                      {...register('prepaymentImpact')}
                    />
                    <span>
                      <span className="font-medium text-foreground">Reduce EMI</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Recalculate EMI — keep the original end date
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>

              <CashflowLineSection
                title="Recurring"
                description="Applied after the EMI every N months (e.g. 12 = months 12, 24, …)."
                empty={
                  isLg
                    ? 'No recurring prepayments — add from the menu above.'
                    : 'No recurring prepayments yet.'
                }
                count={recurringIdx.length}
                action={
                  isLg ? null : (
                    <AddLineButton
                      id="add-recurring-prepayment"
                      label="Add recurring"
                      onClick={() => appendPrepay('every')}
                    />
                  )
                }
              >
                {!isLg ? (
                  <div className="space-y-3">
                    {recurringIdx.map((index) => (
                      <PrepaymentRecurringCard
                        key={prepayments.fields[index]?.id ?? index}
                        index={index}
                        control={control}
                        register={register}
                        onRemove={() => removePrepay(index)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                          <th className="min-w-[7.5rem] px-2 py-2.5 pl-5 font-medium">Amount</th>
                          <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 font-medium">
                            Every (months)
                          </th>
                          <th className="w-10 px-2 py-2.5" />
                        </tr>
                      </thead>
                      <tbody>
                        {recurringIdx.map((index) => (
                          <PrepaymentRecurringRow
                            key={prepayments.fields[index]?.id ?? index}
                            index={index}
                            control={control}
                            register={register}
                            onRemove={() => removePrepay(index)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CashflowLineSection>

              <CashflowLineSection
                title="One-time"
                description="Paid once after that year and month from loan start (year 1 month 6 = 6th instalment)."
                empty={
                  isLg
                    ? 'No one-time prepayments — add from the menu above.'
                    : 'No one-time prepayments yet.'
                }
                count={onceIdx.length}
                action={
                  isLg ? null : (
                    <AddLineButton
                      id="add-onetime-prepayment"
                      label="Add one-time"
                      onClick={() => appendPrepay('after')}
                    />
                  )
                }
              >
                {!isLg ? (
                  <div className="space-y-3">
                    {onceIdx.map((index) => (
                      <PrepaymentOnceCard
                        key={prepayments.fields[index]?.id ?? index}
                        index={index}
                        control={control}
                        register={register}
                        onRemove={() => removePrepay(index)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                          <th className="min-w-[7.5rem] px-2 py-2.5 pl-5 font-medium">Amount</th>
                          <th className="min-w-[5rem] px-2 py-2.5 pl-5 font-medium">Year</th>
                          <th className="min-w-[5rem] px-2 py-2.5 pl-5 font-medium">Month</th>
                          <th className="w-10 px-2 py-2.5" />
                        </tr>
                      </thead>
                      <tbody>
                        {onceIdx.map((index) => (
                          <PrepaymentOnceRow
                            key={prepayments.fields[index]?.id ?? index}
                            index={index}
                            control={control}
                            register={register}
                            onRemove={() => removePrepay(index)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CashflowLineSection>
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  )
}


type PrepayLineProps = {
  index: number
  control: Control<LoanEmiFormValues>
  register: UseFormReturn<LoanEmiFormValues>['register']
  onRemove: () => void
}

function PrepayMetaInputs({
  register,
  index,
}: {
  register: UseFormReturn<LoanEmiFormValues>['register']
  index: number
}) {
  return (
    <>
      <input type="hidden" {...register(`prepayments.${index}.id`)} />
      <input type="hidden" {...register(`prepayments.${index}.schedule`)} />
    </>
  )
}

function PrepaymentRecurringCard({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <div className="min-w-0 space-y-3 overflow-visible rounded-xl border bg-muted/10 p-3">
      <PrepayMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">Recurring prepayment</p>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label="Remove">
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Annual bonus" {...register(`prepayments.${index}.label`)} />
      </Field>
      <Field label="Amount">
        <MoneyField control={control} name={`prepayments.${index}.amount`} />
      </Field>
      <Field label="Every (months)">
        <NumberField
          control={control}
          name={`prepayments.${index}.everyMonths`}
          ariaLabel={`Prepayment ${index + 1} interval months`}
          min={1}
          max={600}
          suffix="mo"
          fullWidth
        />
      </Field>
    </div>
  )
}

function PrepaymentRecurringRow({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <PrepayMetaInputs register={register} index={index} />
        <Input
          className="h-9 w-full text-xs"
          placeholder="Annual bonus"
          {...register(`prepayments.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`prepayments.${index}.amount`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`prepayments.${index}.everyMonths`}
          ariaLabel={`Prepayment ${index + 1} interval months`}
          min={1}
          max={600}
          compact
        />
      </td>
      <td className="px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 w-9 p-0"
          onClick={onRemove}
          aria-label={`Remove prepayment ${index + 1}`}
        >
          <Trash2 className="size-3.5" />
        </Button>
      </td>
    </tr>
  )
}

function PrepaymentOnceCard({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <div className="min-w-0 space-y-3 overflow-visible rounded-xl border bg-muted/10 p-3">
      <PrepayMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">One-time prepayment</p>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label="Remove">
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Bonus prepay" {...register(`prepayments.${index}.label`)} />
      </Field>
      <Field label="Amount">
        <MoneyField control={control} name={`prepayments.${index}.amount`} />
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
        <Field label="Year (from start)">
          <NumberField
            control={control}
            name={`prepayments.${index}.atYear`}
            ariaLabel={`Prepayment ${index + 1} year`}
            min={1}
            max={50}
            suffix="yr"
            fullWidth
          />
        </Field>
        <Field label="Month">
          <NumberField
            control={control}
            name={`prepayments.${index}.atMonth`}
            ariaLabel={`Prepayment ${index + 1} month`}
            min={1}
            max={12}
            suffix="mo"
            fullWidth
          />
        </Field>
      </div>
    </div>
  )
}

function PrepaymentOnceRow({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <PrepayMetaInputs register={register} index={index} />
        <Input
          className="h-9 w-full text-xs"
          placeholder="Bonus prepay"
          {...register(`prepayments.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`prepayments.${index}.amount`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`prepayments.${index}.atYear`}
          ariaLabel={`Prepayment ${index + 1} year`}
          min={1}
          max={50}
          compact
        />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`prepayments.${index}.atMonth`}
          ariaLabel={`Prepayment ${index + 1} month`}
          min={1}
          max={12}
          compact
        />
      </td>
      <td className="px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 w-9 p-0"
          onClick={onRemove}
          aria-label={`Remove prepayment ${index + 1}`}
        >
          <Trash2 className="size-3.5" />
        </Button>
      </td>
    </tr>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

function MoneyField({
  control,
  name,
  label,
  error,
  compact,
}: {
  control: Control<LoanEmiFormValues>
  name: FieldPath<LoanEmiFormValues>
  label?: string
  error?: string
  compact?: boolean
}) {
  const input = (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <CurrencyInput
          id={name}
          className={cn('w-full', compact && 'h-9 text-xs')}
          value={typeof field.value === 'number' ? field.value : 0}
          onChange={field.onChange}
          onBlur={field.onBlur}
          ref={field.ref}
          aria-invalid={Boolean(error)}
        />
      )}
    />
  )

  if (compact && !label) return input

  return (
    <div className="space-y-1.5">
      {label ? <Label htmlFor={name}>{label}</Label> : null}
      {input}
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
  control: Control<LoanEmiFormValues>
  name: FieldPath<LoanEmiFormValues>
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
          <PercentInput
            id={name}
            className={cn(error && 'border-destructive')}
            value={typeof field.value === 'number' ? field.value : null}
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

function NumberField({
  control,
  name,
  ariaLabel,
  error,
  min,
  max,
  suffix,
  compact,
  disabled,
  fullWidth,
}: {
  control: Control<LoanEmiFormValues>
  name: FieldPath<LoanEmiFormValues>
  ariaLabel: string
  error?: string
  min: number
  max: number
  suffix?: string
  compact?: boolean
  disabled?: boolean
  /** Fill parent width (prepay cards). Default is fixed width for tenure chips. */
  fullWidth?: boolean
}) {
  // Short suffixes (yr / mo) need less trailing pad than "years" / "months"
  const shortSuffix = Boolean(suffix && suffix.length <= 3)
  const suffixPad =
    suffix && !compact ? (shortSuffix ? 'pr-9' : 'pr-[4.25rem]') : undefined

  return (
    <div
      className={cn(
        'min-w-0',
        fullWidth && 'w-full',
        !compact && suffix && !fullWidth && 'w-[9.5rem]',
        !compact && 'space-y-1',
      )}
    >
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <div className="relative min-w-0">
            <Input
              id={name}
              type="number"
              inputMode="numeric"
              step="1"
              min={min}
              max={max}
              disabled={disabled}
              aria-label={ariaLabel}
              aria-invalid={Boolean(error)}
              placeholder={disabled ? '—' : undefined}
              className={cn(
                'min-w-0 w-full tabular-nums',
                suffixPad,
                compact && 'h-9 text-xs',
                disabled && 'opacity-50',
                error && 'border-destructive focus-visible:ring-destructive/40',
              )}
              value={
                disabled
                  ? ''
                  : field.value == null
                    ? ''
                    : Number.isFinite(field.value as number)
                      ? (field.value as number)
                      : ''
              }
              onChange={(e) => {
                if (disabled) return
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
            />
            {suffix && !compact ? (
              <span
                className={cn(
                  'pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground',
                  shortSuffix ? 'w-6 justify-end' : 'right-3',
                )}
              >
                {suffix}
              </span>
            ) : null}
          </div>
        )}
      />
    </div>
  )
}
