import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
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
import { HandoffCallout } from '@/components/tools/HandoffCallout'
import { ResultHero } from '@/components/tools/ResultHero'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadCapitalGainsValues,
  saveCapitalGainsValues,
} from '@/lib/capital-gains-storage'
import { formatInr } from '@/lib/format'
import { buildCapitalGainsToIncomeTaxTransfer } from '@/lib/tool-transfer'
import { ASSET_CLASS_META, computeCapitalGains } from '@/capital-gains'
import { cn } from '@/lib/utils'

const BUCKET_LABELS = {
  equityStcg: 'Equity STCG (111A)',
  equityLtcg: 'Equity LTCG (112A)',
  otherStcg: 'Non-equity STCG',
  otherLtcg: 'Non-equity LTCG',
} as const

export function CapitalGainsPage() {
  const [initialValues] = useState(() => loadCapitalGainsValues())
  const [values, setValues] = useState<CapitalGainsFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveCapitalGainsValues)

  const handleChange = useCallback((next: CapitalGainsFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeCapitalGains(toCapitalGainsInput(values)), [values])
  const hasActivity =
    values.lines.some(
      (l) => l.saleValue > 0 || l.costOfAcquisition > 0 || l.transferExpenses > 0,
    ) ||
    values.otherEquityLtcgThisYear > 0 ||
    values.broughtForwardStcl > 0 ||
    values.broughtForwardLtcl > 0

  return (
    <CapitalGainsFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-40 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Capital gains</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Estimate tax on disposals for FY {result.financialYear} (AY {result.assessmentYear}).
            Choose the asset class so holding periods match the law: more than 12 months for listed
            equity / equity MF, more than 24 months for unlisted shares, property, and gold/bonds;
            debt MF bought on/after 1 Apr 2023 is always short-term. Equity bought before 1 Feb 2018 may need tax
            COA (grandfathering) in Cost — see per-sale hints. For full return tax (incl. salary),
            use the{' '}
            <Link
              to="/tools/income-tax"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              income tax calculator
            </Link>
            .
          </p>
        </div>

        <ToolSplit
          layout="stack"
          inputs={<CapitalGainsInputsCard />}
          result={
        <section className="space-y-4">
          <h2 className="text-base font-semibold tracking-tight">Tax estimate</h2>

          {hasActivity ? (
              <ResultHero
                badge="Estimate"
                badgeIcon={TrendingUp}
                label="Estimated CG tax (incl. cess)"
                amount={formatInr(result.totalTax)}
                subtitle={
                  <>
                    Tax {formatInr(result.taxBeforeCess)} + cess {formatInr(result.cess)}
                  </>
                }
                stats={[
                  { label: '112A taxable', value: formatInr(result.equityLtcgTaxable) },
                  { label: 'Exemption used', value: formatInr(result.equityLtcgExemptionUsed) },
                ]}
              >
                <HandoffCallout
                  target="income-tax"
                  title="Next: add to full tax return"
                  description="Send equity LTCG and other gains into the income tax calculator"
                  buttonLabel="Open income tax"
                  buildTransfer={() => buildCapitalGainsToIncomeTaxTransfer(result)}
                />
              </ResultHero>
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              Enter sale and cost above to estimate capital gains tax.
            </div>
          )}
        </section>
          }
        />

        {hasActivity ? (
          <section className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Taxable gains (after set-off)</CardTitle>
                    <CardDescription>
                      Gross gains reduced by STCL / LTCL under §§70/74
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row
                      label="Equity STCG (§111A)"
                      value={formatInr(result.equityStcg)}
                      hint={
                        result.grossEquityStcg !== result.equityStcg
                          ? `gross ${formatInr(result.grossEquityStcg)}`
                          : undefined
                      }
                    />
                    <Row
                      label="Equity LTCG (§112A pool)"
                      value={formatInr(result.equityLtcg)}
                      hint={
                        result.grossEquityLtcg + values.otherEquityLtcgThisYear !==
                        result.equityLtcg
                          ? `gross ${formatInr(result.grossEquityLtcg + values.otherEquityLtcgThisYear)}`
                          : undefined
                      }
                    />
                    <Row
                      label="Non-equity STCG"
                      value={formatInr(result.otherStcg)}
                      hint={
                        result.grossOtherStcg !== result.otherStcg
                          ? `gross ${formatInr(result.grossOtherStcg)}`
                          : undefined
                      }
                    />
                    <Row
                      label="Non-equity LTCG"
                      value={formatInr(result.otherLtcg)}
                      hint={
                        result.grossOtherLtcg !== result.otherLtcg
                          ? `gross ${formatInr(result.grossOtherLtcg)}`
                          : undefined
                      }
                    />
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
                      label={`Non-equity STCG @ ${(result.rates.otherStcg * 100).toFixed(0)}%`}
                      value={formatInr(result.taxOtherStcg)}
                    />
                    <Row
                      label={`Non-equity LTCG @ ${(result.rates.otherLtcg * 100).toFixed(1)}%`}
                      value={formatInr(result.taxOtherLtcg)}
                    />
                    <Row label="Cess" value={formatInr(result.cess)} />
                    <Row label="Total tax" value={formatInr(result.totalTax)} strong />
                  </CardContent>
                </Card>
              </div>

              {(result.setOff.stclAvailable > 0 || result.setOff.ltclAvailable > 0) && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Loss set-off</CardTitle>
                    <CardDescription>
                      STCL against any capital gain · LTCL against LTCG only
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row
                      label="STCL available (current + brought forward)"
                      value={formatInr(result.setOff.stclAvailable)}
                    />
                    <Row
                      label="STCL used against STCG"
                      value={formatInr(result.setOff.stclUsedAgainstStcg)}
                    />
                    <Row
                      label="STCL used against LTCG"
                      value={formatInr(result.setOff.stclUsedAgainstLtcg)}
                    />
                    <Row
                      label="LTCL available (current + brought forward)"
                      value={formatInr(result.setOff.ltclAvailable)}
                    />
                    <Row
                      label="LTCL used against LTCG"
                      value={formatInr(result.setOff.ltclUsedAgainstLtcg)}
                    />
                    <Row
                      label="Unabsorbed STCL (c/f eligible)"
                      value={formatInr(result.setOff.stclUnabsorbed)}
                      strong={result.setOff.stclUnabsorbed > 0}
                    />
                    <Row
                      label="Unabsorbed LTCL (c/f eligible)"
                      value={formatInr(result.setOff.ltclUnabsorbed)}
                      strong={result.setOff.ltclUnabsorbed > 0}
                    />
                  </CardContent>
                </Card>
              )}

              {result.lines.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Per-sale net gain</CardTitle>
                    <CardDescription>Sale − cost − expenses</CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto lg:overflow-visible">
                    <table className="w-full min-w-[28rem] text-left text-sm lg:min-w-0">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="pb-2 pr-3 font-medium">Sale</th>
                          <th className="pb-2 pr-3 font-medium">Asset</th>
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
                              {ASSET_CLASS_META[line.assetClass]?.shortLabel ?? line.assetClass}
                              {line.grandfatheringEligible ? (
                                <span className="mt-0.5 block text-[11px] text-sky-800 dark:text-sky-300">
                                  Grandfathering — check Cost is tax COA
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {line.forcedShortTerm
                                ? 'Short · ST rule'
                                : line.term === 'long'
                                  ? 'Long'
                                  : 'Short'}
                              {line.holdingDays != null
                                ? ` · ${line.holdingDays}d`
                                : !line.forcedShortTerm && line.termMode === 'manual'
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
          </section>
        ) : null}

        <ToolExplainer toolId="capital-gains" />
        <ToolDock
          label="Tax to pay"
          amount={formatInr(result.totalTax)}
          shares={
            hasActivity
              ? [
                  {
                    id: 'stcg',
                    name: 'Short-term',
                    amount: formatInr(result.taxEquityStcg + result.taxOtherStcg),
                    weight: Math.max(0, result.taxEquityStcg + result.taxOtherStcg),
                  },
                  {
                    id: 'ltcg',
                    name: 'Long-term',
                    amount: formatInr(result.taxEquityLtcg + result.taxOtherLtcg),
                    weight: Math.max(0, result.taxEquityLtcg + result.taxOtherLtcg),
                  },
                ]
              : undefined
          }
          hint={
            hasActivity && result.cess > 0 ? `Includes ${formatInr(result.cess)} cess` : undefined
          }
        />
      </div>
    </CapitalGainsFormProvider>
  )
}

function Row({
  label,
  value,
  strong,
  hint,
}: {
  label: string
  value: string
  strong?: boolean
  hint?: string
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-4',
        strong ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
    >
      <span>
        {label}
        {hint ? (
          <span className="ml-1 text-[11px] font-normal text-muted-foreground/80">({hint})</span>
        ) : null}
      </span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  )
}
