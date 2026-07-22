import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Landmark } from 'lucide-react'
import {
  AdvanceTaxFormProvider,
  AdvanceTaxInputsCard,
} from '@/components/advance-tax/AdvanceTaxForm'
import {
  toAdvanceTaxInput,
  type AdvanceTaxFormValues,
} from '@/components/advance-tax/schema'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadAdvanceTaxValues,
  saveAdvanceTaxValues,
} from '@/lib/advance-tax-storage'
import { formatInr } from '@/lib/format'
import { ADVANCE_TAX_THRESHOLD, computeAdvanceTax } from '@/advance-tax'
import { cn } from '@/lib/utils'

export function AdvanceTaxPage() {
  const [initialValues] = useState(() => loadAdvanceTaxValues())
  const [values, setValues] = useState<AdvanceTaxFormValues>(initialValues)

  const handleChange = useCallback((next: AdvanceTaxFormValues) => {
    setValues(next)
    saveAdvanceTaxValues(next)
  }, [])

  const result = useMemo(() => computeAdvanceTax(toAdvanceTaxInput(values)), [values])
  const hasTax = values.estimatedTotalTax > 0
  const b = result.interest234BDetail

  return (
    <AdvanceTaxFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex flex-col gap-10">
        <div>
          <Link
            to="/tools"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Advance tax</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Plan quarterly advance tax for FY {result.financialYear} (AY {result.assessmentYear}).
            See instalments and a line-by-line interest estimate under Sections 234B and 234C. Get a
            tax figure from the{' '}
            <Link
              to="/tools/income-tax"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              income tax calculator
            </Link>
            .
          </p>
        </div>

        <AdvanceTaxInputsCard />

        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              ≈
            </span>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Payment plan
            </h2>
            <span className="h-px flex-1 bg-border" />
          </div>

          {hasTax ? (
            <>
              <Card className="overflow-hidden border-primary/30">
                <div className="bg-gradient-to-r from-primary to-primary/80 px-5 py-5 text-primary-foreground sm:px-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                        <Landmark className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                          {result.advanceTaxRequired
                            ? 'Net tax for advance tax'
                            : 'Advance tax not required'}
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                          {formatInr(result.advanceTaxBase)}
                        </p>
                        <p className="mt-1 text-sm text-primary-foreground/85">
                          {result.advanceTaxRequired
                            ? `Remaining ${formatInr(result.totalRemaining)} · paid ${formatInr(result.totalPaid)} · interest ~ ${formatInr(result.totalInterest)}`
                            : `Tax after TDS ≤ ${formatInr(ADVANCE_TAX_THRESHOLD)} (Section 208)`}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:min-w-[18rem]">
                      <MiniStat label="Est. tax" value={formatInr(result.estimatedTotalTax)} />
                      <MiniStat label="TDS/TCS" value={formatInr(result.tdsTcsCredit)} />
                      <MiniStat label="Interest" value={formatInr(result.totalInterest)} />
                    </div>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Quarterly instalments</CardTitle>
                  <CardDescription>
                    Non-company schedule: 15% · 45% · 75% · 100% of net tax
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        <th className="pb-2 pr-3 font-medium">Due date</th>
                        <th className="pb-2 pr-3 font-medium">Need (cum.)</th>
                        <th className="pb-2 pr-3 font-medium">Paid (cum.)</th>
                        <th className="pb-2 pr-3 font-medium">This slice</th>
                        <th className="pb-2 pr-3 font-medium">Still due</th>
                        <th className="pb-2 font-medium">§234C</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.instalments.map((row) => (
                        <tr key={row.id} className="border-b border-border/60 last:border-0">
                          <td className="py-2.5 pr-3 font-medium">
                            {row.dueDateLabel}
                            <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                              {row.cumulativePercent}% cumulative
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums text-muted-foreground">
                            {formatInr(row.cumulativeRequired)}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums text-muted-foreground">
                            {formatInr(row.cumulativePaid)}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {formatInr(row.instalmentRequired)}
                          </td>
                          <td
                            className={cn(
                              'py-2.5 pr-3 tabular-nums font-medium',
                              row.remaining > 0 ? 'text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            {formatInr(row.remaining)}
                          </td>
                          <td
                            className={cn(
                              'py-2.5 tabular-nums font-medium',
                              row.interest234C > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-muted-foreground',
                            )}
                          >
                            {formatInr(row.interest234C)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Interest calculation</CardTitle>
                  <CardDescription>
                    Simplified §234C (deferment) and §234B (default) at 1% per month
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Section 234C — instalment deferment
                    </p>
                    <p className="text-xs text-muted-foreground">
                      For each due date: if cumulative paid &lt; required, interest ≈ shortfall × 1% ×
                      months (3 for Jun / Sep / Dec, 1 for Mar). June is waived if you paid at least
                      12% by 15 Jun.
                    </p>
                    <div className="overflow-x-auto rounded-lg border">
                      <table className="w-full min-w-[40rem] text-left text-sm">
                        <thead>
                          <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                            <th className="px-3 py-2 font-medium">Due date</th>
                            <th className="px-3 py-2 font-medium">Shortfall</th>
                            <th className="px-3 py-2 font-medium">Months</th>
                            <th className="px-3 py-2 font-medium">Rate</th>
                            <th className="px-3 py-2 font-medium">Interest</th>
                            <th className="px-3 py-2 font-medium">Note</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.instalments.map((row) => (
                            <tr
                              key={`int-${row.id}`}
                              className="border-b border-border/60 last:border-0"
                            >
                              <td className="px-3 py-2.5 font-medium">{row.dueDateLabel}</td>
                              <td className="px-3 py-2.5 tabular-nums">
                                {formatInr(row.shortfallFor234C)}
                                {row.cumulativeShortfall > row.shortfallFor234C ? (
                                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                    raw shortfall {formatInr(row.cumulativeShortfall)}
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                                {row.interestMonths234C}
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground">1% / mo</td>
                              <td
                                className={cn(
                                  'px-3 py-2.5 tabular-nums font-medium',
                                  row.interest234C > 0 && 'text-amber-700 dark:text-amber-400',
                                )}
                              >
                                {formatInr(row.interest234C)}
                              </td>
                              <td className="px-3 py-2.5 text-xs text-muted-foreground">
                                {row.firstInstalmentEaseApplied
                                  ? '12% ease — no 234C on June'
                                  : row.shortfallFor234C > 0
                                    ? `${formatInr(row.shortfallFor234C)} × 1% × ${row.interestMonths234C}`
                                    : 'On track'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-muted/30 text-sm font-medium">
                            <td className="px-3 py-2.5" colSpan={4}>
                              Total §234C
                            </td>
                            <td className="px-3 py-2.5 tabular-nums">
                              {formatInr(result.interest234C)}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Section 234B — shortfall for the year
                    </p>
                    <p className="text-xs text-muted-foreground">
                      If advance tax paid by 15 Mar is under 90% of net tax, interest ≈ unpaid tax ×
                      1% × {b.months} months (simplified from 1 Apr of the assessment year).
                    </p>
                    <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 text-sm sm:grid-cols-2">
                      <Row label="90% of net tax" value={formatInr(b.ninetyPercentThreshold)} />
                      <Row label="Paid by 15 Mar" value={formatInr(b.totalPaid)} />
                      <Row
                        label="Base for 234B"
                        value={b.waived ? 'Nil (waived)' : formatInr(b.unpaidAmount)}
                      />
                      <Row
                        label="Calculation"
                        value={
                          b.waived
                            ? 'Paid ≥ 90%'
                            : `${formatInr(b.unpaidAmount)} × 1% × ${b.months}`
                        }
                      />
                      <Row
                        label="§234B interest"
                        value={formatInr(b.interest)}
                        strong
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">Total estimated interest</p>
                      <p className="text-xs text-muted-foreground">
                        §234C {formatInr(result.interest234C)} + §234B {formatInr(result.interest234B)}
                      </p>
                    </div>
                    <p className="text-xl font-bold tabular-nums tracking-tight">
                      {formatInr(result.totalInterest)}
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Credits</CardTitle>
                  <CardDescription>How net liability was derived</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm sm:max-w-md">
                  <Row label="Estimated total tax" value={formatInr(result.estimatedTotalTax)} />
                  <Row label="TDS / TCS" value={`− ${formatInr(result.tdsTcsCredit)}`} />
                  <Row label="Other credits" value={`− ${formatInr(result.otherTaxCredit)}`} />
                  <Row label="Net liability" value={formatInr(result.netTaxLiability)} strong />
                </CardContent>
              </Card>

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
              Enter estimated total tax above to see the instalment plan and interest.
            </div>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          Planning estimates only — not tax advice. Pay advance tax via the Income Tax portal (ITNS
          challan). Interest is a simplified 1% per month model; day-count and special exceptions
          may differ. Your inputs stay on this device.
        </p>
      </div>
    </AdvanceTaxFormProvider>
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
