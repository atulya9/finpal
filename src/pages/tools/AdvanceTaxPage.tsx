import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { Landmark } from 'lucide-react'
import {
  AdvanceTaxFormProvider,
  AdvanceTaxInputsCard,
} from '@/components/advance-tax/AdvanceTaxForm'
import {
  toAdvanceTaxInput,
  type AdvanceTaxFormValues,
} from '@/components/advance-tax/schema'
import { DetailRow } from '@/components/tools/DetailRow'
import { EmptyResult } from '@/components/tools/EmptyResult'
import { ResultHero } from '@/components/tools/ResultHero'
import { ResultSectionHeader } from '@/components/tools/ResultSectionHeader'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import { TransferAppliedBanner } from '@/components/tools/TransferAppliedBanner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadAdvanceTaxValues,
  saveAdvanceTaxValues,
} from '@/lib/advance-tax-storage'
import { formatInr } from '@/lib/format'
import {
  applyAdvanceTaxTransfer,
  consumeToolTransfer,
  toConsumedNotice,
  type ConsumedTransfer,
} from '@/lib/tool-transfer'
import { ADVANCE_TAX_THRESHOLD, computeAdvanceTax, type InstalmentRow } from '@/advance-tax'
import { cn } from '@/lib/utils'

/** One line under a quarter’s §234C figure. The rate is always 1% a month. */
function instalmentInterestNote(row: InstalmentRow): string {
  if (row.easePercentApplied != null) return `${row.easePercentApplied}% ease — no 234C`
  if (row.shortfallFor234C > 0) {
    return `${formatInr(row.shortfallFor234C)} short × 1% × ${row.interestMonths234C} months`
  }
  return 'On track'
}

function loadWithTransfer(): {
  values: AdvanceTaxFormValues
  notice: ConsumedTransfer | null
} {
  const base = loadAdvanceTaxValues()
  const transfer = consumeToolTransfer('advance-tax')
  if (!transfer) return { values: base, notice: null }
  const values = applyAdvanceTaxTransfer(base, transfer)
  saveAdvanceTaxValues(values)
  return { values, notice: toConsumedNotice(transfer) }
}

