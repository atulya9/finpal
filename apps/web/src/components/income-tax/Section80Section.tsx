import { formatPercent } from '@/lib/format'
import { DEDUCTION_LIMITS } from '@/tax-engine'
import { useIncomeTaxForm } from './form-context'
import { MoneyField, Section80Tooltip, SectionCard } from './fields'

export function Section80Section() {
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = useIncomeTaxForm()
  const ageCategory = watch('ageCategory')
  const isSenior = ageCategory === 'senior' || ageCategory === 'superSenior'

  return (
    <SectionCard
      title="§80 deductions (now Chapter VIII)"
      description="Chapter VI-A (now Chapter VIII) — most items old regime only; employer NPS (§80CCD(2)) applies under both"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="section80C"
          label="§80C (now s.123) — EPF, PPF, ELSS, insurance…"
          hint={`Max ₹${DEDUCTION_LIMITS.section80C.toLocaleString('en-IN')} (includes §80CCC / §80CCD(1) employee share)`}
          error={errors.section80C?.message}
          infoKey="section80C"
        />
        <MoneyField
          control={control}
          name="section80Ccd1b"
          label="§80CCD(1B) (now s.124(3)) — additional NPS"
          hint={`Max ₹${DEDUCTION_LIMITS.section80Ccd1b.toLocaleString('en-IN')} over §80C (old regime)`}
          error={errors.section80Ccd1b?.message}
          infoKey="section80Ccd1b"
        />
        <MoneyField
          control={control}
          name="npsBasicAndDa"
          label="Basic + DA for §80CCD(2)"
          hint="Basic + DA if your terms of employment provide for it — not HRA, commission or other allowances"
          error={errors.npsBasicAndDa?.message}
        />
        <MoneyField
          control={control}
          name="section80Ccd2"
          label="§80CCD(2) (now s.124(1)) — employer NPS"
          hint={`Private: ${formatPercent(DEDUCTION_LIMITS.section80Ccd2PctOldPrivate)} old / ${formatPercent(DEDUCTION_LIMITS.section80Ccd2PctNew)} new of basic+DA; government ${formatPercent(DEDUCTION_LIMITS.section80Ccd2PctGovernment)} either regime`}
          error={errors.section80Ccd2?.message}
          infoKey="section80Ccd2"
        />
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4 rounded border-input accent-primary"
          {...register('isGovernmentEmployer')}
        />
        <span>
          <span className="block text-sm font-medium">Government employee</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            Central or State government: 14% of basic+DA under §80CCD(2) (now s.124(1)) in both
            regimes.
          </span>
        </span>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="section80DSelf"
          label="§80D (now s.126) — self & family"
          hint={`Max ₹${(isSenior ? DEDUCTION_LIMITS.section80DSenior : DEDUCTION_LIMITS.section80DNormal).toLocaleString('en-IN')}`}
          error={errors.section80DSelf?.message}
          infoKey="section80DSelf"
        />
        <MoneyField
          control={control}
          name="section80DParents"
          label="§80D (now s.126) — parents"
          error={errors.section80DParents?.message}
          infoKey="section80DParents"
        />
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4 rounded border-input accent-primary"
          {...register('section80DParentsSenior')}
        />
        <span className="flex min-w-0 flex-1 items-start justify-between gap-2">
          <span className="text-sm font-medium">Parents are senior citizens (60+)</span>
          <Section80Tooltip infoKey="section80DParentsSenior" />
        </span>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="section80E"
          label="§80E (now s.129) — education loan interest"
          hint="No upper limit"
          error={errors.section80E?.message}
          infoKey="section80E"
        />
        <MoneyField
          control={control}
          name="section80G"
          label="§80G (now s.133) — donations"
          hint="Simplified 100% of amount entered — real claims may be 50% / 10% of AGI"
          error={errors.section80G?.message}
          infoKey="section80G"
        />
        {isSenior ? (
          <MoneyField
            control={control}
            name="section80Ttb"
            label="§80TTB (now s.153) — interest (senior)"
            hint={`Max ₹${DEDUCTION_LIMITS.section80Ttb.toLocaleString('en-IN')}`}
            error={errors.section80Ttb?.message}
            infoKey="section80Ttb"
          />
        ) : (
          <MoneyField
            control={control}
            name="section80Tta"
            label="§80TTA (now s.153) — savings interest"
            hint={`Max ₹${DEDUCTION_LIMITS.section80Tta.toLocaleString('en-IN')}`}
            error={errors.section80Tta?.message}
            infoKey="section80Tta"
          />
        )}
        <MoneyField
          control={control}
          name="section80Other"
          label="Other Chapter VI-A"
          hint="§80EEA, §80U, etc. (simplified total)"
          error={errors.section80Other?.message}
          infoKey="section80Other"
        />
      </div>
    </SectionCard>
  )
}
