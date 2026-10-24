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
import { newInvestmentLine, type FireFormValues } from './schema'

export function InvestmentsCard() {
  const { control, register, getValues } = useFireForm()
  const investments = useFieldArray({ control, name: 'investments' })
  const removeInvestment = (index: number) => {
    investments.replace(getValues('investments').filter((_, i) => i !== index))
  }

  const recurringInvIdx = indicesOfKind(investments.fields, 'every')
  const onceInvIdx = indicesOfKind(investments.fields, 'once')

  const canRemoveInvestment = investments.fields.length > 1
  // Only mount one field tree — dual mobile+desktop trees register the same
  // paths twice and make remove() drop `frequency` instead of the row.
  const isLg = useMediaQuery('(min-width: 1024px)')

  return (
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
