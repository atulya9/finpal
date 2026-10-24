import { Banknote } from 'lucide-react'
import {
  EmiCompositionDonut,
  EmiYearChart,
} from '@/components/loan-emi/LoanEmiCharts'
import { HandoffCallout } from '@/components/tools/HandoffCallout'
import { ResultHero } from '@/components/tools/ResultHero'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatInr, formatMonthsAsYearsMonths } from '@/lib/format'
import { buildLoanEmiToFireTransfer } from '@/lib/tool-transfer'
import type { LoanEmiBreakdown } from '@/loan-emi'
import { toLoanEmiInput, type LoanEmiFormValues } from './schema'

/** Display labels for scheduled vs actual loan life (prepayments can close it early). */
function tenureLabels(result: LoanEmiBreakdown) {
  const scheduledTenureLabel =
    result.tenureYears > 0 && result.tenureExtraMonths > 0
      ? `${result.tenureYears}y ${result.tenureExtraMonths}m`
      : result.tenureYears > 0
        ? `${result.tenureYears} years`
        : result.tenureMonths > 0
          ? `${result.tenureMonths} months`
          : '—'

  const closesEarly =
    result.monthsToClose > 0 && result.monthsToClose < result.tenureMonths
  const actualCloseLabel =
    result.monthsToClose > 0
      ? formatMonthsAsYearsMonths(result.monthsToClose)
      : scheduledTenureLabel

  return { scheduledTenureLabel, closesEarly, actualCloseLabel }
}

/** Hero for the split's result column: EMI, totals, FIRE handoff, or an empty prompt. */
export function LoanEmiResultSummary({
  result,
  values,
  hasPlan,
  hasPrincipal,
  hasTenure,
  showRevisedEmi,
}: {
  result: LoanEmiBreakdown
  values: LoanEmiFormValues
  hasPlan: boolean
  hasPrincipal: boolean
  hasTenure: boolean
  showRevisedEmi: boolean
}) {
  const { scheduledTenureLabel, closesEarly, actualCloseLabel } = tenureLabels(result)

  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold tracking-tight">EMI estimate</h2>

      {hasPlan ? (
        <ResultHero
          badge="Estimate"
          badgeIcon={Banknote}
          label={showRevisedEmi ? 'Revised monthly EMI' : 'Monthly EMI'}
          amount={formatInr(showRevisedEmi ? result.revisedEmi : result.emi)}
          subtitle={
            <>
              Principal {formatInr(result.principal)} · {result.annualRatePercent}% p.a. ·{' '}
              {closesEarly ? (
                <>
                  closes in {actualCloseLabel} (scheduled {scheduledTenureLabel})
                </>
                ) : (
                  <>
                    {scheduledTenureLabel} ({result.tenureMonths} instalments)
                  </>
                )}
                {showRevisedEmi ? ` · was ${formatInr(result.emi)}` : null}
              </>
            }
            stats={[
              { label: 'Total interest', value: formatInr(result.totalInterest) },
              { label: 'Total payment', value: formatInr(result.totalPayment) },
              {
                label: 'Interest share',
                value:
                  result.totalPayment > 0
                    ? `${Math.round((result.totalInterest / result.totalPayment) * 100)}%`
                    : '—',
              },
            ]}
            secondaryStatsTitle={
              result.totalPrepayments > 0 || result.interestSaved > 0
                ? 'With prepayments'
                : undefined
            }
            secondaryStats={
              result.totalPrepayments > 0 || result.interestSaved > 0
                ? [
                    {
                      label: 'Prepayments',
                      value: formatInr(result.totalPrepayments),
                    },
                    {
                      label: 'Interest saved',
                      value: formatInr(result.interestSaved),
                    },
                    result.prepaymentImpact === 'reduceEmi' && !closesEarly
                      ? {
                          label: 'Impact',
                          value: 'Lower EMI',
                        }
                      : {
                          label: 'Closes in',
                          value: actualCloseLabel,
                        },
                  ]
                : undefined
            }
          >
            {(() => {
              const handoffEmi =
                result.prepaymentImpact === 'reduceEmi' &&
                result.totalPrepayments > 0
                  ? result.revisedEmi
                  : result.emi
              const prepayCount = values.prepayments.filter((p) => p.amount > 0).length
              if (handoffEmi <= 0 && prepayCount === 0) return null
              return (
                <HandoffCallout
                  target="fire"
                  title={
                    prepayCount > 0
                      ? 'Next: add EMI & prepayments to FIRE'
                      : 'Next: add EMI to FIRE expenses'
                  }
                  description={
                    prepayCount > 0
                      ? 'Append monthly EMI (until loan close) plus prepayment lines as FIRE expenses — stays on this device'
                      : 'Append this monthly EMI until loan close as a FIRE expense — stays on this device'
                  }
                  buttonLabel="Open FIRE calculator"
                  buildTransfer={() =>
                    buildLoanEmiToFireTransfer({
                      emi: handoffEmi,
                      principal: result.principal,
                      prepayments: toLoanEmiInput(values).prepayments,
                      monthsToClose: result.monthsToClose,
                      tenureMonths: result.tenureMonths,
                      totalPrepayments: result.totalPrepayments,
                      interestSaved: result.interestSaved,
                      prepaymentImpact: result.prepaymentImpact,
                    })
                  }
                />
              )
            })()}
          </ResultHero>
      ) : (
        <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
          {!hasPrincipal
            ? 'Enter a loan amount to see the EMI.'
            : !hasTenure
              ? 'Enter a tenure (years and/or months) to see the EMI.'
              : 'Enter loan details to see the EMI.'}
        </div>
      )}
    </section>
  )
}

