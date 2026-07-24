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
  hasAdvancedItrAnswers,
  toTaxEngineInput,
  type CalculatorFormValues,
} from '@/components/calculator/schema'
import { RegimeResultCard } from '@/components/calculator/RegimeResultCard'
import { HandoffCallout } from '@/components/tools/HandoffCallout'
import { TransferAppliedBanner } from '@/components/tools/TransferAppliedBanner'
import {
  loadCalculatorValues,
  saveCalculatorValues,
} from '@/lib/calculator-storage'
import {
  loadCalculatorUiState,
  saveCalculatorUiState,
} from '@/lib/calculator-ui-storage'
import { formatInr } from '@/lib/format'
import {
  applyIncomeTaxTransfer,
  buildIncomeTaxToAdvanceTaxTransfer,
  consumeToolTransfer,
  toConsumedNotice,
  type ConsumedTransfer,
} from '@/lib/tool-transfer'
import { FORM_LABELS, getItrAscertainability, recommendItr } from '@/itr-recommender'
import { compareRegimes } from '@/tax-engine'
import { cn } from '@/lib/utils'

const ITR_DETAILS_ID = 'itr-form-details'

function loadWithTransfer(): {
  values: CalculatorFormValues
  notice: ConsumedTransfer | null
} {
  const base = loadCalculatorValues()
  const transfer = consumeToolTransfer('income-tax')
  if (!transfer) return { values: base, notice: null }
  const values = applyIncomeTaxTransfer(base, transfer)
  saveCalculatorValues(values)
  return { values, notice: toConsumedNotice(transfer) }
}

