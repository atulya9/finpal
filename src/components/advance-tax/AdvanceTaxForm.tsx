import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import { createToolFormProvider } from '@/components/tools/create-tool-form-provider'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { MoneyField } from '@/components/ui/money-field'
import {
  advanceTaxFormSchema,
  defaultAdvanceTaxValues,
  type AdvanceTaxFormValues,
} from './schema'

const { ToolFormProvider, useToolForm } = createToolFormProvider<AdvanceTaxFormValues>({
  schema: advanceTaxFormSchema,
  defaults: defaultAdvanceTaxValues,
  missingContextMessage: 'Advance tax form must be used within AdvanceTaxFormProvider',
})

export function AdvanceTaxFormProvider({
  initialValues,
  onChange,
  children,
}: {
  initialValues?: AdvanceTaxFormValues
  onChange: (values: AdvanceTaxFormValues) => void
  children: ReactNode
}) {
  return (
    <ToolFormProvider initialValues={initialValues} onChange={onChange}>
      {children}
    </ToolFormProvider>
  )
}

function useAdvanceTaxForm() {
  return useToolForm()
}

export function AdvanceTaxInputsCard() {
  const {
    control,
    reset,
    formState: { errors },
  } = useAdvanceTaxForm()

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Tax estimate & payments</CardTitle>
          <CardDescription className="mt-1">
            FY 2026–27 · enter estimated annual tax and what you have already paid
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => reset(defaultAdvanceTaxValues)}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <MoneyField
              control={control}
              name="estimatedTotalTax"
              label="Estimated total tax (annual)"
              error={errors.estimatedTotalTax?.message}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Total income tax including cess for the year. Use the{' '}
              <Link
                to="/tools/income-tax"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                income tax calculator
              </Link>{' '}
              if you need a figure.
            </p>
          </div>
          <MoneyField control={control} name="tdsTcsCredit" label="TDS / TCS credit (annual)" />
          <MoneyField
            control={control}
            name="otherTaxCredit"
            label="Other tax credits"
            hint="Optional — relief or tax already paid outside advance tax / TDS."
          />
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Advance tax already paid (cumulative)
          </p>
          <p className="-mt-1 text-xs text-muted-foreground">
            Enter the <span className="font-medium text-foreground">total</span> paid on or before
            each due date. Paying more early reduces later instalments only — it does not rewrite an
            earlier shortfall for interest.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <MoneyField control={control} name="paidByJune" label="Total paid by 15 Jun 2026" />
            <MoneyField
              control={control}
              name="paidBySeptember"
              label="Total paid by 15 Sep 2026"
            />
            <MoneyField
              control={control}
              name="paidByDecember"
              label="Total paid by 15 Dec 2026"
            />
            <MoneyField control={control} name="paidByMarch" label="Total paid by 15 Mar 2027" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
