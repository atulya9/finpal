import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowLeft,
  ChevronDown,
  FileText,
  Sparkles,
  TrendingDown,
} from 'lucide-react'
import {
  AdditionalInfoSection,
  BasicsSection,
  IncomeTaxFormProvider,
  SalaryExemptionsSection,
  Section80Section,
} from '@/components/calculator/IncomeTaxForm'
import { ItrRecommendationCard } from '@/components/calculator/ItrRecommendationCard'
import {
  defaultCalculatorValues,
  effectiveCalculatorValues,
  hasAdvancedItrAnswers,
  toTaxEngineInput,
  type CalculatorFormValues,
} from '@/components/calculator/schema'
import { RegimeResultCard } from '@/components/calculator/RegimeResultCard'
import { formatInr } from '@/lib/format'
import {
  FORM_LABELS,
  getItrAscertainability,
  needsItrDetailQuestions,
  recommendItr,
} from '@/itr-recommender'
import { compareRegimes } from '@/tax-engine'
import { cn } from '@/lib/utils'

const ITR_DETAILS_ID = 'itr-form-details'

export function IncomeTaxPage() {
  const [values, setValues] = useState<CalculatorFormValues>(defaultCalculatorValues)
  const handleChange = useCallback((next: CalculatorFormValues) => {
    setValues(next)
  }, [])

  const [exemptionsOpen, setExemptionsOpen] = useState(false)
  const [section80Open, setSection80Open] = useState(false)
  const [additionalOpen, setAdditionalOpen] = useState(false)

  const effective = useMemo(() => effectiveCalculatorValues(values), [values])

  const needsDetails = needsItrDetailQuestions({
    residency: values.residentialStatus,
    salaryIncome: values.salaryIncome,
    otherIncome: values.otherIncome,
  })
  const ascertainability = getItrAscertainability({
    residency: values.residentialStatus,
    salaryIncome: values.salaryIncome,
    otherIncome: values.otherIncome,
  })
  const advancedFilled = hasAdvancedItrAnswers(values)
  const itrIsProvisional = needsDetails && !advancedFilled

  const taxInput = useMemo(() => toTaxEngineInput(effective), [effective])
  const comparison = useMemo(() => compareRegimes(taxInput), [taxInput])

  const itrRecommendation = useMemo(
    () =>
      recommendItr({
        salaryIncome: effective.salaryIncome,
        otherIncome: effective.otherIncome,
        housePropertyIncome: effective.housePropertyIncome,
        housePropertyCount: effective.housePropertyCount,
        businessIncome: effective.businessIncome,
        usesPresumptiveTaxation: effective.usesPresumptiveTaxation,
        ltcg112A: effective.ltcg112A,
        otherCapitalGains: effective.otherCapitalGains,
        agriculturalIncomeAbove5k: effective.agriculturalIncomeAbove5k,
        residency: effective.residentialStatus,
        isCompanyDirector: effective.isCompanyDirector,
        heldUnlistedEquityShares: effective.heldUnlistedEquityShares,
        hasForeignAssetsOrIncome: effective.hasForeignAssetsOrIncome,
        hasBroughtForwardLoss: effective.hasBroughtForwardLoss,
        hasEsopTaxDeferred: effective.hasEsopTaxDeferred,
      }),
    [effective],
  )

  const { old, new: neu, recommended, savings } = comparison
  const hasIncome =
    effective.salaryIncome > 0 ||
    effective.otherIncome > 0 ||
    effective.housePropertyIncome > 0 ||
    effective.businessIncome > 0 ||
    effective.ltcg112A > 0 ||
    effective.otherCapitalGains > 0

  const usedDeductions =
    effective.section80C > 0 ||
    effective.hraReceived > 0 ||
    effective.section80DSelf > 0

  const stepBasics = 1
  const stepExemptions = 2
  const stepSection80 = 3
  const stepAdditional = 4
  const stepEstimate = needsDetails ? 5 : 4
  const stepItrDetails = needsDetails ? 6 : 5

  const regimeLabel =
    recommended === 'new' && savings === 0 && old.totalTax === 0
      ? 'Either regime (zero tax)'
      : recommended === 'new'
        ? 'New regime'
        : 'Old regime'

  return (
    <IncomeTaxFormProvider onChange={handleChange}>
      <div className="flex flex-col gap-10">
        <div>
          <Link
            to="/tools"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Income tax calculator</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            FY {comparison.financialYear} (AY {neu.assessmentYear}) — enter income and deductions,
            then review regime and ITR recommendations.
          </p>
        </div>

        <section className="space-y-3">
          <SectionLabel step={stepBasics} title="Income & profile" />
          <BasicsSection />
        </section>

        <CollapsibleSection
          step={stepExemptions}
          title="Salary exemptions"
          subtitle="Optional HRA, LTA, and professional tax for the old regime"
          open={exemptionsOpen}
          onToggle={() => setExemptionsOpen((o) => !o)}
        >
          <SalaryExemptionsSection />
        </CollapsibleSection>

        <CollapsibleSection
          step={stepSection80}
          title="Section 80 deductions"
          subtitle="Optional 80C, 80D, NPS, and other old-regime deductions"
          open={section80Open}
          onToggle={() => setSection80Open((o) => !o)}
        >
          <Section80Section />
        </CollapsibleSection>

        {needsDetails && (
          <CollapsibleSection
            step={stepAdditional}
            title="Additional information"
            subtitle="Optional details like capital gains or business income to refine your ITR form"
            open={additionalOpen}
            onToggle={() => setAdditionalOpen((o) => !o)}
          >
            <AdditionalInfoSection />
          </CollapsibleSection>
        )}

        <section className="space-y-4">
          <SectionLabel step={stepEstimate} title="Tax estimate" />

          {hasIncome ? (
            <div
              className={cn(
                'relative overflow-hidden rounded-2xl border p-5 sm:p-6',
                'bg-gradient-to-br from-primary/12 via-primary/5 to-transparent',
                'border-primary/25 shadow-sm',
              )}
            >
              <div className="pointer-events-none absolute -right-8 -top-8 size-40 rounded-full bg-primary/10 blur-2xl" />
              <div className="relative space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    <Sparkles className="size-3" />
                    Recommendation
                  </div>
                  {itrIsProvisional && (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      ITR may change with more details
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <p className="text-xl font-semibold tracking-tight sm:text-2xl">
                      Use the{' '}
                      <span className="text-primary">{regimeLabel}</span>
                      {' · file '}
                      <span className="text-primary">
                        {FORM_LABELS[itrRecommendation.recommended]}
                      </span>
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {savings > 0 &&
                        !(recommended === 'new' && old.totalTax === 0 && neu.totalTax === 0) && (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                            <TrendingDown className="size-3.5" />
                            Save {formatInr(savings)} vs the other regime
                            {usedDeductions && recommended === 'old' ? ' after deductions' : ''}
                          </span>
                        )}
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="size-3.5 text-primary" />
                        {itrIsProvisional
                          ? 'Likely ITR from current inputs'
                          : itrRecommendation.summary}
                      </span>
                    </div>

                    <a
                      href={`#${ITR_DETAILS_ID}`}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      Why this ITR form?
                      <ArrowDownRight className="size-3.5" />
                    </a>
                  </div>

                  <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[17rem]">
                    <SummaryChip
                      label="New regime"
                      amount={neu.totalTax}
                      active={recommended === 'new'}
                    />
                    <SummaryChip
                      label="Old regime"
                      amount={old.totalTax}
                      active={recommended === 'old'}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              Enter income above to see regime and ITR recommendations.
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <RegimeResultCard
              title="New regime"
              subtitle="Default under Section 115BAC"
              result={neu}
              highlighted={hasIncome && recommended === 'new'}
            />
            <RegimeResultCard
              title="Old regime"
              subtitle="Opt-in · full deductions"
              result={old}
              highlighted={hasIncome && recommended === 'old'}
            />
          </div>
        </section>

        <section id={ITR_DETAILS_ID} className="scroll-mt-20 space-y-3">
          <SectionLabel step={stepItrDetails} title="ITR form details" />
          <ItrRecommendationCard
            recommendation={itrRecommendation}
            provisional={itrIsProvisional}
            ascertainabilityNote={
              ascertainability.ascertainable ? ascertainability.reason : undefined
            }
          />
        </section>

        <p className="text-xs text-muted-foreground">
          Estimates and form suggestions only — not tax advice. Your inputs stay on this device.
        </p>
      </div>
    </IncomeTaxFormProvider>
  )
}

function CollapsibleSection({
  step,
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
  step: number
  title: string
  subtitle: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg text-left transition-colors hover:opacity-90"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
          {step}
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-sm font-semibold uppercase tracking-wide text-foreground">
            {title}
          </span>
          {!open && (
            <span className="mt-0.5 block text-xs font-normal normal-case tracking-normal text-muted-foreground">
              {subtitle}
            </span>
          )}
        </span>
        <span className="h-px min-w-4 flex-1 bg-border" />
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && children}
    </section>
  )
}

function SectionLabel({ step, title }: { step: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
        {step}
      </span>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">{title}</h2>
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

function SummaryChip({
  label,
  amount,
  active,
}: {
  label: string
  amount: number
  active: boolean
}) {
  return (
    <div
      className={cn(
        'rounded-lg border px-2.5 py-2 text-center transition-all',
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25'
          : 'border-border/80 bg-background/80 text-muted-foreground',
      )}
    >
      <p className={cn('text-[11px] font-medium', active && 'text-primary-foreground/80')}>
        {label}
        {active ? ' · best' : ''}
      </p>
      <p className="mt-0.5 text-sm font-bold tabular-nums tracking-tight sm:text-base">
        {formatInr(amount)}
      </p>
    </div>
  )
}
