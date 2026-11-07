import { HraExemptionFields } from '@/components/hra/HraExemptionFields'
import { DEDUCTION_LIMITS } from '@/tax-engine'
import { useIncomeTaxForm } from './form-context'
import { MoneyField, SectionCard } from './fields'

export function SalaryExemptionsSection() {
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = useIncomeTaxForm()

  const hraValues = {
    hraReceived: watch('hraReceived'),
    rentPaid: watch('rentPaid'),
    basicAndDa: watch('basicAndDa'),
    isMetro: watch('isMetro'),
  }

  return (
    <SectionCard
      title="Salary exemptions"
      description="HRA, LTA, professional tax — applied under the old regime only"
    >
      <p className="text-xs text-muted-foreground">
        These reduce taxable salary under the old regime and are ignored under the new regime.
      </p>
      <HraExemptionFields
        control={control}
        register={register}
        names={{
          hraReceived: 'hraReceived',
          rentPaid: 'rentPaid',
          basicAndDa: 'basicAndDa',
          isMetro: 'isMetro',
        }}
        values={hraValues}
        errors={errors}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="ltaExemption"
          label="LTA exemption"
          hint="Leave travel allowance exempt amount under §10(5) (now Sch. III (8))"
          error={errors.ltaExemption?.message}
        />
        <MoneyField
          control={control}
          name="professionalTax"
          label="Professional tax"
          hint={`Max ₹${DEDUCTION_LIMITS.professionalTax.toLocaleString('en-IN')} under §16(iii) (now s.19(1))`}
          error={errors.professionalTax?.message}
        />
        <MoneyField
          control={control}
          name="otherSalaryExemptions"
          label="Other salary exemptions"
          hint="Other §10 (now s.11) allowances (simplified total)"
          error={errors.otherSalaryExemptions?.message}
        />
      </div>
    </SectionCard>
  )
}