export function IncomeTaxPage() {
  const [boot] = useState(loadWithTransfer)
  const [values, setValues] = useState<CalculatorFormValues>(boot.values)
  const [transferNotice, setTransferNotice] = useState<ConsumedTransfer | null>(boot.notice)

  const handleChange = useCallback((next: CalculatorFormValues) => {
    setValues(next)
    saveCalculatorValues(next)
  }, [])

  const [uiState, setUiState] = useState(() => loadCalculatorUiState())
  const { exemptionsOpen, section80Open, additionalOpen } = uiState

  const setExemptionsOpen = useCallback((open: boolean | ((prev: boolean) => boolean)) => {
    setUiState((prev) => {
      const nextOpen = typeof open === 'function' ? open(prev.exemptionsOpen) : open
      const next = { ...prev, exemptionsOpen: nextOpen }
      saveCalculatorUiState(next)
      return next
    })
  }, [])
  const setSection80Open = useCallback((open: boolean | ((prev: boolean) => boolean)) => {
    setUiState((prev) => {
      const nextOpen = typeof open === 'function' ? open(prev.section80Open) : open
      const next = { ...prev, section80Open: nextOpen }
      saveCalculatorUiState(next)
      return next
    })
  }, [])
  const setAdditionalOpen = useCallback((open: boolean | ((prev: boolean) => boolean)) => {
    setUiState((prev) => {
      const nextOpen = typeof open === 'function' ? open(prev.additionalOpen) : open
      const next = { ...prev, additionalOpen: nextOpen }
      saveCalculatorUiState(next)
      return next
    })
  }, [])

  const taxInput = useMemo(() => toTaxEngineInput(values), [values])
  const comparison = useMemo(() => compareRegimes(taxInput), [taxInput])

  const ascertainability = getItrAscertainability({
    residency: values.residentialStatus,
    salaryIncome: values.salaryIncome,
    otherIncome: values.otherIncome,
    businessIncome: values.businessIncome,
    housePropertyIncome: values.housePropertyIncome,
    ltcg112A: values.ltcg112A,
    otherCapitalGains: values.otherCapitalGains,
  })
  const advancedFilled = hasAdvancedItrAnswers(values)
  const itrIsProvisional =
    !ascertainability.ascertainable && !advancedFilled && values.residentialStatus === 'resident'

  const itrRecommendation = useMemo(
    () =>
      recommendItr({
        salaryIncome: values.salaryIncome,
        otherIncome: values.otherIncome,
        housePropertyIncome: values.housePropertyIncome,
        housePropertyCount: values.housePropertyCount,
        businessIncome: values.businessIncome,
        usesPresumptiveTaxation: values.usesPresumptiveTaxation,
        ltcg112A: values.ltcg112A,
        otherCapitalGains: values.otherCapitalGains,
        agriculturalIncomeAbove5k: values.agriculturalIncomeAbove5k,
        residency: values.residentialStatus,
        isCompanyDirector: values.isCompanyDirector,
        heldUnlistedEquityShares: values.heldUnlistedEquityShares,
        hasForeignAssetsOrIncome: values.hasForeignAssetsOrIncome,
        hasBroughtForwardLoss: values.hasBroughtForwardLoss,
        hasEsopTaxDeferred: values.hasEsopTaxDeferred,
      }),
    [values],
  )

  const { old, new: neu, recommended, savings, isTie } = comparison
  const hasIncome =
    values.salaryIncome > 0 ||
    values.otherIncome > 0 ||
    values.housePropertyIncome > 0 ||
    values.businessIncome > 0 ||
    values.ltcg112A > 0 ||
    values.otherCapitalGains > 0

  const usedDeductions =
    old.salaryExemptionsApplied > 0 ||
    old.chapterViaApplied > 0 ||
    old.section80Ccd2Applied > 0

  const regimeLabel = isTie
    ? old.totalTax === 0
      ? 'Either regime (zero tax)'
      : 'Either regime'
    : recommended === 'new'
      ? 'New regime'
      : 'Old regime'

  const regimeHeadline = isTie
    ? old.totalTax === 0
      ? 'Both regimes result in zero tax — choose whichever you prefer.'
      : 'Both regimes result in the same tax — choose whichever you prefer.'
    : null

  return (
    <IncomeTaxFormProvider initialValues={boot.values} onChange={handleChange}>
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
            then review regime and ITR recommendations. HRA, capital gains, and take-home can
            pre-fill fields via their <span className="font-medium text-foreground">Next step</span>{' '}
            callouts.
          </p>
        </div>

        {transferNotice ? (
          <TransferAppliedBanner
            notice={transferNotice}
            onDismiss={() => setTransferNotice(null)}
          />
        ) : null}

        <section className="space-y-3">
          <SectionLabel step={1} title="Income & profile" />
          <BasicsSection />
        </section>

        <CollapsibleSection
          step={2}
          title="Salary exemptions"
          subtitle="Optional HRA, LTA, and professional tax for the old regime"
          open={exemptionsOpen}
          onToggle={() => setExemptionsOpen((o) => !o)}
        >
          <SalaryExemptionsSection />
        </CollapsibleSection>

        <CollapsibleSection
          step={3}
          title="Section 80 deductions"
          subtitle="80C, 80D, NPS (80CCD(2) also helps under new regime)"
          open={section80Open}
          onToggle={() => setSection80Open((o) => !o)}
        >
          <Section80Section />
        </CollapsibleSection>

        <CollapsibleSection
          step={4}
          title="Additional information"
          subtitle="Business, property, capital gains, and ITR profile flags"
          open={additionalOpen}
          onToggle={() => setAdditionalOpen((o) => !o)}
        >
          <AdditionalInfoSection />
        </CollapsibleSection>

        <section className="space-y-4">
          <SectionLabel step={5} title="Tax estimate" />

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
                      {isTie ? (
                        <>
                          <span className="text-primary">{regimeLabel}</span>
                          {' · file '}
                          <span className="text-primary">
                            {FORM_LABELS[itrRecommendation.recommended]}
                          </span>
                        </>
                      ) : (
                        <>
                          Use the <span className="text-primary">{regimeLabel}</span>
                          {' · file '}
                          <span className="text-primary">
                            {FORM_LABELS[itrRecommendation.recommended]}
                          </span>
                        </>
                      )}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {isTie && regimeHeadline && (
                        <span className="font-medium text-foreground">{regimeHeadline}</span>
                      )}
                      {savings > 0 && !isTie && (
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
                      active={isTie || recommended === 'new'}
                      tie={isTie}
                    />
                    <SummaryChip
                      label="Old regime"
                      amount={old.totalTax}
                      active={isTie || recommended === 'old'}
                      tie={isTie}
                    />
                  </div>
                </div>

                <HandoffCallout
                  target="advance-tax"
                  title="Next: plan advance tax"
                  description={`Send ${formatInr(isTie || recommended === 'new' ? neu.totalTax : old.totalTax)} (recommended regime) — stays on this device`}
                  buttonLabel="Open advance tax"
                  buildTransfer={() =>
                    buildIncomeTaxToAdvanceTaxTransfer(
                      isTie || recommended === 'new' ? neu.totalTax : old.totalTax,
                    )
                  }
                />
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
              highlighted={hasIncome && (isTie || recommended === 'new')}
              tie={hasIncome && isTie}
            />
            <RegimeResultCard
              title="Old regime"
              subtitle="Opt-in · full deductions"
              result={old}
              highlighted={hasIncome && (isTie || recommended === 'old')}
              tie={hasIncome && isTie}
            />
          </div>
        </section>

        <section id={ITR_DETAILS_ID} className="scroll-mt-20 space-y-3">
          <SectionLabel step={6} title="ITR form details" />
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
  tie = false,
}: {
  label: string
  amount: number
  active: boolean
  tie?: boolean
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
        {active ? (tie ? ' · same' : ' · best') : ''}
      </p>
      <p className="mt-0.5 text-sm font-bold tabular-nums tracking-tight sm:text-base">
        {formatInr(amount)}
      </p>
    </div>
  )
}
