import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useIncomeTaxForm } from './form-context'
import { MoneyField, SectionCard } from './fields'
import { ResetFormButton } from './ResetFormButton'

export function BasicsSection() {
  const {
    register,
    control,
    formState: { errors },
  } = useIncomeTaxForm()

  return (
    <SectionCard
      title="Income & profile"
      description="Core amounts used for tax under both regimes"
      action={<ResetFormButton />}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="salaryIncome"
          label="Gross salary / pension"
          hint="Annual gross before exemptions"
          error={errors.salaryIncome?.message}
        />
        <MoneyField
          control={control}
          name="otherIncome"
          label="Other taxable income"
          hint="Interest, freelancing, etc. (simplified)"
          error={errors.otherIncome?.message}
        />
        <div className="space-y-2">
          <Label htmlFor="ageCategory">Age category</Label>
          <Select id="ageCategory" {...register('ageCategory')}>
            <option value="below60">Below 60 years</option>
            <option value="senior">Senior (60–79)</option>
            <option value="superSenior">Super senior (80+)</option>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="residentialStatus">Residential status</Label>
          <Select id="residentialStatus" {...register('residentialStatus')}>
            <option value="resident">Resident (ordinarily)</option>
            <option value="rnor">Resident but not ordinarily (RNOR)</option>
            <option value="nonResident">Non-resident</option>
          </Select>
        </div>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/30 p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4 rounded border-input accent-primary"
          {...register('applyStandardDeduction')}
        />
        <span>
          <span className="block text-sm font-medium">Apply standard deduction</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            ₹75,000 (new) or ₹50,000 (old) against salary / pension.
          </span>
        </span>
      </label>
    </SectionCard>
  )
}
