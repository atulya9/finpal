import { useEffect, type ReactNode } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import {
  capitalGainsFormSchema,
  defaultCapitalGainsValues,
  newGainLine,
  type CapitalGainsFormValues,
} from './schema'
import { CapitalGainsFormContext, useCapitalGainsForm } from './form-context'
import { MoneyField } from './fields'
import { SaleCard, SaleTableRow } from './SaleLines'

interface ProviderProps {
  initialValues?: CapitalGainsFormValues
  onChange: (values: CapitalGainsFormValues) => void
  children: ReactNode
}

export function CapitalGainsFormProvider({
  initialValues = defaultCapitalGainsValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<CapitalGainsFormValues>({
    resolver: zodResolver(capitalGainsFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = capitalGainsFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <CapitalGainsFormContext.Provider value={form}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </CapitalGainsFormContext.Provider>
  )
}

export function CapitalGainsInputsCard() {
  const { control, register, reset, setValue } = useCapitalGainsForm()
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  // Only mount one field tree — dual mobile+desktop trees register the same
  // paths twice (e.g. the debt MF checkbox then never updates its value).
  const isLg = useMediaQuery('(min-width: 1024px)')

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Disposals</CardTitle>
          <CardDescription className="mt-1">
            Tax year 2026–27 · pick the asset class so holding period matches the law
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => reset(defaultCapitalGainsValues)}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200/90"
        >
          Listed equity / equity MF: long-term if held more than 12 months. Unlisted shares,
          property, gold/bonds: more than 24 months. Debt funds bought on or after 1 Apr 2023 are
          always short-term. Enter both dates to auto-lock short/long. On older equity, a tip may
          ask you to use the grandfathering cost in Cost.
        </div>

        {isLg ? (
          /* Desktop: full-width table */
          <div className="rounded-lg border">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-2.5 pl-5 text-left font-medium">Label</th>
                  <th className="min-w-[9.5rem] px-2 py-2.5 pl-5 text-left font-medium">Asset</th>
                  <th className="min-w-[10.5rem] px-2 py-2.5 pl-5 text-left font-medium">
                    Buy date
                  </th>
                  <th className="min-w-[10.5rem] px-2 py-2.5 pl-5 text-left font-medium">
                    Sell date
                  </th>
                  <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 text-left font-medium">ST / LT</th>
                  <th className="min-w-[7rem] px-2 py-2.5 pl-5 text-left font-medium">Sale ₹</th>
                  <th className="min-w-[7rem] px-2 py-2.5 pl-5 text-left font-medium">Cost ₹</th>
                  <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 text-left font-medium">Exp ₹</th>
                </tr>
              </thead>
              <tbody>
                {fields.map((field, index) => (
                  <SaleTableRow
                    key={field.id}
                    index={index}
                    control={control}
                    register={register}
                    setValue={setValue}
                    canRemove={fields.length > 1}
                    onRemove={() => remove(index)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* Mobile: stacked cards */
          <div className="space-y-3">
            {fields.map((field, index) => (
              <SaleCard
                key={field.id}
                index={index}
                control={control}
                register={register}
                setValue={setValue}
                canRemove={fields.length > 1}
                onRemove={() => remove(index)}
              />
            ))}
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => append(newGainLine())}
        >
          <Plus className="size-3.5" />
          Add sale
        </Button>

        <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="otherEquityLtcgThisYear">Other equity LTCG this year (optional)</Label>
            <MoneyField control={control} name="otherEquityLtcgThisYear" />
            <p className="text-xs text-muted-foreground">
              §112A (now s.198) pool + set-off with equity / equity-MF LTCG above.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="broughtForwardStcl">Brought-forward STCL (optional)</Label>
            <MoneyField control={control} name="broughtForwardStcl" />
            <p className="text-xs text-muted-foreground">
              Prior-year short-term loss (§74, now s.111) — against any capital gain.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="broughtForwardLtcl">Brought-forward LTCL (optional)</Label>
            <MoneyField control={control} name="broughtForwardLtcl" />
            <p className="text-xs text-muted-foreground">
              Prior-year long-term loss (§74, now s.111) — against LTCG only.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
