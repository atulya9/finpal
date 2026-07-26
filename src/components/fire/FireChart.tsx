import { useMemo } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { FireTargetResult, FireYearPoint } from '@/fire'
import {
  CHART_BORDER,
  CHART_MUTED,
  CHART_PRIMARY,
  CHART_SERIES_COLORS,
  compactInr,
} from '@/lib/chart-format'
import { formatInr } from '@/lib/format'
import { cn } from '@/lib/utils'

interface FireChartProps {
  projection: FireYearPoint[]
  targets: FireTargetResult[]
  currentAge: number
  chartEndAge: number
  targetFireAge?: number
  className?: string
}

type FireChartRow = {
  age: number
  year: number
  corpus: number
  [needKey: string]: number
}

function needKey(id: string): string {
  return `need_${id}`
}

/**
 * FIRE growth path: corpus vs required levels by age (Recharts).
 */
export function FireChart({
  projection,
  targets,
  currentAge,
  chartEndAge,
  targetFireAge,
  className,
}: FireChartProps) {
  const { data, reachMarkers } = useMemo(() => {
    const endAge = Math.max(currentAge + 1, chartEndAge)
    const maxYearsFromNow = Math.max(1, endAge - currentAge)
    const pts = projection.filter((p) => p.year <= maxYearsFromNow)
    if (pts.length < 2) {
      return {
        data: [] as FireChartRow[],
        reachMarkers: [] as Array<{ age: number; corpus: number; color: string; label: string }>,
      }
    }

    const data: FireChartRow[] = pts.map((p) => {
      const row: FireChartRow = {
        age: currentAge + p.year,
        year: p.year,
        corpus: p.corpusReal,
      }
      for (const t of targets) {
        row[needKey(t.id)] = p.fireNeededByTargetId?.[t.id] ?? t.fireNumber
      }
      return row
    })

    const reachMarkers: Array<{ age: number; corpus: number; color: string; label: string }> =
      []
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]!
      if (t.yearsToReach == null) continue
      const age = currentAge + t.yearsToReach
      if (age > endAge + 0.01) continue
      const pt = projection.find((p) => p.year === t.yearsToReach)
      const corpus = pt?.corpusReal ?? t.fireNumberAtReach ?? t.fireNumber
      reachMarkers.push({
        age,
        corpus,
        color: CHART_SERIES_COLORS[i % CHART_SERIES_COLORS.length] as string,
        label: t.label || `${t.ratePercent}%`,
      })
    }

    return { data, reachMarkers }
  }, [projection, targets, currentAge, chartEndAge])

  if (data.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">Add investments to see the growth path.</p>
    )
  }

  return (
    <div className={cn('w-full', className)}>
      <div className="h-[min(360px,50vh)] w-full min-h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 8 }}>
            <CartesianGrid stroke={CHART_BORDER} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="age"
              type="number"
              domain={['dataMin', 'dataMax']}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              stroke={CHART_BORDER}
              tickLine={false}
              label={{
                value: 'Age',
                position: 'insideBottom',
                offset: -4,
                style: { fill: 'var(--muted-foreground)', fontSize: 10 },
              }}
            />
            <YAxis
              tickFormatter={compactInr}
              width={52}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              stroke={CHART_BORDER}
              tickLine={false}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null
                const age = typeof label === 'number' ? label : Number(label)
                const corpus = payload.find((p) => p.dataKey === 'corpus')
                const needs = payload.filter((p) => p.dataKey !== 'corpus')
                return (
                  <div className="min-w-[10rem] rounded-md border bg-popover px-2.5 py-2 text-[11px] text-popover-foreground shadow-md">
                    <p className="font-semibold tabular-nums">Age {age}</p>
                    {corpus != null && (
                      <p className="mt-1 flex justify-between gap-4 tabular-nums">
                        <span className="text-muted-foreground">Corpus</span>
                        <span className="font-medium">
                          {formatInr(Number(corpus.value ?? 0))}
                        </span>
                      </p>
                    )}
                    {needs.map((n) => (
                      <p
                        key={String(n.dataKey)}
                        className="mt-0.5 flex justify-between gap-4 tabular-nums"
                      >
                        <span className="text-muted-foreground">{n.name}</span>
                        <span>{formatInr(Number(n.value ?? 0))}</span>
                      </p>
                    ))}
                  </div>
                )
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
              formatter={(value) => (
                <span className="text-muted-foreground">{value}</span>
              )}
            />

            {targetFireAge != null ? (
              <ReferenceLine
                x={targetFireAge}
                stroke={CHART_MUTED}
                strokeDasharray="2 3"
                strokeOpacity={0.7}
                label={{
                  value: `Target ${targetFireAge}`,
                  position: 'insideTopLeft',
                  fill: 'var(--muted-foreground)',
                  fontSize: 10,
                }}
              />
            ) : null}

            {targets.map((t, i) => (
              <Line
                key={t.id}
                type="monotone"
                dataKey={needKey(t.id)}
                name={`${t.label || `${t.ratePercent}%`} need`}
                stroke={CHART_SERIES_COLORS[i % CHART_SERIES_COLORS.length]}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
            ))}

            <Line
              type="monotone"
              dataKey="corpus"
              name="Corpus"
              stroke={CHART_PRIMARY}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 1.5 }}
              isAnimationActive={false}
            />

            {reachMarkers.map((m) => (
              <ReferenceDot
                key={`${m.label}-${m.age}`}
                x={m.age}
                y={m.corpus}
                r={4}
                fill={m.color}
                stroke="var(--background)"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {targets.map((t, i) => (
          <li key={t.id} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block size-1.5 rounded-full"
              style={{
                backgroundColor: CHART_SERIES_COLORS[i % CHART_SERIES_COLORS.length],
                opacity: t.yearsToReach == null ? 0.4 : 1,
              }}
            />
            {t.label || `${t.ratePercent}%`}
            {t.yearsToReach != null
              ? ` · FI age ${currentAge + t.yearsToReach}`
              : ' · not in range'}
          </li>
        ))}
      </ul>

      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        Hover the chart for exact values. Ends at expected life when set; otherwise 5 years after
        FI at the lowest withdrawal rate.
      </p>
    </div>
  )
}
