import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
} from 'react'
import {
  Controller,
  useForm,
  type Control,
  type FieldPath,
  type UseFormRegisterReturn,
  type UseFormReturn,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { InfoTooltip } from '@/components/ui/tooltip'
import { HraExemptionFields } from '@/components/hra/HraExemptionFields'
import { formatPercent } from '@/lib/format'
import { DEDUCTION_LIMITS } from '@/tax-engine'
import {
  SECTION_80_INFO,
  type Section80Info,
  type Section80InfoKey,
} from './section80-info'
import {
  calculatorFormSchema,
  defaultCalculatorValues,
  type CalculatorFormValues,
} from './schema'

const IncomeTaxFormContext = createContext<UseFormReturn<CalculatorFormValues> | null>(null)

function useIncomeTaxForm() {
  const ctx = useContext(IncomeTaxFormContext)
  if (!ctx) throw new Error('Income tax form sections must be used within IncomeTaxFormProvider')
  return ctx
}

interface ProviderProps {
  /** Initial values (typically loaded from localStorage). */
  initialValues?: CalculatorFormValues
  onChange: (values: CalculatorFormValues) => void
  children: ReactNode
}

export function IncomeTaxFormProvider({
  initialValues = defaultCalculatorValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<CalculatorFormValues>({
    resolver: zodResolver(calculatorFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch, reset } = form

  useEffect(() => {
    const subscription = watch((next) => {
      const parsed = calculatorFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => subscription.unsubscribe()
  }, [watch, onChange])

  return (
    <IncomeTaxFormContext.Provider value={{ ...form, reset }}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </IncomeTaxFormContext.Provider>
  )
}

export function ResetFormButton() {
  const { reset } = useIncomeTaxForm()
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="shrink-0"
      onClick={() => {
        reset(defaultCalculatorValues)
        // watch → onChange → saveCalculatorValues clears storage when values are defaults
      }}
    >
      <RotateCcw className="size-3.5" />
      Reset all
    </Button>
  )
}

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
          hint="Leave travel allowance exempt amount u/s 10(5)"
          error={errors.ltaExemption?.message}
        />
        <MoneyField
          control={control}
          name="professionalTax"
          label="Professional tax"
          hint={`Max ₹${DEDUCTION_LIMITS.professionalTax.toLocaleString('en-IN')} u/s 16(iii)`}
          error={errors.professionalTax?.message}
        />
        <MoneyField
          control={control}
          name="otherSalaryExemptions"
          label="Other salary exemptions"
          hint="Other Section 10 allowances (simplified total)"
          error={errors.otherSalaryExemptions?.message}
        />
      </div>
    </SectionCard>
  )
}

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
      title="Section 80 deductions"
      description="Chapter VI-A — most items old regime only; employer NPS (80CCD(2)) applies under both"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="section80C"
          label="Section 80C (EPF, PPF, ELSS, insurance…)"
          hint={`Max ₹${DEDUCTION_LIMITS.section80C.toLocaleString('en-IN')} (includes 80CCC / 80CCD(1) employee share)`}
          error={errors.section80C?.message}
          infoKey="section80C"
        />
        <MoneyField
          control={control}
          name="section80Ccd1b"
          label="Section 80CCD(1B) additional NPS"
          hint={`Max ₹${DEDUCTION_LIMITS.section80Ccd1b.toLocaleString('en-IN')} over 80C (old regime)`}
          error={errors.section80Ccd1b?.message}
          infoKey="section80Ccd1b"
        />
        <MoneyField
          control={control}
          name="npsBasicAndDa"
          label="Basic + DA for 80CCD(2)"
          hint="Basic + retirement DA only — not HRA commission or other allowances"
          error={errors.npsBasicAndDa?.message}
        />
        <MoneyField
          control={control}
          name="section80Ccd2"
          label="Section 80CCD(2) employer NPS"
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
            14% of basic+DA u/s 80CCD(2) under both regimes (Central/State).
          </span>
        </span>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name="section80DSelf"
          label="Section 80D — self & family"
          hint={`Max ₹${(isSenior ? DEDUCTION_LIMITS.section80DSenior : DEDUCTION_LIMITS.section80DNormal).toLocaleString('en-IN')}`}
          error={errors.section80DSelf?.message}
          infoKey="section80DSelf"
        />
        <MoneyField
          control={control}
          name="section80DParents"
          label="Section 80D — parents"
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
          label="Section 80E — education loan interest"
          hint="No upper limit"
          error={errors.section80E?.message}
          infoKey="section80E"
        />
        <MoneyField
          control={control}
          name="section80G"
          label="Section 80G — donations"
          hint="Simplified 100% of amount entered — real claims may be 50% / 10% of AGI"
          error={errors.section80G?.message}
          infoKey="section80G"
        />
        {isSenior ? (
          <MoneyField
            control={control}
            name="section80Ttb"
            label="Section 80TTB — interest (senior)"
            hint={`Max ₹${DEDUCTION_LIMITS.section80Ttb.toLocaleString('en-IN')}`}
            error={errors.section80Ttb?.message}
            infoKey="section80Ttb"
          />
        ) : (
          <MoneyField
            control={control}
            name="section80Tta"
            label="Section 80TTA — savings interest"
            hint={`Max ₹${DEDUCTION_LIMITS.section80Tta.toLocaleString('en-IN')}`}
            error={errors.section80Tta?.message}
            infoKey="section80Tta"
          />
        )}
        <MoneyField
          control={control}
          name="section80Other"
          label="Other Chapter VI-A"
          hint="80EEA, 80U, etc. (simplified total)"
          error={errors.section80Other?.message}
          infoKey="section80Other"
        />
      </div>
    </SectionCard>
  )
}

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
        Enter house property and business as <strong className="text-foreground">net taxable</strong>{' '}
        amounts (loss as a negative). No automatic 30% / interest / set-off caps. Capital gains use
        special rates (not slab rates).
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
              Presumptive taxation (Section 44AD / 44ADA / 44AE)
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Needed for ITR-4. Otherwise business income usually means ITR-3.
            </span>
          </span>
        </label>
        <MoneyField
          control={control}
          name="ltcg112A"
          label="LTCG u/s 112A (listed equity / equity MFs)"
          hint="12.5% on gains above ₹1.25 lakh (not slab rates)"
          error={errors.ltcg112A?.message}
        />
        <MoneyField
          control={control}
          name="otherCapitalGains"
          label="STCG u/s 111A / other LTCG"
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

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string
  description: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription className="mt-1">{description}</CardDescription>
        </div>
        {action}
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  )
}

