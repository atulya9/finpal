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
import type { LoanEmiYearRow } from '@/loan-emi'
import {
  CHART_BORDER,
  CHART_EMERALD,
  CHART_PRIMARY,
  compactInr,
} from '@/lib/chart-format'
import { formatInr } from '@/lib/format'
import { cn } from '@/lib/utils'

const CHART_INTEREST = '#f59e0b' // amber
const CHART_PREPAY = CHART_EMERALD

const SERIES_LABELS: Record<string, string> = {
  principal: 'Principal (EMI)',
  prepayment: 'Prepayments',
  interest: 'Interest',
}

interface CompositionDonutProps {
  principal: number
  interest: number
  prepayments?: number
  className?: string
}

/** Donut: principal (EMI + prepays) vs total interest. */
export function EmiCompositionDonut({
  principal,
  interest,
  prepayments = 0,
  className,
}: CompositionDonutProps) {
  const emiPrincipal = Math.max(0, principal - Math.max(0, prepayments))
  const prep = Math.max(0, prepayments)
  const i = Math.max(0, interest)
  const total = emiPrincipal + prep + i

  const data = useMemo(() => {
    const rows = [
      { name: 'Principal (EMI)', value: emiPrincipal, color: CHART_PRIMARY, key: 'principal' },
      { name: 'Interest', value: i, color: CHART_INTEREST, key: 'interest' },
    ]
    if (prep > 0) {
      rows.splice(1, 0, {
        name: 'Prepayments',
        value: prep,
        color: CHART_PREPAY,
        key: 'prepayment',
      })
    }
    return rows
  }, [emiPrincipal, prep, i])

  if (total <= 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Enter loan details to see the split.
      </p>
    )
  }

  return (
    <div
      className={cn(
        'flex w-full flex-col items-center justify-center gap-5 sm:flex-row sm:gap-8',
        className,
      )}
    >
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
          <span className="text-[11px] text-muted-foreground">Total paid</span>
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
                d.key === 'principal' && 'bg-primary',
                d.key === 'prepayment' && 'bg-emerald-500',
                d.key === 'interest' && 'bg-amber-500',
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
  )
}

interface YearChartProps {
  yearly: LoanEmiYearRow[]
  className?: string
}

/** Year-wise principal (EMI), prepayments, and interest paid. */
export function EmiYearChart({ yearly, className }: YearChartProps) {
  const hasPrepay = useMemo(
    () => yearly.some((y) => y.prepaymentPaid > 0),
    [yearly],
  )

  const data = useMemo(
    () =>
      yearly.map((y) => ({
        year: y.year,
        principal: y.principalPaid,
        prepayment: y.prepaymentPaid,
        interest: y.interestPaid,
      })),
    [yearly],
  )

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">No schedule to chart.</p>
    )
  }

  const labelEvery = data.length > 20 ? 5 : data.length > 12 ? 2 : 1

  return (
    <div className={cn('w-full', className)}>
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
            barCategoryGap="18%"
            barGap={2}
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
                  {SERIES_LABELS[value] ?? value}
                </span>
              )}
            />
            <Bar
              dataKey="principal"
              name="principal"
              fill={CHART_PRIMARY}
              stackId="pay"
              radius={[0, 0, 0, 0]}
              isAnimationActive={false}
              activeBar={{ fill: CHART_PRIMARY, stroke: 'none' }}
            />
            {hasPrepay ? (
              <Bar
                dataKey="prepayment"
                name="prepayment"
                fill={CHART_PREPAY}
                stackId="pay"
                radius={[0, 0, 0, 0]}
                isAnimationActive={false}
                activeBar={{ fill: CHART_PREPAY, stroke: 'none' }}
              />
            ) : null}
            <Bar
              dataKey="interest"
              name="interest"
              fill={CHART_INTEREST}
              stackId="pay"
              radius={[2, 2, 0, 0]}
              isAnimationActive={false}
              activeBar={{ fill: CHART_INTEREST, stroke: 'none' }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
