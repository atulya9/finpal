import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Flame } from 'lucide-react'
import { FireChart } from '@/components/fire/FireChart'
import { FireFormProvider, FireInputsCard } from '@/components/fire/FireForm'
import { toFireInput, type FireFormValues } from '@/components/fire/schema'
import { ResultHero } from '@/components/tools/ResultHero'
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

  const handleChange = useCallback((next: FireFormValues) => {
    setValues(next)
    saveFireValues(next)
  }, [])

  const result = useMemo(() => computeFire(toFireInput(values)), [values])
  const hasPlan = values.expenses.length > 0 && values.withdrawalRates.length > 0

  const heroTarget =
    result.targets.find((t) => t.reached) ??
    result.targets.slice().sort((a, b) => a.fireNumber - b.fireNumber)[0]

  return (
    <FireFormProvider initialValues={boot.values} onChange={handleChange}>
      <div className="flex flex-col gap-10">
        <div>
          <Link
            to="/tools"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">FIRE calculator</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Model expenses and investments as line items (one-time, monthly, or annual), multiple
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

        <FireInputsCard />

        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              ≈
            </span>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              FIRE estimate
            </h2>
            <span className="h-px flex-1 bg-border" />
          </div>

          {hasPlan ? (
            <>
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

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Growth path</CardTitle>
                  <CardDescription>Corpus vs required FIRE level by age</CardDescription>
                </CardHeader>
                <CardContent>
                  <FireChart
                    projection={result.projection}
                    targets={result.targets}
                    currentAge={result.currentAge}
                    chartEndAge={result.chartEndAge}
                    targetFireAge={result.fireAge}
                  />
                </CardContent>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Withdrawal targets</CardTitle>
                    <CardDescription>
                      Corpus needed today vs when you hit each rate (spend grows with expense
                      inflation)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full min-w-[20rem] text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="pb-2 pr-3 font-medium">Target</th>
                          <th className="pb-2 pr-3 font-medium">Rate</th>
                          <th className="pb-2 pr-3 font-medium">Need today</th>
                          <th className="pb-2 pr-3 font-medium">Need at FI</th>
                          <th className="pb-2 font-medium">Projected FI age</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.targets.map((t) => (
                          <tr
                            key={t.id}
                            className="border-b border-border/60 last:border-0"
                          >
                            <td className="py-2 pr-3 font-medium">
                              {t.label || `${t.ratePercent}%`}
                            </td>
                            <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                              {t.ratePercent}%
                            </td>
                            <td className="py-2 pr-3 tabular-nums">
                              {formatInr(t.fireNumber)}
                            </td>
                            <td className="py-2 pr-3 tabular-nums text-muted-foreground">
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
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">One-time expenses paid</CardTitle>
                    <CardDescription>
                      Subtracted from the portfolio when due (by year from now)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {result.projection.some((p) => p.goalsPaidReal > 0) ? (
                      <table className="w-full min-w-[16rem] text-left text-sm">
                        <thead>
                          <tr className="border-b text-xs text-muted-foreground">
                            <th className="pb-2 pr-3 font-medium">Year</th>
                            <th className="pb-2 pr-3 font-medium">Amount paid</th>
                            <th className="pb-2 font-medium">Corpus after</th>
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
                                <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                                  {p.year}
                                </td>
                                <td className="py-2 pr-3 tabular-nums text-amber-800 dark:text-amber-300">
                                  − {formatInr(p.goalsPaidReal)}
                                </td>
                                <td className="py-2 tabular-nums font-medium">
                                  {formatInr(p.corpusReal)}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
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
            </>
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              Add expenses and at least one withdrawal rate to estimate FIRE.
            </div>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          Estimates only — markets, inflation, and goals can differ a lot from these assumptions.
          Your inputs stay on this device.
        </p>
      </div>
    </FireFormProvider>
  )
}


