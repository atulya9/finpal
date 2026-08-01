import { createContext, useContext, useEffect, type ReactNode } from 'react'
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
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  defaultFireValues,
  fireFormSchema,
  newExpenseLine,
  newInvestmentLine,
  newWithdrawalRate,
  type FireFormValues,
} from './schema'

const FireFormContext = createContext<UseFormReturn<FireFormValues> | null>(null)

function useFireForm() {
  const ctx = useContext(FireFormContext)
  if (!ctx) throw new Error('FIRE form must be used within FireFormProvider')
  return ctx
}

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
  const { control, register, reset } = useFireForm()
  const investments = useFieldArray({ control, name: 'investments' })
  const expenses = useFieldArray({ control, name: 'expenses' })
  const rates = useFieldArray({ control, name: 'withdrawalRates' })

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => reset(defaultFireValues)}>
          <RotateCcw className="size-3.5" />
          Reset all
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Age</CardTitle>
          <CardDescription className="mt-1">
            Used for the chart (X-axis) and planning horizon
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="currentAge">Current age</Label>
              <NumberField control={control} name="currentAge" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fireAge">FIRE age (target)</Label>
              <NumberField control={control} name="fireAge" />
              <p className="text-xs text-muted-foreground">When you want to be financially free</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="expectedLife">Expected life (optional)</Label>
              <NumberField control={control} name="expectedLife" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Expenses</CardTitle>
            <CardDescription className="mt-1">
              Label, amount, once or every N months, inflation — due-in for one-time; optional
              end for recurring
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => expenses.append(newExpenseLine())}
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-3 lg:hidden">
            {expenses.fields.map((field, index) => (
              <ExpenseCard
                key={field.id}
                index={index}
                control={control}
                register={register}
                canRemove={expenses.fields.length > 1}
                onRemove={() => expenses.remove(index)}
              />
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                  <th className="min-w-[7.5rem] px-2 py-2.5 pl-5 font-medium">
                    Amount (today&apos;s ₹)
                  </th>
                  <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 font-medium">Frequency</th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">
                    Every (months)
                  </th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Inflation %</th>
                  <th className="min-w-[6rem] px-2 py-2.5 pl-5 font-medium">Due in (years)</th>
                  <th className="min-w-[10rem] px-2 py-2.5 pl-5 font-medium">Ends after</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {expenses.fields.map((field, index) => (
                  <ExpenseRow
                    key={field.id}
                    index={index}
                    control={control}
                    register={register}
                    canRemove={expenses.fields.length > 1}
                    onRemove={() => expenses.remove(index)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Investments</CardTitle>
            <CardDescription className="mt-1">
              Once or every N months — return, step-up, optional end for recurring
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => investments.append(newInvestmentLine())}
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3 lg:hidden">
            {investments.fields.map((field, index) => (
              <InvestmentCard
                key={field.id}
                index={index}
                control={control}
                register={register}
                canRemove={investments.fields.length > 1}
                onRemove={() => investments.remove(index)}
              />
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                  <th className="min-w-[7rem] px-2 py-2.5 pl-5 font-medium">Amount ₹</th>
                  <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 font-medium">Frequency</th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">
                    Every (months)
                  </th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Return %</th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Step-up %</th>
                  <th className="min-w-[10rem] px-2 py-2.5 pl-5 font-medium">Ends after</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {investments.fields.map((field, index) => (
                  <InvestmentRow
                    key={field.id}
                    index={index}
                    control={control}
                    register={register}
                    canRemove={investments.fields.length > 1}
                    onRemove={() => investments.remove(index)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Withdrawal rates</CardTitle>
            <CardDescription className="mt-1">
              Each rate is a FIRE target (corpus = recurring annual spend ÷ rate)
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => rates.append(newWithdrawalRate({ ratePercent: 3.5 }))}
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {rates.fields.map((field, index) => (
              <div
                key={field.id}
                className="grid grid-cols-[1fr_6rem_auto] items-end gap-2 sm:grid-cols-[1fr_8rem_auto]"
              >
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Label</Label>
                  <Input
                    className="h-9"
                    placeholder="e.g. Lean"
                    {...register(`withdrawalRates.${index}.label`)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Rate %</Label>
                  <PercentField control={control} name={`withdrawalRates.${index}.ratePercent`} />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 w-9 p-0"
                  disabled={rates.fields.length <= 1}
                  onClick={() => rates.remove(index)}
                  aria-label={`Remove rate ${index + 1}`}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function ExpenseCard({
  index,
  control,
  register,
  canRemove,
  onRemove,
}: {
  index: number
  control: Control<FireFormValues>
  register: UseFormReturn<FireFormValues>['register']
  canRemove: boolean
  onRemove: () => void
}) {
  const frequency = useWatch({ control, name: `expenses.${index}.frequency` })
  const isEvery = frequency === 'every'
  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Expense {index + 1}</p>
        {canRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Living costs" {...register(`expenses.${index}.label`)} />
      </Field>
      <Field label="Amount (today's ₹)">
        <MoneyField control={control} name={`expenses.${index}.amount`} />
      </Field>
      <Field label="Frequency">
        <FrequencyToggle control={control} name={`expenses.${index}.frequency`} />
      </Field>
      {isEvery ? (
        <Field label="Every (months)">
          <NumberField
            control={control}
            name={`expenses.${index}.everyMonths`}
            ariaLabel={`Expense ${index + 1} interval months`}
            min={1}
            max={120}
            suffix="mo"
          />
        </Field>
      ) : null}
      <Field label="Inflation % / year">
        <PercentField control={control} name={`expenses.${index}.inflationPercent`} />
      </Field>
      {/* Mobile: only show fields that apply (no disabled placeholders) */}
      {frequency === 'once' ? (
        <Field label="Due in (years)">
          <NumberField control={control} name={`expenses.${index}.yearsFromNow`} />
        </Field>
      ) : (
        <EndsAfterFields control={control} kind="expenses" index={index} />
      )}
      {frequency === 'once' ? (
        <p className="text-xs text-muted-foreground">
          One-time: enter cost in today&apos;s rupees; due-in-years is when it leaves the
          portfolio.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Paid every N months (1 = monthly, 12 = annual). Leave “Ends after” empty for
          open-ended.
        </p>
      )}
    </div>
  )
}

function ExpenseRow({
  index,
  control,
  register,
  canRemove,
  onRemove,
}: {
  index: number
  control: Control<FireFormValues>
  register: UseFormReturn<FireFormValues>['register']
  canRemove: boolean
  onRemove: () => void
}) {
  const frequency = useWatch({ control, name: `expenses.${index}.frequency` })
  const isEvery = frequency === 'every'
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <Input
          className="h-9 w-full text-xs"
          placeholder="Living costs"
          {...register(`expenses.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`expenses.${index}.amount`} compact />
      </td>
      <td className="min-w-0 px-2 py-2">
        <FrequencyToggle control={control} name={`expenses.${index}.frequency`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`expenses.${index}.everyMonths`}
          ariaLabel={`Expense ${index + 1} interval months`}
          compact
          min={1}
          max={120}
          disabled={!isEvery}
        />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`expenses.${index}.inflationPercent`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`expenses.${index}.yearsFromNow`}
          compact
          disabled={frequency !== 'once'}
        />
      </td>
      <td className="min-w-0 px-2 py-2">
        <EndsAfterFields
          control={control}
          kind="expenses"
          index={index}
          disabled={frequency === 'once'}
          compact
        />
      </td>
      <td className="px-2 py-2">
        {canRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 w-9 p-0"
            onClick={onRemove}
            aria-label={`Remove expense ${index + 1}`}
          >
            <Trash2 className="size-3.5" />
          </Button>
        ) : (
          <span className="inline-block w-9" />
        )}
      </td>
    </tr>
  )
}

function InvestmentCard({
  index,
  control,
  register,
  canRemove,
  onRemove,
}: {
  index: number
  control: Control<FireFormValues>
  register: UseFormReturn<FireFormValues>['register']
  canRemove: boolean
  onRemove: () => void
}) {
  const frequency = useWatch({ control, name: `investments.${index}.frequency` })
  const isEvery = frequency === 'every'
  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Investment {index + 1}</p>
        {canRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Equity SIP" {...register(`investments.${index}.label`)} />
      </Field>
      <Field label="Amount">
        <MoneyField control={control} name={`investments.${index}.amount`} />
      </Field>
      <Field label="Frequency">
        <FrequencyToggle control={control} name={`investments.${index}.frequency`} />
      </Field>
      {isEvery ? (
        <Field label="Every (months)">
          <NumberField
            control={control}
            name={`investments.${index}.everyMonths`}
            ariaLabel={`Investment ${index + 1} interval months`}
            min={1}
            max={120}
            suffix="mo"
          />
        </Field>
      ) : null}
      <Field label="Return %">
        <PercentField control={control} name={`investments.${index}.returnPercent`} />
      </Field>
      {/* Mobile: skip non-applicable controls */}
      {isEvery ? (
        <Field label="Step-up %">
          <PercentField control={control} name={`investments.${index}.stepUpPercent`} />
        </Field>
      ) : null}
      {isEvery ? (
        <EndsAfterFields control={control} kind="investments" index={index} />
      ) : null}
      {frequency === 'once' ? (
        <p className="text-xs text-muted-foreground">
          One-time corpus sits from year 0 and compounds — no contribution end date.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Contribute every N months (1 = monthly SIP, 12 = annual). Optional “Ends after”
          stops new contributions; corpus keeps growing. Empty = open-ended.
        </p>
      )}
    </div>
  )
}

function InvestmentRow({
  index,
  control,
  register,
  canRemove,
  onRemove,
}: {
  index: number
  control: Control<FireFormValues>
  register: UseFormReturn<FireFormValues>['register']
  canRemove: boolean
  onRemove: () => void
}) {
  const frequency = useWatch({ control, name: `investments.${index}.frequency` })
  const isEvery = frequency === 'every'
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <Input
          className="h-9 w-full text-xs"
          placeholder="Equity SIP"
          {...register(`investments.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`investments.${index}.amount`} compact />
      </td>
      <td className="min-w-0 px-2 py-2">
        <FrequencyToggle control={control} name={`investments.${index}.frequency`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`investments.${index}.everyMonths`}
          ariaLabel={`Investment ${index + 1} interval months`}
          compact
          min={1}
          max={120}
          disabled={!isEvery}
        />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`investments.${index}.returnPercent`} compact />
      </td>
      <td className="px-2 py-2">
        <PercentField
          control={control}
          name={`investments.${index}.stepUpPercent`}
          compact
          disabled={!isEvery}
        />
      </td>
      <td className="min-w-0 px-2 py-2">
        <EndsAfterFields
          control={control}
          kind="investments"
          index={index}
          disabled={!isEvery}
          compact
        />
      </td>
      <td className="px-2 py-2">
        {canRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 w-9 p-0"
            onClick={onRemove}
            aria-label={`Remove investment ${index + 1}`}
          >
            <Trash2 className="size-3.5" />
          </Button>
        ) : (
          <span className="inline-block w-9" />
        )}
      </td>
    </tr>
  )
}

/** Once | Every — same pattern as loan prepay When (interval in separate field). */
function FrequencyToggle({
  control,
  name,
  compact,
}: {
  control: Control<FireFormValues>
  name: `expenses.${number}.frequency` | `investments.${number}.frequency`
  compact?: boolean
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div
          role="radiogroup"
          aria-label="Frequency"
          className={cn('grid min-w-0 grid-cols-2 gap-1.5', compact && 'gap-1')}
        >
          {(
            [
              { value: 'once' as const, label: 'Once' },
              { value: 'every' as const, label: 'Every' },
            ] as const
          ).map((opt) => {
            const selected = field.value === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => field.onChange(opt.value)}
                className={cn(
                  'h-9 min-w-0 cursor-pointer rounded-md border text-sm font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  compact && 'px-1 text-xs',
                  selected
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-input bg-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      )}
    />
  )
}

/**
 * “Ends after __ years __ months” — both empty = open-ended.
 * Table (compact): no per-row label (column header); yr|mo side by side.
 * Cards: label + horizontal pair. One-time: desktop — only.
 */
function EndsAfterFields({
  control,
  kind,
  index,
  disabled,
  compact,
}: {
  control: Control<FireFormValues>
  kind: 'expenses' | 'investments'
  index: number
  disabled?: boolean
  compact?: boolean
}) {
  const yearsName = `${kind}.${index}.endAfterYears` as FieldPath<FireFormValues>
  const monthsName = `${kind}.${index}.endAfterMonths` as FieldPath<FireFormValues>

  if (disabled) {
    return (
      <Input
        className={cn('min-w-0 opacity-50', compact ? 'h-9 text-xs' : '')}
        disabled
        readOnly
        value=""
        placeholder="—"
        aria-label={`${kind} ${index + 1} ends after (n/a for one-time)`}
      />
    )
  }

  const pair = (
    <div className="grid min-w-0 grid-cols-2 gap-1.5">
      <div className="relative min-w-0">
        <NumberField
          control={control}
          name={yearsName}
          compact
          ariaLabel={`${kind} ${index + 1} ends after years`}
          max={100}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
          yr
        </span>
      </div>
      <div className="relative min-w-0">
        <NumberField
          control={control}
          name={monthsName}
          compact
          ariaLabel={`${kind} ${index + 1} ends after months`}
          max={11}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
          mo
        </span>
      </div>
    </div>
  )

  if (compact) return pair

  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs text-muted-foreground">Ends after</Label>
      {pair}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

function MoneyField({
  control,
  name,
  compact,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
}) {
  return (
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
        />
      )}
    />
  )
}

function PercentField({
  control,
  name,
  compact,
  disabled,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
  disabled?: boolean
}) {
  return (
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
            disabled={disabled}
            className={cn('pr-8 tabular-nums', compact && 'h-9 text-xs')}
            value={
              field.value == null || field.value === ('' as unknown)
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
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
            %
          </span>
        </div>
      )}
    />
  )
}

function NumberField({
  control,
  name,
  compact,
  disabled,
  ariaLabel,
  min = 0,
  max = 120,
  suffix,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
  disabled?: boolean
  ariaLabel?: string
  min?: number
  max?: number
  suffix?: string
}) {
  return (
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
            className={cn(
              'min-w-0 w-full tabular-nums',
              suffix ? 'pr-9' : 'pr-2',
              compact && 'h-9 text-xs',
              disabled && 'opacity-50',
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
            placeholder={disabled ? '—' : undefined}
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
          />
          {suffix && !disabled ? (
            <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
              {suffix}
            </span>
          ) : null}
        </div>
      )}
    />
  )
}
