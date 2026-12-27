import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowLeft,
  ChevronDown,
  FileText,
  Sparkles,
  TrendingDown,
  X,
} from 'lucide-react'
import {
  AdditionalInfoSection,
  BasicsSection,
  IncomeTaxFormProvider,
  SalaryExemptionsSection,
  Section80Section,
} from '@/components/income-tax/IncomeTaxForm'
import { ItrRecommendationCard } from '@/components/income-tax/ItrRecommendationCard'
import {
  hasAdvancedItrAnswers,
  toTaxEngineInput,
  type CalculatorFormValues,
} from '@/components/income-tax/schema'
import { RegimeResultCard } from '@/components/income-tax/RegimeResultCard'
import { Button } from '@/components/ui/button'
import { EmptyResult } from '@/components/tools/EmptyResult'
import { HandoffCallout } from '@/components/tools/HandoffCallout'
import { HeroSurface } from '@/components/tools/HeroSurface'
import { ResultDisclaimer } from '@/components/tools/ResultDisclaimer'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { TransferAppliedBanner } from '@/components/tools/TransferAppliedBanner'
import { loadCalculatorValues, saveCalculatorValues } from '@/lib/income-tax-storage'
import { loadCalculatorUiState, saveCalculatorUiState } from '@/lib/income-tax-ui-storage'
import { formatInr } from '@/lib/format'
import { parseSalaryQueryParam, stripSalaryQueryParam } from '@/lib/salary-query'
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
  salaryNotice: string | null
  consumedSalaryQuery: boolean
} {
  const base = loadCalculatorValues()
  const transfer = consumeToolTransfer('income-tax')
  if (transfer) {
    const values = applyIncomeTaxTransfer(base, transfer)
    saveCalculatorValues(values)
    return {
      values,
      notice: toConsumedNotice(transfer),
      salaryNotice: null,
      consumedSalaryQuery: false,
    }
  }
  const querySalary =
    typeof window === 'undefined' ? null : parseSalaryQueryParam(window.location.search)
  if (querySalary !== null) {
    const values: CalculatorFormValues = {
      ...base,
      salaryIncome: querySalary,
    }
    saveCalculatorValues(values)
    return {
      values,
      notice: null,
      salaryNotice: `Pre-filled ${formatInr(querySalary)} salary from the salary tax breakdown. Adjust deductions below — inputs stay on this device.`,
      consumedSalaryQuery: true,
    }
  }
  return { values: base, notice: null, salaryNotice: null, consumedSalaryQuery: false }
}

