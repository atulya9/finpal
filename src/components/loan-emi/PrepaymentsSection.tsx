import { useFieldArray, useWatch } from 'react-hook-form'
import { ChevronDown } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AddKindMenu } from '@/components/tools/AddKindMenu'
import { CashflowLineSection } from '@/components/tools/CashflowLineSection'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { newPrepaymentLine } from './schema'
import { useLoanEmiForm } from './form-context'
import { AddLineButton } from './fields'
import {
  PrepaymentOnceCard,
  PrepaymentOnceRow,
  PrepaymentRecurringCard,
  PrepaymentRecurringRow,
} from './PrepaymentLines'

type PrepayKind = 'every' | 'after'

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

export function PrepaymentsSection({
  prepayOpen,
  persistPrepayOpen,
}: {
  prepayOpen: boolean
  persistPrepayOpen: (open: boolean) => void
}) {
  const { control, register, getValues } = useLoanEmiForm()

  const prepayments = useFieldArray({ control, name: 'prepayments' })
  const removePrepay = (index: number) => {
    prepayments.replace(getValues('prepayments').filter((_, i) => i !== index))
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

  const appendPrepay = (kind: PrepayKind) => {
    prepayments.append(newPrepaymentLine({ schedule: kind }))
    persistPrepayOpen(true)
  }

  return (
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
  )
}