export function AdvanceTaxPage() {
  const [boot] = useState(loadWithTransfer)
  const [values, setValues] = useState<AdvanceTaxFormValues>(boot.values)
  const [transferNotice, setTransferNotice] = useState<ConsumedTransfer | null>(boot.notice)

  const saveDebounced = useDebouncedSave(saveAdvanceTaxValues)

  const handleChange = useCallback((next: AdvanceTaxFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeAdvanceTax(toAdvanceTaxInput(values)), [values])
  const hasTax = values.estimatedTotalTax > 0
  const b = result.interest234BDetail

  return (
    <AdvanceTaxFormProvider initialValues={boot.values} onChange={handleChange}>
      <div className="flex flex-col gap-10 pb-[5.5rem] lg:pb-0">
        <ToolPageHeader
          title="Advance tax"
          description={
            <>
              Plan quarterly advance tax for FY {result.financialYear} (AY {result.assessmentYear}).
              See instalments and a line-by-line interest estimate under Sections 234B and 234C. Get a
              tax figure from the{' '}
              <Link
                to="/tools/income-tax"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                income tax calculator
              </Link>{' '}
              and use the <span className="font-medium text-foreground">Next step</span> callout
              there.
            </>
          }
        />

        {transferNotice ? (
          <TransferAppliedBanner
            notice={transferNotice}
            onDismiss={() => setTransferNotice(null)}
          />
        ) : null}

        <ToolSplit
          inputs={<AdvanceTaxInputsCard />}
          result={
        <section className="space-y-4">
          <ResultSectionHeader title="Payment plan" />

          {hasTax ? (
              <ResultHero
                badge="Estimate"
                badgeIcon={Landmark}
                label={
                  result.advanceTaxRequired
                    ? 'Net tax for advance tax'
                    : 'Advance tax not required'
                }
                amount={formatInr(result.advanceTaxBase)}
                subtitle={
                  result.advanceTaxRequired
                    ? `Remaining ${formatInr(result.totalRemaining)} · paid ${formatInr(result.totalPaid)} · interest ~ ${formatInr(result.totalInterest)}`
                    : `Tax after TDS < ${formatInr(ADVANCE_TAX_THRESHOLD)} (Section 208)`
                }
                stats={[
                  { label: 'Est. tax', value: formatInr(result.estimatedTotalTax) },
                  { label: 'TDS/TCS', value: formatInr(result.tdsTcsCredit) },
                  { label: 'Interest', value: formatInr(result.totalInterest) },
                ]}
              />
          ) : (
            <EmptyResult>
              Enter estimated total tax above to see the instalment plan and interest.
            </EmptyResult>
          )}
        </section>
          }
        />

        {hasTax ? (
          <section className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Quarterly instalments</CardTitle>
                  <CardDescription>
                    Non-company schedule: 15% · 45% · 75% · 100% of net tax
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3 lg:hidden">
                    {result.instalments.map((row) => (
                      <li key={row.id} className="rounded-lg border px-3 py-3 text-sm">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-medium">{row.dueDateLabel}</span>
                          <span className="text-xs text-muted-foreground">
                            {row.cumulativePercent}% cumulative
                          </span>
                        </div>
                        <div className="mt-1 flex items-baseline justify-between gap-3">
                          <span className="text-muted-foreground">Still due</span>
                          <span
                            className={cn(
                              'text-base font-semibold tabular-nums',
                              row.remaining > 0 ? 'text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            {formatInr(row.remaining)}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1 border-t border-border/70 pt-2">
                          <DetailRow label="This slice" value={formatInr(row.instalmentRequired)} />
                          <DetailRow label="Need so far" value={formatInr(row.cumulativeRequired)} />
                          <DetailRow label="Paid so far" value={formatInr(row.cumulativePaid)} />
                        </div>
                        <div className="mt-2 border-t border-border/70 pt-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-muted-foreground">§234C interest</span>
                            <span
                              className={cn(
                                'font-medium tabular-nums',
                                row.interest234C > 0
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {formatInr(row.interest234C)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {instalmentInterestNote(row)}
                            {row.cumulativeShortfall > row.shortfallFor234C
                              ? ` · raw shortfall ${formatInr(row.cumulativeShortfall)}`
                              : ''}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="hidden overflow-x-auto lg:block lg:overflow-visible">
                  <table className="w-full text-left text-sm">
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
                  </div>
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
                      months (3 for Jun / Sep / Dec, 1 for Mar). No 234C if you paid at least 12% by
                      15 Jun or 36% by 15 Sep (targets stay 15% / 45%).
                    </p>
                    <div className="hidden overflow-x-auto rounded-lg border lg:block lg:overflow-visible">
                      <table className="w-full text-left text-sm">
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
                                {row.easePercentApplied != null
                                  ? `${row.easePercentApplied}% ease — no 234C`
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
                      <DetailRow label="90% of net tax" value={formatInr(b.ninetyPercentThreshold)} />
                      <DetailRow label="Paid by 15 Mar" value={formatInr(b.totalPaid)} />
                      <DetailRow
                        label="Base for 234B"
                        value={b.waived ? 'Nil (waived)' : formatInr(b.unpaidAmount)}
                      />
                      <DetailRow
                        label="Calculation"
                        value={
                          b.waived
                            ? 'Paid ≥ 90%'
                            : `${formatInr(b.unpaidAmount)} × 1% × ${b.months}`
                        }
                      />
                      <DetailRow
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
                  <DetailRow label="Estimated total tax" value={formatInr(result.estimatedTotalTax)} />
                  <DetailRow label="TDS / TCS" value={`− ${formatInr(result.tdsTcsCredit)}`} />
                  <DetailRow label="Other credits" value={`− ${formatInr(result.otherTaxCredit)}`} />
                  <DetailRow label="Net liability" value={formatInr(result.netTaxLiability)} strong />
                </CardContent>
              </Card>

              {result.notes.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
          </section>
        ) : null}

        <ToolExplainer toolId="advance-tax" />
        <ToolDock label="Advance tax" amount={formatInr(result.advanceTaxBase)} />
      </div>
    </AdvanceTaxFormProvider>
  )
}

