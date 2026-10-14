import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { ArrowLeft, TrendingUp } from 'lucide-react'
import {
  StepUpSipFormProvider,
  StepUpSipInputsCard,
} from '@/components/step-up-sip/StepUpSipForm'
import {
  SipCompositionDonut,
  SipYearChart,
} from '@/components/step-up-sip/StepUpSipCharts'
import {
  toStepUpSipInput,
  type StepUpSipFormValues,
} from '@/components/step-up-sip/schema'
import { HandoffCallout } from '@/components/tools/HandoffCallout'
import { ResultHero } from '@/components/tools/ResultHero'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadStepUpSipValues,
  saveStepUpSipValues,
} from '@/lib/step-up-sip-storage'
import { formatInr } from '@/lib/format'
import { buildStepUpSipToFireTransfer } from '@/lib/tool-transfer'
import { computeStepUpSip } from '@/step-up-sip'
import { cn } from '@/lib/utils'

export function StepUpSipPage() {
  const [initialValues] = useState(() => loadStepUpSipValues())
  const [values, setValues] = useState<StepUpSipFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveStepUpSipValues)

  const handleChange = useCallback((next: StepUpSipFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeStepUpSip(toStepUpSipInput(values)), [values])
  const hasAmounts = values.monthlySip > 0 || values.initialCorpus > 0
  const hasTenure = values.years != null && values.years > 0
  const hasPlan = hasAmounts && hasTenure
  const showReal =
    values.showInflationAdjusted &&
    values.inflationPercent != null &&
    values.inflationPercent > 0

  const canSendToFire = hasAmounts

  return (
    <StepUpSipFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-40 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Step-up SIP</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Project corpus growth when your monthly SIP increases once a year. Assumed constant
            returns — not a guarantee. For multi-goal planning see the{' '}
            <Link
              to="/tools/fire"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              FIRE calculator
            </Link>
            .
          </p>
        </div>

        <ToolSplit
          inputs={<StepUpSipInputsCard />}
          result={
        <section className="space-y-4">
          <h2 className="text-base font-semibold tracking-tight">Projection</h2>

          {hasPlan ? (
              <ResultHero
                badge="Estimate"
                badgeIcon={TrendingUp}
                label="Estimated maturity (nominal)"
                amount={formatInr(result.maturityValue)}
                subtitle={
                  <>
                    {result.years} years · {result.annualReturnPercent}% p.a. · step-up{' '}
                    {result.stepUpPercent}%
                    {showReal ? (
                      <span className="mt-1.5 block font-medium text-foreground">
                        Today’s ₹: {formatInr(result.maturityValueReal)}
                        <span className="font-normal text-muted-foreground">
                          {' '}
                          · inflation {result.inflationPercent}%
                        </span>
                      </span>
                    ) : null}
                    {showReal ? (
                      <span className="mt-1 block text-xs">
                        Nominal figures are account rupees. Today’s ₹ convert future corpus and each
                        SIP to purchasing power at {result.inflationPercent}% inflation.
                      </span>
                    ) : null}
                  </>
                }
                stats={[
                  { label: 'Total invested', value: formatInr(result.totalOutlay) },
                  { label: 'Est. gains', value: formatInr(result.estimatedGains) },
                  { label: 'Final SIP / mo', value: formatInr(result.finalMonthlySip) },
                ]}
                secondaryStatsTitle={
                  showReal
                    ? `Inflation-adjusted (today’s ₹ · ${result.inflationPercent}%)`
                    : undefined
                }
                secondaryStats={
                  showReal
                    ? [
                        {
                          label: 'Invested',
                          value: formatInr(result.totalOutlayReal),
                        },
                        {
                          label: 'Gains',
                          value: formatInr(result.estimatedGainsReal),
                        },
                        {
                          label: 'Maturity',
                          value: formatInr(result.maturityValueReal),
                        },
                      ]
                    : undefined
                }
              >
                {canSendToFire ? (
                  <HandoffCallout
                    target="fire"
                    title="Next: plan FIRE with this SIP"
                    description="Add this monthly SIP (and corpus, if any) as investment lines — stays on this device"
                    buttonLabel="Open FIRE calculator"
                    buildTransfer={() => buildStepUpSipToFireTransfer(values)}
                  />
                ) : null}
              </ResultHero>
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              {!hasAmounts
                ? 'Enter a monthly SIP or starting corpus to see the projection.'
                : !hasTenure
                  ? 'Enter a tenure (years) to see the projection.'
                  : 'Enter plan details to see the projection.'}
            </div>
          )}
        </section>
          }
        />

        {hasPlan ? (
          <section className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
                <Card className="flex h-full flex-col">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Invested vs gains</CardTitle>
                    <CardDescription>
                      Nominal share of maturity from contributions vs estimated growth
                      {showReal ? ' · real strip below' : ''}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-center py-6">
                    <SipCompositionDonut
                      invested={result.totalOutlay}
                      gains={Math.max(0, result.estimatedGains)}
                      realSummary={
                        showReal
                          ? {
                              inflationPercent: result.inflationPercent,
                              maturityReal: result.maturityValueReal,
                              investedReal: result.totalOutlayReal,
                              gainsReal: result.estimatedGainsReal,
                            }
                          : undefined
                      }
                    />
                  </CardContent>
                </Card>

                <Card className="flex h-full flex-col">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Year-by-year growth</CardTitle>
                    <CardDescription>
                      {showReal
                        ? 'Invested, corpus (nominal), and corpus in today’s ₹'
                        : 'Cumulative SIP invested vs corpus (nominal)'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-center pt-2">
                    <SipYearChart yearly={result.yearly} showReal={showReal} />
                  </CardContent>
                </Card>
              </div>

              {result.yearly.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Year-by-year table</CardTitle>
                    <CardDescription>
                      Corpus and contributions at each year end
                      {showReal
                        ? ` · extra columns in today’s ₹ at ${result.inflationPercent}% inflation`
                        : ''}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto lg:overflow-visible">
                    <table
                      className={cn(
                        'w-full text-left text-sm',
                        showReal ? 'min-w-[52rem] lg:min-w-0' : 'min-w-[36rem] lg:min-w-0',
                      )}
                    >
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="pb-2 pr-3 font-medium">Year</th>
                          <th className="pb-2 pr-3 font-medium">SIP / mo</th>
                          <th className="pb-2 pr-3 font-medium">Invested</th>
                          <th className="pb-2 pr-3 font-medium">Corpus</th>
                          <th className={cn('pb-2 font-medium', showReal && 'pr-3')}>Gains</th>
                          {showReal ? (
                            <>
                              <th className="pb-2 pr-3 font-medium">Invested (today’s ₹)</th>
                              <th className="pb-2 pr-3 font-medium">Corpus (today’s ₹)</th>
                              <th className="pb-2 font-medium">Gains (today’s ₹)</th>
                            </>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {result.yearly.map((row) => (
                          <tr key={row.year} className="border-b border-border/60 last:border-0">
                            <td className="py-2 pr-3 font-medium">{row.year}</td>
                            <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                              {formatInr(row.monthlySip)}
                            </td>
                            <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                              {formatInr(row.totalInvested)}
                            </td>
                            <td className="py-2 pr-3 tabular-nums font-medium">
                              {formatInr(row.corpus)}
                            </td>
                            <td
                              className={cn(
                                'py-2 tabular-nums',
                                showReal && 'pr-3',
                                gainClass(row.gains),
                              )}
                            >
                              {formatInr(row.gains)}
                            </td>
                            {showReal ? (
                              <>
                                <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                                  {formatInr(row.totalInvestedReal)}
                                </td>
                                <td className="py-2 pr-3 tabular-nums font-medium">
                                  {formatInr(row.corpusReal)}
                                </td>
                                <td className={cn('py-2 tabular-nums', gainClass(row.gainsReal))}>
                                  {formatInr(row.gainsReal)}
                                </td>
                              </>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}

              {result.notes.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
          </section>
        ) : null}

        <ToolExplainer toolId="step-up-sip" />
        <ToolDock
          label={showReal ? 'Maturity in today’s ₹' : 'Maturity'}
          amount={formatInr(showReal ? result.maturityValueReal : result.maturityValue)}
          shares={
            hasPlan
              ? [
                  {
                    id: 'invested',
                    name: 'Invested',
                    amount: formatInr(showReal ? result.totalOutlayReal : result.totalOutlay),
                    weight: Math.max(0, showReal ? result.totalOutlayReal : result.totalOutlay),
                  },
                  {
                    id: 'gains',
                    name:
                      (showReal ? result.estimatedGainsReal : result.estimatedGains) < 0
                        ? 'Shortfall'
                        : 'Gains',
                    amount: formatInr(
                      Math.abs(showReal ? result.estimatedGainsReal : result.estimatedGains),
                    ),
                    weight: Math.max(
                      0,
                      showReal ? result.estimatedGainsReal : result.estimatedGains,
                    ),
                  },
                ]
              : undefined
          }
        />
      </div>
    </StepUpSipFormProvider>
  )
}

function gainClass(gains: number): string {
  if (gains > 0) return 'text-emerald-600 dark:text-emerald-400'
  if (gains < 0) return 'text-amber-600 dark:text-amber-400'
  return 'text-muted-foreground'
}
