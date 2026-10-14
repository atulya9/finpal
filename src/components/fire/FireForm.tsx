import { createContext, useContext, useEffect, type ReactNode } from 'react'
import {
  Controller,
  useFieldArray,
  useForm,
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
import { PercentInput } from '@/components/ui/percent-input'
import { Label } from '@/components/ui/label'
import { AddKindMenu } from '@/components/tools/AddKindMenu'
import { CashflowLineSection } from '@/components/tools/CashflowLineSection'
import { useMediaQuery } from '@/hooks/useMediaQuery'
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

type CashflowKind = 'every' | 'once'

function indicesOfKind(
  lines: Array<{ frequency?: string } | undefined> | undefined,
  kind: CashflowKind,
): number[] {
  if (!lines) return []
  const out: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i]?.frequency ?? 'every') === kind) out.push(i)
  }
  return out
}

export function FireInputsCard() {
  const { control, register, reset, getValues } = useFireForm()
  const investments = useFieldArray({ control, name: 'investments' })
  const expenses = useFieldArray({ control, name: 'expenses' })
  const rates = useFieldArray({ control, name: 'withdrawalRates' })
  const removeExpense = (index: number) => {
    expenses.replace(getValues('expenses').filter((_, i) => i !== index))
  }
  const removeInvestment = (index: number) => {
    investments.replace(getValues('investments').filter((_, i) => i !== index))
  }

  const recurringExpenseIdx = indicesOfKind(expenses.fields, 'every')
  const onceExpenseIdx = indicesOfKind(expenses.fields, 'once')
  const recurringInvIdx = indicesOfKind(investments.fields, 'every')
  const onceInvIdx = indicesOfKind(investments.fields, 'once')

  const canRemoveExpense = expenses.fields.length > 1
  const canRemoveInvestment = investments.fields.length > 1
  // Only mount one field tree — dual mobile+desktop trees register the same
  // paths twice and make remove() drop `frequency` instead of the row.
  const isLg = useMediaQuery('(min-width: 1024px)')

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
              Recurring spend sizes FIRE need; one-time costs leave the portfolio when due
            </CardDescription>
          </div>
          {isLg ? (
            <AddKindMenu
              label="Add expense"
              options={[
                {
                  value: 'every',
                  label: 'Recurring',
                  description: 'Every N months — living costs, EMI, insurance',
                },
                {
                  value: 'once',
                  label: 'One-time',
                  description: 'Lumpsum cost due in a future year',
                },
              ]}
              onSelect={(kind) => expenses.append(newExpenseLine({ frequency: kind }))}
            />
          ) : null}
        </CardHeader>
        <CardContent className="space-y-6">
          <CashflowLineSection
            title="Recurring"
            description="Paid every N months (1 = monthly, 12 = annual). Optional end date."
            empty={
              isLg
                ? 'No recurring expenses yet — add from the menu above.'
                : 'No recurring expenses yet.'
            }
            count={recurringExpenseIdx.length}
            action={
              isLg ? null : (
                <AddLineButton
                  id="add-recurring-expense"
                  label="Add recurring"
                  onClick={() => expenses.append(newExpenseLine({ frequency: 'every' }))}
                />
              )
            }
          >
            {!isLg ? (
              <div className="space-y-3">
                {recurringExpenseIdx.map((index) => (
                  <ExpenseRecurringCard
                    key={expenses.fields[index]?.id ?? index}
                    index={index}
                    control={control}
                    register={register}
                    canRemove={canRemoveExpense}
                    onRemove={() => removeExpense(index)}
                  />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                      <th className="min-w-[7.5rem] px-2 py-2.5 pl-5 font-medium">
                        Amount (today&apos;s ₹)
                      </th>
                      <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">
                        Every (months)
                      </th>
                      <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Inflation %</th>
                      <th className="min-w-[10rem] px-2 py-2.5 pl-5 font-medium">Ends after</th>
                      <th className="w-10 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {recurringExpenseIdx.map((index) => (
                      <ExpenseRecurringRow
                        key={expenses.fields[index]?.id ?? index}
                        index={index}
                        control={control}
                        register={register}
                        canRemove={canRemoveExpense}
                        onRemove={() => removeExpense(index)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CashflowLineSection>

          <CashflowLineSection
            title="One-time"
            description="Due-in-years is when the cost leaves the portfolio (today’s rupees)."
            empty={
              isLg
                ? 'No one-time expenses yet — add from the menu above.'
                : 'No one-time expenses yet.'
            }
            count={onceExpenseIdx.length}
            action={
              isLg ? null : (
                <AddLineButton
                  id="add-onetime-expense"
                  label="Add one-time"
                  onClick={() => expenses.append(newExpenseLine({ frequency: 'once' }))}
                />
              )
            }
          >
            {!isLg ? (
              <div className="space-y-3">
                {onceExpenseIdx.map((index) => (
                  <ExpenseOnceCard
                    key={expenses.fields[index]?.id ?? index}
                    index={index}
                    control={control}
                    register={register}
                    canRemove={canRemoveExpense}
                    onRemove={() => removeExpense(index)}
                  />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                      <th className="min-w-[7.5rem] px-2 py-2.5 pl-5 font-medium">
                        Amount (today&apos;s ₹)
                      </th>
                      <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Inflation %</th>
                      <th className="min-w-[6rem] px-2 py-2.5 pl-5 font-medium">Due in (years)</th>
                      <th className="w-10 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {onceExpenseIdx.map((index) => (
                      <ExpenseOnceRow
                        key={expenses.fields[index]?.id ?? index}
                        index={index}
                        control={control}
                        register={register}
                        canRemove={canRemoveExpense}
                        onRemove={() => removeExpense(index)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CashflowLineSection>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Investments</CardTitle>
            <CardDescription className="mt-1">
              Lumpsum corpus and recurring contributions, each with its own return
            </CardDescription>
          </div>
          {isLg ? (
            <AddKindMenu
              label="Add investment"
              options={[
                {
                  value: 'every',
                  label: 'Recurring',
                  description: 'SIP / every N months with optional step-up and end',
                },
                {
                  value: 'once',
                  label: 'One-time',
                  description: 'Existing corpus from year 0',
                },
              ]}
              onSelect={(kind) =>
                investments.append(
                  newInvestmentLine({
                    frequency: kind,
                    everyMonths: 1,
                    stepUpPercent: kind === 'every' ? 5 : 0,
                  }),
                )
              }
            />
          ) : null}
        </CardHeader>
        <CardContent className="space-y-6">
          <CashflowLineSection
            title="Recurring"
            description="Contribute every N months. Optional end stops new contributions; corpus keeps growing."
            empty={
              isLg
                ? 'No recurring investments yet — add from the menu above.'
                : 'No recurring investments yet.'
            }
            count={recurringInvIdx.length}
            action={
              isLg ? null : (
                <AddLineButton
                  id="add-recurring-investment"
                  label="Add recurring"
                  onClick={() =>
                    investments.append(
                      newInvestmentLine({
                        frequency: 'every',
                        everyMonths: 1,
                        stepUpPercent: 5,
                      }),
                    )
                  }
                />
              )
            }
          >
            {!isLg ? (
              <div className="space-y-3">
                {recurringInvIdx.map((index) => (
                  <InvestmentRecurringCard
                    key={investments.fields[index]?.id ?? index}
                    index={index}
                    control={control}
                    register={register}
                    canRemove={canRemoveInvestment}
                    onRemove={() => removeInvestment(index)}
                  />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                      <th className="min-w-[7rem] px-2 py-2.5 pl-5 font-medium">Amount ₹</th>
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
                    {recurringInvIdx.map((index) => (
                      <InvestmentRecurringRow
                        key={investments.fields[index]?.id ?? index}
                        index={index}
                        control={control}
                        register={register}
                        canRemove={canRemoveInvestment}
                        onRemove={() => removeInvestment(index)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CashflowLineSection>

          <CashflowLineSection
            title="One-time"
            description="Corpus sits from year 0 and compounds — no contribution end date."
            empty={
              isLg
                ? 'No one-time investments yet — add from the menu above.'
                : 'No one-time investments yet.'
            }
            count={onceInvIdx.length}
            action={
              isLg ? null : (
                <AddLineButton
                  id="add-onetime-investment"
                  label="Add one-time"
                  onClick={() =>
                    investments.append(
                      newInvestmentLine({
                        frequency: 'once',
                        everyMonths: 1,
                        stepUpPercent: 0,
                      }),
                    )
                  }
                />
              )
            }
          >
            {!isLg ? (
              <div className="space-y-3">
                {onceInvIdx.map((index) => (
                  <InvestmentOnceCard
                    key={investments.fields[index]?.id ?? index}
                    index={index}
                    control={control}
                    register={register}
                    canRemove={canRemoveInvestment}
                    onRemove={() => removeInvestment(index)}
                  />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-2 py-2.5 pl-5 font-medium">Label</th>
                      <th className="min-w-[7rem] px-2 py-2.5 pl-5 font-medium">Amount ₹</th>
                      <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Return %</th>
                      <th className="w-10 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {onceInvIdx.map((index) => (
                      <InvestmentOnceRow
                        key={investments.fields[index]?.id ?? index}
                        index={index}
                        control={control}
                        register={register}
                        canRemove={canRemoveInvestment}
                        onRemove={() => removeInvestment(index)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CashflowLineSection>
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


type LineProps = {
  index: number
  control: Control<FireFormValues>
  register: UseFormReturn<FireFormValues>['register']
  canRemove: boolean
  onRemove: () => void
}

function ExpenseMetaInputs({
  register,
  index,
}: {
  register: UseFormReturn<FireFormValues>['register']
  index: number
}) {
  return (
    <>
      <input type="hidden" {...register(`expenses.${index}.id`)} />
      <input type="hidden" {...register(`expenses.${index}.frequency`)} />
    </>
  )
}

function InvestmentMetaInputs({
  register,
  index,
}: {
  register: UseFormReturn<FireFormValues>['register']
  index: number
}) {
  return (
    <>
      <input type="hidden" {...register(`investments.${index}.id`)} />
      <input type="hidden" {...register(`investments.${index}.frequency`)} />
    </>
  )
}

function ExpenseRecurringCard({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <ExpenseMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Recurring expense</p>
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
      <Field label="Inflation % / year">
        <PercentField control={control} name={`expenses.${index}.inflationPercent`} />
      </Field>
      <EndsAfterFields control={control} kind="expenses" index={index} />
    </div>
  )
}

function ExpenseRecurringRow({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <ExpenseMetaInputs register={register} index={index} />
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
        <NumberField
          control={control}
          name={`expenses.${index}.everyMonths`}
          ariaLabel={`Expense ${index + 1} interval months`}
          compact
          min={1}
          max={120}
        />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`expenses.${index}.inflationPercent`} compact />
      </td>
      <td className="min-w-0 px-2 py-2">
        <EndsAfterFields control={control} kind="expenses" index={index} compact />
      </td>
      <td className="px-2 py-2">
        <RemoveCell canRemove={canRemove} onRemove={onRemove} label={`Remove expense ${index + 1}`} />
      </td>
    </tr>
  )
}

function ExpenseOnceCard({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <ExpenseMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">One-time expense</p>
        {canRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Child education" {...register(`expenses.${index}.label`)} />
      </Field>
      <Field label="Amount (today's ₹)">
        <MoneyField control={control} name={`expenses.${index}.amount`} />
      </Field>
      <Field label="Inflation % / year">
        <PercentField control={control} name={`expenses.${index}.inflationPercent`} />
      </Field>
      <Field label="Due in (years)">
        <NumberField control={control} name={`expenses.${index}.yearsFromNow`} />
      </Field>
    </div>
  )
}

function ExpenseOnceRow({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <ExpenseMetaInputs register={register} index={index} />
        <Input
          className="h-9 w-full text-xs"
          placeholder="Child education"
          {...register(`expenses.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`expenses.${index}.amount`} compact />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`expenses.${index}.inflationPercent`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField control={control} name={`expenses.${index}.yearsFromNow`} compact />
      </td>
      <td className="px-2 py-2">
        <RemoveCell canRemove={canRemove} onRemove={onRemove} label={`Remove expense ${index + 1}`} />
      </td>
    </tr>
  )
}

function InvestmentRecurringCard({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <InvestmentMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Recurring investment</p>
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
      <Field label="Return %">
        <PercentField control={control} name={`investments.${index}.returnPercent`} />
      </Field>
      <Field label="Step-up %">
        <PercentField control={control} name={`investments.${index}.stepUpPercent`} />
      </Field>
      <EndsAfterFields control={control} kind="investments" index={index} />
    </div>
  )
}

function InvestmentRecurringRow({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <InvestmentMetaInputs register={register} index={index} />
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
        <NumberField
          control={control}
          name={`investments.${index}.everyMonths`}
          ariaLabel={`Investment ${index + 1} interval months`}
          compact
          min={1}
          max={120}
        />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`investments.${index}.returnPercent`} compact />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`investments.${index}.stepUpPercent`} compact />
      </td>
      <td className="min-w-0 px-2 py-2">
        <EndsAfterFields control={control} kind="investments" index={index} compact />
      </td>
      <td className="px-2 py-2">
        <RemoveCell
          canRemove={canRemove}
          onRemove={onRemove}
          label={`Remove investment ${index + 1}`}
        />
      </td>
    </tr>
  )
}

function InvestmentOnceCard({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <InvestmentMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">One-time investment</p>
        {canRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Existing corpus" {...register(`investments.${index}.label`)} />
      </Field>
      <Field label="Amount">
        <MoneyField control={control} name={`investments.${index}.amount`} />
      </Field>
      <Field label="Return %">
        <PercentField control={control} name={`investments.${index}.returnPercent`} />
      </Field>
    </div>
  )
}

function InvestmentOnceRow({ index, control, register, canRemove, onRemove }: LineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <InvestmentMetaInputs register={register} index={index} />
        <Input
          className="h-9 w-full text-xs"
          placeholder="Existing corpus"
          {...register(`investments.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`investments.${index}.amount`} compact />
      </td>
      <td className="px-2 py-2">
        <PercentField control={control} name={`investments.${index}.returnPercent`} compact />
      </td>
      <td className="px-2 py-2">
        <RemoveCell
          canRemove={canRemove}
          onRemove={onRemove}
          label={`Remove investment ${index + 1}`}
        />
      </td>
    </tr>
  )
}

function RemoveCell({
  canRemove,
  onRemove,
  label,
}: {
  canRemove: boolean
  onRemove: () => void
  label: string
}) {
  if (!canRemove) return <span className="inline-block w-9" />
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-9 w-9 p-0"
      onClick={onRemove}
      aria-label={label}
    >
      <Trash2 className="size-3.5" />
    </Button>
  )
}

function EndsAfterFields({
  control,
  kind,
  index,
  compact,
}: {
  control: Control<FireFormValues>
  kind: 'expenses' | 'investments'
  index: number
  compact?: boolean
}) {
  const yearsName = `${kind}.${index}.endAfterYears` as FieldPath<FireFormValues>
  const monthsName = `${kind}.${index}.endAfterMonths` as FieldPath<FireFormValues>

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
      <Label className="text-xs text-muted-foreground">Ends after (optional)</Label>
      {pair}
    </div>
  )
}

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
        <PercentInput
          id={name}
          className={cn(compact && 'h-9 text-xs')}
          value={typeof field.value === 'number' ? field.value : null}
          onChange={field.onChange}
          onBlur={field.onBlur}
          ref={field.ref}
        />
      )}
    />
  )
}

function NumberField({
  control,
  name,
  compact,
  ariaLabel,
  min = 0,
  max = 120,
  suffix,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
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
            aria-label={ariaLabel}
            className={cn(
              'min-w-0 w-full tabular-nums',
              suffix ? 'pr-9' : 'pr-2',
              compact && 'h-9 text-xs',
            )}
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
          />
          {suffix ? (
            <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
              {suffix}
            </span>
          ) : null}
        </div>
      )}
    />
  )
}
