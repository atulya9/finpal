import type { ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { createToolFormProvider } from '@/components/tools/create-tool-form-provider'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { MoneyField } from '@/components/ui/money-field'
import { Select } from '@/components/ui/select'
import { HRA_METRO_CITIES_SHORT_LABEL } from '@/lib/metro-cities'
import { defaultHraValues, hraFormSchema, type HraFormValues } from './schema'

const { ToolFormProvider, useToolForm } = createToolFormProvider<HraFormValues>({
  schema: hraFormSchema,
  defaults: defaultHraValues,
  missingContextMessage: 'HRA form must be used within HraFormProvider',
})

export function HraFormProvider({
  initialValues,
  onChange,
  children,
}: {
  initialValues?: HraFormValues
  onChange: (values: HraFormValues) => void
  children: ReactNode
}) {
  return (
    <ToolFormProvider initialValues={initialValues} onChange={onChange}>
      {children}
    </ToolFormProvider>
  )
}

function useHraForm() {
  return useToolForm()
}

export function HraInputsCard() {
  const {
    register,
    control,
    reset,
    formState: { errors },
  } = useHraForm()

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">HRA details</CardTitle>
          <CardDescription className="mt-1">
            Annual amounts for the §10(13A) (now Sch. III (11)) exemption
          </CardDescription>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => reset(defaultHraValues)}>
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200/90"
        >
          HRA exemption is available under the <span className="font-semibold">old tax regime</span>{' '}
          only. The new regime does not allow this exemption.
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField
            control={control}
            name="basicAnnual"
            label="Basic salary (annual)"
            error={errors.basicAnnual?.message}
          />
          <MoneyField
            control={control}
            name="dearnessAllowanceAnnual"
            label="Dearness allowance (annual)"
            hint="Include only if your terms of employment provide for DA."
          />
          <MoneyField
            control={control}
            name="commissionAnnual"
            label="Commission (annual)"
            hint="Only commission as a percentage of turnover (if any)."
          />
          <div className="space-y-2">
            <Label htmlFor="cityType">City</Label>
            <Select id="cityType" {...register('cityType')}>
              <option value="metro">Metro — 50% of salary (8 cities)</option>
              <option value="nonMetro">Non-metro — 40% of salary</option>
            </Select>
            <p className="text-xs text-muted-foreground">
              Metros (tax year 2026–27): {HRA_METRO_CITIES_SHORT_LABEL}.
            </p>
          </div>
          <MoneyField
            control={control}
            name="hraReceivedAnnual"
            label="HRA received (annual)"
            error={errors.hraReceivedAnnual?.message}
          />
          <MoneyField
            control={control}
            name="rentPaidAnnual"
            label="Rent paid (annual)"
            error={errors.rentPaidAnnual?.message}
          />
        </div>
      </CardContent>
    </Card>
  )
}
