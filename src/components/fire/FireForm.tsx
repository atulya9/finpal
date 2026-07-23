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
import { Select } from '@/components/ui/select'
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
              Label, amount, frequency, inflation — due-in-years for one-time costs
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
                  <th className="min-w-[7rem] px-2 py-2.5 pl-5 font-medium">Frequency</th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Inflation %</th>
                  <th className="min-w-[6rem] px-2 py-2.5 pl-5 font-medium">Due in (years)</th>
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
              One-time, monthly, or annual — each with its own return and step-up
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
                  <th className="min-w-[7rem] px-2 py-2.5 pl-5 font-medium">Frequency</th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Return %</th>
                  <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Step-up %</th>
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
        <Select {...register(`expenses.${index}.frequency`)}>
          <option value="once">One-time</option>
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Inflation % / year">
          <PercentField control={control} name={`expenses.${index}.inflationPercent`} />
        </Field>
        <Field label="Due in (years)">
          <NumberField
            control={control}
            name={`expenses.${index}.yearsFromNow`}
            disabled={frequency !== 'once'}
          />
        </Field>
      </div>
      {frequency === 'once' ? (
        <p className="text-xs text-muted-foreground">
          One-time: enter cost in today&apos;s rupees; due-in-years is when it leaves the
          portfolio.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Recurring costs set your FIRE number (monthly × 12 + annual).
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
      <td className="px-2 py-2">
        <Select className="h-9 w-full text-xs" {...register(`expenses.${index}.frequency`)}>
          <option value="once">One-time</option>
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </Select>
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
        <Select {...register(`investments.${index}.frequency`)}>
          <option value="once">One-time</option>
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Return %">
          <PercentField control={control} name={`investments.${index}.returnPercent`} />
        </Field>
        <Field label="Step-up %">
          <PercentField
            control={control}
            name={`investments.${index}.stepUpPercent`}
            disabled={frequency === 'once'}
          />
        </Field>
      </div>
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
      <td className="px-2 py-2">
        <Select className="h-9 w-full text-xs" {...register(`investments.${index}.frequency`)}>
          <option value="once">One-time</option>
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </Select>
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`investments.${index}.returnPercent`} compact />
      </td>
      <td className="px-2 py-2">
        <PercentField
          control={control}
          name={`investments.${index}.stepUpPercent`}
          compact
          disabled={frequency === 'once'}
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
        <Input
          id={name}
          type="number"
          inputMode="numeric"
          step="1"
          min={0}
          max={120}
          disabled={disabled}
          className={cn('tabular-nums', compact && 'h-9 text-xs', disabled && 'opacity-50')}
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
      )}
    />
  )
}