function CheckboxField({
  registration,
  label,
  description,
}: {
  registration: UseFormRegisterReturn
  label: string
  description?: string
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3">
      <input
        type="checkbox"
        className="mt-0.5 size-4 rounded border-input accent-primary"
        {...registration}
      />
      <span>
        <span className="block text-sm font-medium leading-snug">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
        ) : null}
      </span>
    </label>
  )
}

function MoneyField({
  control,
  name,
  label,
  hint,
  error,
  infoKey,
  allowNegative,
}: {
  control: Control<CalculatorFormValues>
  name: FieldPath<CalculatorFormValues>
  label: string
  hint?: string
  error?: string
  infoKey?: Section80InfoKey
  allowNegative?: boolean
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={name}>{label}</Label>
        {infoKey ? <Section80Tooltip infoKey={infoKey} /> : null}
      </div>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <CurrencyInput
            id={name}
            value={typeof field.value === 'number' ? field.value : 0}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
            aria-invalid={Boolean(error)}
            allowNegative={allowNegative}
          />
        )}
      />
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

function Section80Tooltip({ infoKey }: { infoKey: Section80InfoKey }) {
  const info = SECTION_80_INFO[infoKey]
  return (
    <InfoTooltip label={`About ${info.title}`}>
      <Section80TooltipBody info={info} />
    </InfoTooltip>
  )
}

function Section80TooltipBody({ info }: { info: Section80Info }) {
  return (
    <span className="block space-y-2">
      <span className="block font-semibold text-foreground">{info.title}</span>
      <span className="block text-muted-foreground">{info.summary}</span>
      <span className="block">
        <span className="font-medium text-foreground">Limit: </span>
        <span className="text-muted-foreground">{info.limit}</span>
      </span>
      {info.eligible && info.eligible.length > 0 ? (
        <span className="block">
          <span className="font-medium text-foreground">Often covers: </span>
          <span className="text-muted-foreground">{info.eligible.join('; ')}</span>
        </span>
      ) : null}
      {info.notes && info.notes.length > 0 ? (
        <span className="block space-y-1 text-muted-foreground">
          {info.notes.map((note) => (
            <span key={note} className="block">
              • {note}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  )
}

