import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Download } from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import { Button } from '@/components/ui/button'
import {
  CHART_AMBER,
  CHART_BORDER,
  CHART_EMERALD,
  CHART_MUTED,
  CHART_PRIMARY,
  CHART_TOOLTIP_STYLE,
  compactInr,
} from '@/lib/chart-format'
import { formatInr } from '@/lib/format'
import { METHODOLOGY_PATH } from '@/lib/methodology'
import { buildRegimeBreakEvenCsv } from '@/salary/compute'
import { SALARY_ENTRIES } from '@/salary/registry'

function downloadCsv(filename: string, contents: string) {
  const blob = new Blob([contents], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function SalaryIndexPage() {
  const chartData = useMemo(
    () =>
      SALARY_ENTRIES.map((entry) => ({
        label: entry.level.label.replace('₹', ''),
        newTax: entry.newRegime.totalTax,
        oldNoDedTax: entry.oldRegimeNoDeductions.totalTax,
        breakEven: entry.breakEvenExtraDeductions,
      })),
    [],
  )

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col space-y-10 pb-6">
      <div className="space-y-4">
        <ToolPageHeader
          title="Income tax by salary (tax year 2026–27)"
          description="Computed old vs new regime comparison and break-even deduction thresholds across 26 Indian salary levels, from ₹5 lakh to ₹1 crore."
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer gap-2"
            onClick={() =>
              downloadCsv('finpal-regime-break-even-2026-27.csv', buildRegimeBreakEvenCsv())
            }
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download break-even CSV
          </Button>
          <Link
            to="/tools/income-tax"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Open custom income tax calculator
          </Link>
        </div>
      </div>

      <section aria-labelledby="breakeven-chart" className="space-y-3">
        <div>
          <h2 id="breakeven-chart" className="text-lg font-semibold tracking-tight">
            Regime break-even by salary
          </h2>
          <p className="text-sm text-muted-foreground">
            Total tax under both regimes (standard deduction only) vs the minimum extra old-regime
            deductions needed to match or beat the new regime.
          </p>
        </div>
        <div className="h-72 w-full rounded-2xl border bg-card p-4">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid stroke={CHART_BORDER} strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                tick={{ fill: CHART_MUTED, fontSize: 11 }}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={(v) => compactInr(Number(v))}
                tick={{ fill: CHART_MUTED, fontSize: 11 }}
                width={60}
              />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(value) => formatInr(Number(value))}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="newTax"
                name="New regime tax"
                stroke={CHART_PRIMARY}
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="oldNoDedTax"
                name="Old regime (no extra ded.)"
                stroke={CHART_AMBER}
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="breakEven"
                name="Break-even extra deductions"
                stroke={CHART_EMERALD}
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section aria-labelledby="salary-table" className="space-y-3">
        <div className="space-y-1">
          <h2 id="salary-table" className="text-lg font-semibold tracking-tight">
            All 26 salary breakdowns
          </h2>
          <p className="text-sm text-muted-foreground">
            Assumes a resident individual below age 60 with salary income only (standard deduction
            ₹75,000 new / ₹50,000 old, plus 4% cess and surcharge where applicable). Select any row
            for full slab tables.
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-foreground">
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Gross salary</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">New regime tax</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Old (no extra ded.)</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Old (₹2.25L ded.*)</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Break-even extra ded.</th>
                <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {SALARY_ENTRIES.map((entry) => (
                <tr key={entry.level.slug} className="hover:bg-accent/40">
                  <td className="px-4 py-2.5 font-medium whitespace-nowrap text-foreground">
                    <Link to={entry.level.path} className="hover:text-primary hover:underline">
                      {entry.level.label}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-muted-foreground">
                    {formatInr(entry.newRegime.totalTax)}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-muted-foreground">
                    {formatInr(entry.oldRegimeNoDeductions.totalTax)}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-muted-foreground">
                    {formatInr(entry.oldRegimeCommonDeductions.totalTax)}
                  </td>
                  <td className="px-4 py-2.5 font-medium tabular-nums whitespace-nowrap text-foreground">
                    {formatInr(entry.breakEvenExtraDeductions)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <Link
                      to={entry.level.path}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Breakdown
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          * Illustrative Chapter VIII scenario assumes ₹1,50,000 under §80C (now s.123), ₹25,000
          under §80D (now s.126), and ₹50,000 under §80CCD(1B) (now s.124(3)).
        </p>
      </section>

      <p className="text-xs text-muted-foreground">
        Estimates only — not tax advice.{' '}
        <Link
          to={METHODOLOGY_PATH}
          className="font-medium text-primary underline underline-offset-4"
        >
          How Finpal estimates
        </Link>
        .
      </p>
    </div>
  )
}
