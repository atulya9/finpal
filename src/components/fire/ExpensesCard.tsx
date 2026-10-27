import { useFieldArray, type UseFormReturn } from 'react-hook-form'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { AddKindMenu } from '@/components/tools/AddKindMenu'
import { CashflowLineSection } from '@/components/tools/CashflowLineSection'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useFireForm } from './form-context'
import { indicesOfKind } from './lines'
import {
  AddLineButton,
  EndsAfterFields,
  Field,
  MoneyField,
  NumberField,
  PercentField,
  RemoveCell,
  type LineProps,
} from './fields'
import { newExpenseLine, type FireFormValues } from './schema'

export function ExpensesCard() {
  const { control, register, getValues } = useFireForm()
  const expenses = useFieldArray({ control, name: 'expenses' })
  const removeExpense = (index: number) => {
    expenses.replace(getValues('expenses').filter((_, i) => i !== index))
  }

  const recurringExpenseIdx = indicesOfKind(expenses.fields, 'every')
  const onceExpenseIdx = indicesOfKind(expenses.fields, 'once')

  const canRemoveExpense = expenses.fields.length > 1
  // Only mount one field tree — dual mobile+desktop trees register the same
  // paths twice and make remove() drop `frequency` instead of the row.
  const isLg = useMediaQuery('(min-width: 1024px)')

  return (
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
                    <th className="min-w-[5.5rem] px-2 py-2.5 pl-5 font-medium">Every (months)</th>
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
  )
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
        <RemoveCell
          canRemove={canRemove}
          onRemove={onRemove}
          label={`Remove expense ${index + 1}`}
        />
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
        <RemoveCell
          canRemove={canRemove}
          onRemove={onRemove}
          label={`Remove expense ${index + 1}`}
        />
      </td>
    </tr>
  )
}
