import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { StepUpSipYearPoint } from '@/step-up-sip'
import {
  CHART_BORDER,
  CHART_EMERALD,
  CHART_PRIMARY,
  compactInr,
} from '@/lib/chart-format'
import { formatInr } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Year-chart palette — keep hues far apart (esp. in dark mode):
 * invested = primary blue, corpus = green, real = amber (not sky).
 */
const CHART_INVESTED = CHART_PRIMARY
const CHART_CORPUS = CHART_EMERALD
const CHART_REAL_CORPUS = '#f59e0b' // amber-500

interface CompositionDonutProps {
  invested: number
  gains: number
  /** When set, show a strip of real (today’s ₹) figures under the nominal donut. */
  realSummary?: {
    inflationPercent: number
    maturityReal: number
    investedReal: number
    gainsReal: number
  }
  className?: string
}

/** Donut: nominal outlay vs gains; optional real summary strip. */
export function SipCompositionDonut({
  invested,
  gains,
  realSummary,
  className,
}: CompositionDonutProps) {
  const inv = Math.max(0, invested)
  const gn = Math.max(0, gains)
  const total = inv + gn

  const data = useMemo(
    () => [
      { name: 'Invested', value: inv, color: CHART_PRIMARY },
      { name: 'Est. gains', value: gn, color: CHART_EMERALD },
    ],
    [inv, gn],
  )

  if (total <= 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Enter a plan to see composition.
      </p>
    )
  }

  return (
    <div className={cn('flex w-full flex-col gap-4', className)}>
      <div className="flex w-full flex-col items-center justify-center gap-5 sm:flex-row sm:gap-8">
        <div className="relative h-[180px] w-[180px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={2}
                stroke="var(--card)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {data.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} style={{ outline: 'none' }} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) => formatInr(Number(value ?? 0))}
                contentStyle={{
                  background: 'var(--popover)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  fontSize: 12,
                  color: 'var(--popover-foreground)',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
            <span className="text-[11px] text-muted-foreground">Maturity</span>
            <span className="text-sm font-semibold tabular-nums leading-tight text-foreground">
              {formatInr(total)}
            </span>
          </div>
        </div>
        <ul className="w-full max-w-[16rem] space-y-2.5 text-sm">
          {data.map((d) => (
            <li key={d.name} className="flex items-center gap-2">
              <span
                className={cn(
                  'size-2.5 shrink-0 rounded-sm',
                  d.name === 'Invested' ? 'bg-primary' : 'bg-emerald-500',
                )}
              />
              <span className="text-muted-foreground">{d.name}</span>
              <span className="ml-auto font-medium tabular-nums text-foreground">
                {formatInr(d.value)}
                <span className="ml-1 text-xs text-muted-foreground">
                  ({Math.round((d.value / total) * 100)}%)
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {realSummary ? (
        <div className="w-full rounded-xl border border-border/70 bg-muted/25 px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Today’s ₹ · inflation {realSummary.inflationPercent}%
          </p>
          <dl className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            <RealStat label="Maturity" value={formatInr(realSummary.maturityReal)} />
            <RealStat label="Invested" value={formatInr(realSummary.investedReal)} />
            <RealStat label="Gains" value={formatInr(realSummary.gainsReal)} />
          </dl>
        </div>
      ) : null}
    </div>
  )
}

function RealStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  )
}

interface YearChartProps {
  yearly: StepUpSipYearPoint[]
  /**
   * When true: invested + corpus (nominal) + corpus (today’s ₹).
   * When false: invested + corpus (nominal).
   */
  showReal: boolean
  className?: string
}

const SERIES_LABELS: Record<string, string> = {
  invested: 'Invested',
  corpus: 'Corpus',
  corpusReal: 'Today’s ₹',
}

/** Grouped bars for year-by-year growth (Recharts). */
export function SipYearChart({ yearly, showReal, className }: YearChartProps) {
  const data = useMemo(
    () =>
      yearly.map((y) => ({
        year: y.year,
        invested: y.totalInvested,
        corpus: y.corpus,
        corpusReal: y.corpusReal,
      })),
    [yearly],
  )

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">No yearly data to chart.</p>
    )
  }

  const labelEvery = data.length > 20 ? 5 : data.length > 12 ? 2 : 1
  // Slightly tighter bars when plotting three series
  const barCategoryGap = showReal ? '12%' : '18%'

  return (
    <div className={cn('w-full', className)}>
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
            barCategoryGap={barCategoryGap}
            barGap={1}
          >
            <CartesianGrid stroke={CHART_BORDER} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="year"
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              stroke={CHART_BORDER}
              tickLine={false}
              axisLine={{ stroke: CHART_BORDER }}
              interval={0}
              tickFormatter={(v) =>
                Number(v) % labelEvery === 0 || Number(v) === data.length ? String(v) : ''
              }
              label={{
                value: 'Year',
                position: 'insideBottom',
                offset: -2,
                style: { fill: 'var(--muted-foreground)', fontSize: 10 },
              }}
            />
            <YAxis
              tickFormatter={compactInr}
              width={48}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              stroke={CHART_BORDER}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)', fillOpacity: 0.35 }}
              formatter={(value, name) => [
                formatInr(Number(value ?? 0)),
                SERIES_LABELS[String(name)] ?? String(name),
              ]}
              labelFormatter={(label) => `Year ${label}`}
              contentStyle={{
                background: 'var(--popover)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontSize: 12,
                color: 'var(--popover-foreground)',
              }}
            />
            <Legend
              verticalAlign="bottom"
              align="center"
              wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
              formatter={(value) => (
                <span className="text-muted-foreground">
                  {SERIES_LABELS[String(value)] ?? String(value)}
                </span>
              )}
            />
            <Bar
              dataKey="invested"
              name="invested"
              fill={CHART_INVESTED}
              radius={[2, 2, 0, 0]}
              isAnimationActive={false}
              activeBar={{ fill: CHART_INVESTED, stroke: 'none' }}
            />
            <Bar
              dataKey="corpus"
              name="corpus"
              fill={CHART_CORPUS}
              radius={[2, 2, 0, 0]}
              isAnimationActive={false}
              activeBar={{ fill: CHART_CORPUS, stroke: 'none' }}
            />
            {showReal ? (
              <Bar
                dataKey="corpusReal"
                name="corpusReal"
                fill={CHART_REAL_CORPUS}
                radius={[2, 2, 0, 0]}
                isAnimationActive={false}
                activeBar={{ fill: CHART_REAL_CORPUS, stroke: 'none' }}
              />
            ) : null}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