export function IncomeTaxPage() {
  const [boot] = useState(loadWithTransfer)
  const [values, setValues] = useState<CalculatorFormValues>(boot.values)
  const [transferNotice, setTransferNotice] = useState<ConsumedTransfer | null>(boot.notice)
  const [salaryNotice, setSalaryNotice] = useState<string | null>(boot.salaryNotice)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!boot.consumedSalaryQuery) return
    const nextSearch = stripSalaryQueryParam(location.search)
    if (nextSearch === location.search) return
    navigate(
      { pathname: location.pathname, search: nextSearch, hash: location.hash },
      { replace: true },
    )
  }, [boot.consumedSalaryQuery, location.hash, location.pathname, location.search, navigate])

  const saveDebounced = useDebouncedSave(saveCalculatorValues)

  const handleChange = useCallback(
    (next: CalculatorFormValues) => {
      setValues(next)
      saveDebounced(next)
    },
    [saveDebounced],
  )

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
    otherCapitalGains: values.otherCapitalGains + values.slabCapitalGains,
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
        otherCapitalGains: values.otherCapitalGains + values.slabCapitalGains,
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
    values.housePropertyIncome !== 0 ||
    values.businessIncome !== 0 ||
    values.ltcg112A > 0 ||
    values.otherCapitalGains > 0 ||
    values.slabCapitalGains > 0

  const usedDeductions =
    old.salaryExemptionsApplied > 0 || old.chapterViaApplied > 0 || old.section80Ccd2Applied > 0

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
      <div className="flex flex-col gap-10 pb-28 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Income tax calculator</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Tax year {comparison.financialYear} — enter income and deductions, then review regime
            and ITR recommendations. HRA, capital gains, and take-home can pre-fill fields via their{' '}
            <span className="font-medium text-foreground">Next step</span> callouts.
          </p>
        </div>

        {transferNotice ? (
          <TransferAppliedBanner
            notice={transferNotice}
            onDismiss={() => setTransferNotice(null)}
          />
        ) : salaryNotice ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-foreground">{salaryNotice}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 self-end sm:self-center"
              onClick={() => setSalaryNotice(null)}
              aria-label="Dismiss salary pre-fill notice"
            >
              <X className="size-3.5" />
              Dismiss
            </Button>
          </div>
        ) : null}

        <ToolSplit
          inputs={
            <>
              <section className="space-y-3">
                <SectionLabel title="Income & profile" />
                <BasicsSection />
              </section>

              <CollapsibleSection
                title="Salary exemptions"
                subtitle="Optional HRA, LTA, and professional tax for the old regime"
                open={exemptionsOpen}
                onToggle={() => setExemptionsOpen((o) => !o)}
              >
                <SalaryExemptionsSection />
              </CollapsibleSection>

              <CollapsibleSection
                title="§80 deductions (now Chapter VIII)"
                subtitle="§80C, §80D, NPS (§80CCD(2) also helps under new regime)"
                open={section80Open}
                onToggle={() => setSection80Open((o) => !o)}
              >
                <Section80Section />
              </CollapsibleSection>

              <CollapsibleSection
                title="Additional information"
                subtitle="Business, property, capital gains, and ITR profile flags"
                open={additionalOpen}
                onToggle={() => setAdditionalOpen((o) => !o)}
              >
                <AdditionalInfoSection />
              </CollapsibleSection>
            </>
          }
          result={
            <section className="space-y-4">
              <SectionLabel title="Tax estimate" />

              {hasIncome ? (
                <HeroSurface>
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

                  <div className="flex flex-col gap-4">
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

                    <div className="grid w-full grid-cols-2 gap-2">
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

                  <ResultDisclaimer toolId="income-tax" />
                </HeroSurface>
              ) : (
                <EmptyResult>Enter income above to see regime and ITR recommendations.</EmptyResult>
              )}
            </section>
          }
        />

        <div className="grid gap-4 md:grid-cols-2">
          <RegimeResultCard
            title="New regime"
            subtitle="Default under §115BAC (now s.202)"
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

        <section id={ITR_DETAILS_ID} className="scroll-mt-20 space-y-3">
          <SectionLabel title="ITR form details" />
          <ItrRecommendationCard
            recommendation={itrRecommendation}
            provisional={itrIsProvisional}
            ascertainabilityNote={
              ascertainability.ascertainable ? ascertainability.reason : undefined
            }
          />
        </section>

        <ToolExplainer toolId="income-tax" />
        <ToolDock
          label={hasIncome ? (isTie ? 'Either regime' : regimeLabel) : 'Tax estimate'}
          amount={
            hasIncome ? formatInr((!isTie && recommended === 'old' ? old : neu).totalTax) : '—'
          }
          aside={hasIncome ? itrRecommendation.recommended : undefined}
          saving={hasIncome && !isTie && savings > 0 ? formatInr(savings) : undefined}
        />
      </div>
    </IncomeTaxFormProvider>
  )
}

function CollapsibleSection({
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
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
        className="flex w-full items-center gap-3 rounded-lg text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold tracking-tight text-foreground">
            {title}
          </span>
          {!open && <span className="mt-0.5 block text-xs text-muted-foreground">{subtitle}</span>}
        </span>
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

function SectionLabel({ title }: { title: string }) {
  return <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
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
