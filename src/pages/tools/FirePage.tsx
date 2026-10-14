import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { ArrowLeft, Flame } from 'lucide-react'
import { FireChart } from '@/components/fire/FireChart'
import { FireFormProvider, FireInputsCard } from '@/components/fire/FireForm'
import { toFireInput, type FireFormValues } from '@/components/fire/schema'
import { ResultHero } from '@/components/tools/ResultHero'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { TransferAppliedBanner } from '@/components/tools/TransferAppliedBanner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { loadFireValues, saveFireValues } from '@/lib/fire-storage'
import { formatInr } from '@/lib/format'
import {
  applyFireTransfer,
  consumeToolTransfer,
  toConsumedNotice,
  type ConsumedTransfer,
} from '@/lib/tool-transfer'
import { computeFire } from '@/fire'

function loadWithTransfer(): {
  values: FireFormValues
  notice: ConsumedTransfer | null
} {
  const base = loadFireValues()
  const transfer = consumeToolTransfer('fire')
  if (!transfer) return { values: base, notice: null }
  const values = applyFireTransfer(base, transfer)
  saveFireValues(values)
  return { values, notice: toConsumedNotice(transfer) }
}

export function FirePage() {
  const [boot] = useState(loadWithTransfer)
  const [values, setValues] = useState<FireFormValues>(boot.values)
  const [transferNotice, setTransferNotice] = useState<ConsumedTransfer | null>(boot.notice)

  const saveDebounced = useDebouncedSave(saveFireValues)

  const handleChange = useCallback((next: FireFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeFire(toFireInput(values)), [values])
  const hasPlan = values.expenses.length > 0 && values.withdrawalRates.length > 0

  const heroTarget =
    result.targets.find((t) => t.reached) ??
    result.targets.slice().sort((a, b) => a.fireNumber - b.fireNumber)[0]

  return (
    <FireFormProvider initialValues={boot.values} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-40 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">FIRE calculator</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Model recurring and one-time expenses and investments, optional end dates, multiple
            withdrawal-rate targets, and a growth chart. All figures in today&apos;s rupees —
            planning sketch only, not advice.
          </p>
        </div>

        {transferNotice ? (
          <TransferAppliedBanner
            notice={transferNotice}
            onDismiss={() => setTransferNotice(null)}
          />
        ) : null}

        <ToolSplit
          layout="stack"
          inputs={<FireInputsCard />}
          result={
        <section className="space-y-4">
          <h2 className="text-base font-semibold tracking-tight">FIRE estimate</h2>

          {hasPlan ? (
              <ResultHero
                badge="Estimate"
                badgeIcon={Flame}
                label={
                  result.earliestYearsToFire != null
                    ? 'Earliest target reached'
                    : 'FIRE targets'
                }
                amount={
                  result.earliestFireAge != null
                    ? `Age ${result.earliestFireAge}`
                    : heroTarget
                      ? formatInr(heroTarget.fireNumber)
                      : '—'
                }
                subtitle={
                  result.earliestFireAge != null
                    ? `FI in ${result.earliestYearsToFire} years · spend ${formatInr(result.annualExpensesToday)}/yr`
                    : `Not reached in range · spend ${formatInr(result.annualExpensesToday)}/yr`
                }
              />
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              Add expenses and at least one withdrawal rate to estimate FIRE.
            </div>
          )}
        </section>
          }
        />

        {hasPlan ? (
          <section className="space-y-4">
              <Card className="min-w-0 overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Growth path</CardTitle>
                  <CardDescription>Corpus vs required FIRE level by age</CardDescription>
                </CardHeader>
                <CardContent className="min-w-0">
                  <FireChart
                    projection={result.projection}
                    targets={result.targets}
                    currentAge={result.currentAge}
                    chartEndAge={result.chartEndAge}
                    targetFireAge={result.fireAge}
                  />
                </CardContent>
              </Card>

              <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                <Card className="min-w-0 overflow-hidden">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Withdrawal targets</CardTitle>
                    <CardDescription>
                      Corpus needed today vs when you hit each rate (spend grows with expense
                      inflation)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="min-w-0">
                    {/* Mobile: stacked rows — wide INR values never force page scroll */}
                    <ul className="space-y-3 sm:hidden">
                      {result.targets.map((t) => {
                        const fiAge =
                          t.yearsToReach != null
                            ? result.currentAge + t.yearsToReach
                            : null
                        return (
                          <li
                            key={t.id}
                            className="rounded-lg border border-border/70 bg-muted/10 px-3 py-2.5"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="min-w-0 truncate text-sm font-semibold">
                                {t.label || `${t.ratePercent}%`}
                              </p>
                              <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                {t.ratePercent}% SWR
                              </p>
                            </div>
                            <dl className="mt-2 space-y-1.5 text-sm">
                              <div className="flex items-start justify-between gap-3">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                  Need today
                                </dt>
                                <dd className="min-w-0 break-all text-right tabular-nums font-medium">
                                  {formatInr(t.fireNumber)}
                                </dd>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                  Need at FI
                                </dt>
                                <dd className="min-w-0 break-all text-right tabular-nums text-muted-foreground">
                                  {t.fireNumberAtReach != null
                                    ? formatInr(t.fireNumberAtReach)
                                    : '—'}
                                </dd>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                  Projected FI age
                                </dt>
                                <dd className="tabular-nums font-medium">
                                  {fiAge != null ? fiAge : '—'}
                                </dd>
                              </div>
                            </dl>
                          </li>
                        )
                      })}
                    </ul>

                    {/* sm+: compact table that stays within the card */}
                    <div className="hidden min-w-0 sm:block">
                      <table className="w-full table-fixed text-left text-sm">
                        <thead>
                          <tr className="border-b text-xs text-muted-foreground">
                            <th className="w-[18%] pb-2 pr-2 font-medium">Target</th>
                            <th className="w-[12%] pb-2 pr-2 font-medium">Rate</th>
                            <th className="w-[28%] pb-2 pr-2 font-medium">Need today</th>
                            <th className="w-[28%] pb-2 pr-2 font-medium">Need at FI</th>
                            <th className="w-[14%] pb-2 font-medium">FI age</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.targets.map((t) => (
                            <tr
                              key={t.id}
                              className="border-b border-border/60 last:border-0"
                            >
                              <td className="truncate py-2 pr-2 font-medium">
                                {t.label || `${t.ratePercent}%`}
                              </td>
                              <td className="py-2 pr-2 tabular-nums text-muted-foreground">
                                {t.ratePercent}%
                              </td>
                              <td className="break-all py-2 pr-2 tabular-nums text-xs sm:text-sm">
                                {formatInr(t.fireNumber)}
                              </td>
                              <td className="break-all py-2 pr-2 tabular-nums text-xs text-muted-foreground sm:text-sm">
                                {t.fireNumberAtReach != null
                                  ? formatInr(t.fireNumberAtReach)
                                  : '—'}
                              </td>
                              <td className="py-2 tabular-nums font-medium">
                                {t.yearsToReach != null
                                  ? result.currentAge + t.yearsToReach
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                <Card className="min-w-0 overflow-hidden">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">One-time expenses paid</CardTitle>
                    <CardDescription>
                      Subtracted from the portfolio when due (by year from now)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="min-w-0">
                    {result.projection.some((p) => p.goalsPaidReal > 0) ? (
                      <>
                        <ul className="space-y-2.5 sm:hidden">
                          {result.projection
                            .filter((p) => p.goalsPaidReal > 0)
                            .map((p) => (
                              <li
                                key={p.year}
                                className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-muted/10 px-3 py-2.5 text-sm"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs text-muted-foreground">
                                    Year {p.year}
                                  </p>
                                  <p className="break-all tabular-nums text-amber-800 dark:text-amber-300">
                                    − {formatInr(p.goalsPaidReal)}
                                  </p>
                                </div>
                                <div className="min-w-0 text-right">
                                  <p className="text-xs text-muted-foreground">Corpus after</p>
                                  <p className="break-all tabular-nums font-medium">
                                    {formatInr(p.corpusReal)}
                                  </p>
                                </div>
                              </li>
                            ))}
                        </ul>
                        <div className="hidden min-w-0 sm:block">
                          <table className="w-full table-fixed text-left text-sm">
                            <thead>
                              <tr className="border-b text-xs text-muted-foreground">
                                <th className="w-[15%] pb-2 pr-2 font-medium">Year</th>
                                <th className="w-[42%] pb-2 pr-2 font-medium">Amount paid</th>
                                <th className="w-[43%] pb-2 font-medium">Corpus after</th>
                              </tr>
                            </thead>
                            <tbody>
                              {result.projection
                                .filter((p) => p.goalsPaidReal > 0)
                                .map((p) => (
                                  <tr
                                    key={p.year}
                                    className="border-b border-border/60 last:border-0"
                                  >
                                    <td className="py-2 pr-2 tabular-nums text-muted-foreground">
                                      {p.year}
                                    </td>
                                    <td className="break-all py-2 pr-2 tabular-nums text-xs text-amber-800 dark:text-amber-300 sm:text-sm">
                                      − {formatInr(p.goalsPaidReal)}
                                    </td>
                                    <td className="break-all py-2 tabular-nums text-xs font-medium sm:text-sm">
                                      {formatInr(p.corpusReal)}
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No one-time expenses hit in this projection.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {result.notes.length > 0 ? (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              ) : null}
          </section>
        ) : null}

        <ToolExplainer toolId="fire" />
        <ToolDock
          label="FIRE"
          amount={hasPlan ? undefined : '—'}
          figures={
            hasPlan
              ? result.targets.map((target) => {
                  const age =
                    target.yearsToReach != null
                      ? result.currentAge + target.yearsToReach
                      : null
                  const name = target.label.trim()
                    ? `${target.label.trim()} · ${target.ratePercent}%`
                    : `${target.ratePercent}%`
                  return {
                    id: target.id,
                    name,
                    value: age != null ? `Age ${age}` : '—',
                    quiet: age == null,
                  }
                })
              : undefined
          }
        />
      </div>
    </FireFormProvider>
  )
}