/** Prepayment warnings, composition + yearly charts, schedule table, and engine notes. */
export function LoanEmiResultDetails({ result }: { result: LoanEmiBreakdown }) {
  const { closesEarly } = tenureLabels(result)

  return (
    <section className="space-y-4">
      {result.warnings.length > 0 ? (
        <div
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
          role="status"
        >
          <p className="font-medium">Some prepayments won’t apply</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs opacity-90">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
        <Card className="flex h-full flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Principal vs interest</CardTitle>
            <CardDescription>
              {result.totalPrepayments > 0
                ? 'How total cash paid splits — EMI principal, prepayments, and interest'
                : closesEarly
                  ? 'How total repayment splits over the actual loan life'
                  : 'How total repayment splits over the full tenure'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 items-center justify-center py-6">
            <EmiCompositionDonut
              principal={result.principal}
              interest={result.totalInterest}
              prepayments={result.totalPrepayments}
            />
          </CardContent>
        </Card>

        <Card className="flex h-full flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Year-wise payments</CardTitle>
            <CardDescription>
              {result.totalPrepayments > 0
                ? 'EMI principal, prepayments, and interest each year'
                : 'Principal vs interest paid each year'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-center pt-2">
            <EmiYearChart yearly={result.yearly} />
          </CardContent>
        </Card>
      </div>

      {result.yearly.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Year-by-year schedule</CardTitle>
            <CardDescription>
              Aggregated amortization · outstanding balance at each year end
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 sm:hidden">
              {result.yearly.map((row) => (
                <li key={row.year} className="rounded-lg border px-3 py-2 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">Year {row.year}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatInr(row.balanceAfter)} left
                    </span>
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Principal {formatInr(row.principalPaid)} · Interest{' '}
                    {formatInr(row.interestPaid)}
                    {row.prepaymentPaid > 0
                      ? ` · Prepay ${formatInr(row.prepaymentPaid)}`
                      : ''}
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block lg:overflow-visible">
            <table className="w-full min-w-[36rem] text-left text-sm lg:min-w-0">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="pb-2 pr-3 font-medium">Year</th>
                  <th className="pb-2 pr-3 font-medium">Principal</th>
                  <th className="pb-2 pr-3 font-medium">Interest</th>
                  <th className="pb-2 pr-3 font-medium">Prepay</th>
                  <th className="pb-2 pr-3 font-medium">Total paid</th>
                  <th className="pb-2 font-medium">Balance after</th>
                </tr>
              </thead>
              <tbody>
                {result.yearly.map((row) => (
                  <tr key={row.year} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-3 font-medium">{row.year}</td>
                    <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                      {formatInr(row.principalPaid)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-amber-600 dark:text-amber-400">
                      {formatInr(row.interestPaid)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                      {formatInr(row.prepaymentPaid)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums font-medium">
                      {formatInr(row.totalPaid)}
                    </td>
                    <td className="py-2 tabular-nums text-muted-foreground">
                      {formatInr(row.balanceAfter)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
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
  )
}
