import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useIncomeTaxForm } from './form-context'
import { CheckboxField, MoneyField, SectionCard } from './fields'

export function AdditionalInfoSection() {
  const {
    register,
    control,
    formState: { errors },
  } = useIncomeTaxForm()

  return (
    <SectionCard
      title="Additional information"
      description="Business, property, capital gains (special rates), and ITR profile flags"
    >
      <p className="text-xs text-muted-foreground">
        Enter house property and business as{' '}
        <strong className="text-foreground">net taxable</strong> amounts (loss as a negative). No
        automatic 30% / interest / set-off caps. Capital gains use special rates (not slab rates).
      </p>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="housePropertyCount">Number of house properties</Label>
          <Input
            id="housePropertyCount"
            type="text"
            inputMode="numeric"
            className="tabular-nums"
            {...register('housePropertyCount', {
              setValueAs: (v: string | number) => {
                if (typeof v === 'number') return Number.isFinite(v) ? v : 0
                const n = Number(String(v).replace(/\D/g, ''))
                return Number.isFinite(n) ? n : 0
              },
            })}
          />
          {errors.housePropertyCount && (
            <p className="text-xs text-destructive">{errors.housePropertyCount.message}</p>
          )}
        </div>
        <MoneyField
          control={control}
          name="housePropertyIncome"
          label="House property (net taxable)"
          hint="Loss as negative. Enter net after statutory caps (e.g. ₹2L SOP set-off) — no 30% / interest auto-calc."
          error={errors.housePropertyIncome?.message}
          allowNegative
        />
        <MoneyField
          control={control}
          name="businessIncome"
          label="Business / profession (net taxable)"
          hint="Loss as negative. Presumptive or book profit already computed."
          error={errors.businessIncome?.message}
          allowNegative
        />
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3 sm:self-end">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded border-input accent-primary"
            {...register('usesPresumptiveTaxation')}
          />
          <span>
            <span className="block text-sm font-medium leading-snug">
              Presumptive taxation (§44AD / §44ADA / §44AE, now s.58)
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Needed for ITR-4. Otherwise business income usually means ITR-3.
            </span>
          </span>
        </label>
        <MoneyField
          control={control}
          name="ltcg112A"
          label="LTCG under §112A (now s.198) — listed equity / equity MFs"
          hint="12.5% on gains above ₹1.25 lakh (not slab rates)"
          error={errors.ltcg112A?.message}
        />
        <MoneyField
          control={control}
          name="otherCapitalGains"
          label="STCG under §111A (now s.196) / other LTCG"
          hint="Listed-equity STCG and non-equity LTCG — simplified flat 20% (other LTCG is usually 12.5%)"
          error={errors.otherCapitalGains?.message}
        />
        <MoneyField
          control={control}
          name="slabCapitalGains"
          label="Non-equity STCG (property, unlisted shares, debt MFs)"
          hint="Short-term gains taxed at your slab rate, including listed shares sold without STT and foreign shares"
          error={errors.slabCapitalGains?.message}
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Other situations</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <CheckboxField
            registration={register('agriculturalIncomeAbove5k')}
            label="Agricultural income above ₹5,000"
          />
          <CheckboxField
            registration={register('isCompanyDirector')}
            label="I am a director in a company"
          />
          <CheckboxField
            registration={register('heldUnlistedEquityShares')}
            label="Held unlisted equity shares during the year"
          />
          <CheckboxField
            registration={register('hasForeignAssetsOrIncome')}
            label="Foreign assets, foreign income, or foreign account authority"
          />
          <CheckboxField
            registration={register('hasBroughtForwardLoss')}
            label="Brought-forward loss / loss to carry forward"
          />
          <CheckboxField
            registration={register('hasEsopTaxDeferred')}
            label="Tax on ESOPs was deferred"
          />
        </div>
      </div>
    </SectionCard>
  )
}
