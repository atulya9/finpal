import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, TrendingUp } from 'lucide-react'
import {
  CapitalGainsFormProvider,
  CapitalGainsInputsCard,
} from '@/components/capital-gains/CapitalGainsForm'
import {
  toCapitalGainsInput,
  type CapitalGainsFormValues,
} from '@/components/capital-gains/schema'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadCapitalGainsValues,
  saveCapitalGainsValues,
} from '@/lib/capital-gains-storage'
import { formatInr } from '@/lib/format'
import { computeCapitalGains } from '@/capital-gains'
import { cn } from '@/lib/utils'

const BUCKET_LABELS = {
  equityStcg: 'Equity STCG (111A)',
  equityLtcg: 'Equity LTCG (112A)',
  otherStcg: 'Other STCG',
  otherLtcg: 'Other LTCG',
} as const

export function CapitalGainsPage() {
  const [initialValues] = useState(() => loadCapitalGainsValues())
  const [values, setValues] = useState<CapitalGainsFormValues>(initialValues)

  const handleChange = useCallback((next: CapitalGainsFormValues) => {
    setValues(next)
    saveCapitalGainsValues(next)
  }, [])

  const result = useMemo(() => computeCapitalGains(toCapitalGainsInput(values)), [values])
  const hasActivity =
    values.lines.some(
      (l) => l.saleValue > 0 || l.costOfAcquisition > 0 || l.transferExpenses > 0,
    ) || values.otherEquityLtcgThisYear > 0

  return (
    <CapitalGainsFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex flex-col gap-10">
        <div>
          <Link
            to="/tools"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Capital gains</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Estimate tax on disposals for FY {result.financialYear} (AY {result.assessmentYear}).
            Equity with STT uses §111A / §112A; other assets use simplified special rates. For full
            return tax (incl. salary), use the{' '}
            <Link
              to="/tools/income-tax"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              income tax calculator
            </Link>
            .
          </p>
        </div>

        <CapitalGainsInputsCard />

        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              ≈
            </span>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Tax estimate
            </h2>
            <span className="h-px flex-1 bg-border" />
          </div>

          {hasActivity ? (
            <>
              <Card className="overflow-hidden border-primary/30">
                <div className="bg-gradient-to-r from-primary to-primary/80 px-5 py-5 text-primary-foreground sm:px-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                        <TrendingUp className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                          Estimated CG tax (incl. cess)
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                          {formatInr(result.totalTax)}
                        </p>
                        <p className="mt-1 text-sm text-primary-foreground/85">
                          Tax {formatInr(result.taxBeforeCess)} + cess {formatInr(result.cess)}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:min-w-[14rem]">
                      <MiniStat
                        label="112A taxable"
                        value={formatInr(result.equityLtcgTaxable)}
                      />
                      <MiniStat
                        label="Exemption used"
                        value={formatInr(result.equityLtcgExemptionUsed)}
                      />
                    </div>
                  </div>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Gain by bucket</CardTitle>
                    <CardDescription>Positive gains only (losses excluded from tax)</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row label="Equity STCG" value={formatInr(result.equityStcg)} />
                    <Row label="Equity LTCG" value={formatInr(result.equityLtcg)} />
                    <Row label="Other STCG" value={formatInr(result.otherStcg)} />
                    <Row label="Other LTCG" value={formatInr(result.otherLtcg)} />
                    <Row
                      label={`§112A exemption (₹${(result.ltcg112AExemption / 1000).toFixed(0)}k)`}
                      value={`− ${formatInr(result.equityLtcgExemptionUsed)}`}
                    />
                    <Row
                      label="Equity LTCG taxable"
                      value={formatInr(result.equityLtcgTaxable)}
                      strong
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Tax breakdown</CardTitle>
                    <CardDescription>
                      STCG {(result.rates.equityStcg * 100).toFixed(0)}% · LTCG{' '}
                      {(result.rates.equityLtcg * 100).toFixed(1)}% · cess{' '}
                      {(result.rates.cess * 100).toFixed(0)}%
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row
                      label={`Equity STCG @ ${(result.rates.equityStcg * 100).toFixed(0)}%`}
                      value={formatInr(result.taxEquityStcg)}
                    />
                    <Row
                      label={`Equity LTCG @ ${(result.rates.equityLtcg * 100).toFixed(1)}%`}
                      value={formatInr(result.taxEquityLtcg)}
                    />
                    <Row
                      label={`Other STCG @ ${(result.rates.otherStcg * 100).toFixed(0)}%`}
                      value={formatInr(result.taxOtherStcg)}
                    />
                    <Row
                      label={`Other LTCG @ ${(result.rates.otherLtcg * 100).toFixed(1)}%`}
                      value={formatInr(result.taxOtherLtcg)}
                    />
                    <Row label="Cess" value={formatInr(result.cess)} />
                    <Row label="Total tax" value={formatInr(result.totalTax)} strong />
                  </CardContent>
                </Card>
              </div>

              {result.lines.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Per-sale net gain</CardTitle>
                    <CardDescription>Sale − cost − expenses</CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full min-w-[28rem] text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="pb-2 pr-3 font-medium">Sale</th>
                          <th className="pb-2 pr-3 font-medium">Term</th>
                          <th className="pb-2 pr-3 font-medium">Bucket</th>
                          <th className="pb-2 font-medium">Net gain</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.lines.map((line, i) => (
                          <tr
                            key={line.id}
                            className="border-b border-border/60 last:border-0"
                          >
                            <td className="py-2 pr-3 font-medium">
                              {line.label || `Sale ${i + 1}`}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {line.term === 'long' ? 'Long' : 'Short'}
                              {line.holdingDays != null
                                ? ` · ${line.holdingDays}d`
                                : line.termMode === 'manual'
                                  ? ' · manual'
                                  : ''}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {BUCKET_LABELS[line.bucket]}
                            </td>
                            <td
                              className={cn(
                                'py-2 tabular-nums font-medium',
                                line.netGain < 0 && 'text-amber-700 dark:text-amber-400',
                              )}
                            >
                              {formatInr(line.netGain)}
                            </td>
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
            </>
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              Enter sale and cost above to estimate capital gains tax.
            </div>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          Estimates only — not tax advice. Grandfathering, set-off of losses, and surcharge are out
          of scope. Your inputs stay on this device.
        </p>
      </div>
    </CapitalGainsFormProvider>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/15 px-2.5 py-2 text-center backdrop-blur-sm">
      <p className="text-[10px] font-medium text-primary-foreground/75">{label}</p>
      <p className="mt-0.5 text-xs font-semibold tabular-nums sm:text-sm">{value}</p>
    </div>
  )
}

function Row({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-4',
        strong ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
    >
      <span>{label}</span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  )
}
