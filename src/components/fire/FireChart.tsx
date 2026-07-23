import { useCallback, useMemo, useRef, useState } from 'react'
import type { FireTargetResult, FireYearPoint } from '@/fire'
import { formatInr } from '@/lib/format'
import { cn } from '@/lib/utils'

const LINE_STROKE = [
  'stroke-sky-500',
  'stroke-emerald-500',
  'stroke-amber-500',
  'stroke-violet-500',
  'stroke-rose-500',
]

const DOT_FILL = [
  'fill-sky-500',
  'fill-emerald-500',
  'fill-amber-500',
  'fill-violet-500',
  'fill-rose-500',
]

const LEGEND_DOT = [
  'bg-sky-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-violet-500',
  'bg-rose-500',
]

interface FireChartProps {
  projection: FireYearPoint[]
  targets: FireTargetResult[]
  currentAge: number
  chartEndAge: number
  targetFireAge?: number
  className?: string
}

interface HoverState {
  age: number
  year: number
  corpus: number
  needs: Array<{ id: string; label: string; value: number; colorIdx: number }>
  /** Position in SVG viewBox coords */
  svgX: number
  svgY: number
}

/**
 * Responsive SVG chart with hover tooltips for readable values.
 */
export function FireChart({
  projection,
  targets,
  currentAge,
  chartEndAge,
  targetFireAge,
  className,
}: FireChartProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<HoverState | null>(null)

  const chart = useMemo(() => {
    const endAge = Math.max(currentAge + 1, chartEndAge)
    const maxYearsFromNow = Math.max(1, endAge - currentAge)
    const pts = projection.filter((p) => p.year <= maxYearsFromNow)
    if (pts.length < 2) return null

    const w = 720
    const h = 300
    const pad = { top: 16, right: 12, bottom: 40, left: 48 }
    const innerW = w - pad.left - pad.right
    const innerH = h - pad.top - pad.bottom

    const ageOf = (year: number) => currentAge + year
    const minAge = ageOf(pts[0].year)
    const maxAge = ageOf(pts[pts.length - 1].year)

    const targetPeaks = targets.flatMap((t) =>
      pts.map((p) => p.fireNeededByTargetId?.[t.id] ?? t.fireNumber),
    )
    const maxCorpus = Math.max(...pts.map((p) => p.corpusReal), ...targetPeaks, 1)
    const yMax = maxCorpus * 1.08

    const xOf = (age: number) =>
      pad.left + ((age - minAge) / Math.max(1e-6, maxAge - minAge)) * innerW
    const yOf = (corpus: number) => pad.top + innerH - (corpus / yMax) * innerH

    const seriesPts = pts.map((p) => ({
      year: p.year,
      age: ageOf(p.year),
      corpus: p.corpusReal,
      x: xOf(ageOf(p.year)),
      y: yOf(p.corpusReal),
      needs: targets.map((t, i) => ({
        id: t.id,
        label: t.label || `${t.ratePercent}%`,
        value: p.fireNeededByTargetId?.[t.id] ?? t.fireNumber,
        colorIdx: i,
      })),
    }))

    const corpusPath = seriesPts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ')

    const targetPaths = targets.map((t, i) => {
      const d = seriesPts
        .map((p, j) => {
          const v = p.needs[i]?.value ?? t.fireNumber
          return `${j === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${yOf(v).toFixed(1)}`
        })
        .join(' ')
      return { id: t.id, label: t.label || `${t.ratePercent}%`, d, colorIdx: i }
    })

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      v: yMax * t,
      y: yOf(yMax * t),
    }))

    const xTicks = uniqueAges([minAge, Math.round((minAge + maxAge) / 2), maxAge])

    return {
      w,
      h,
      pad,
      corpusPath,
      targetPaths,
      seriesPts,
      xOf,
      yOf,
      yTicks,
      xTicks,
      minAge,
      maxAge,
      ageOf,
      innerW,
      innerH,
    }
  }, [projection, targets, currentAge, chartEndAge])

  const onMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!chart || !svgRef.current) return
      const rect = svgRef.current.getBoundingClientRect()
      const scaleX = chart.w / rect.width
      const svgX = (e.clientX - rect.left) * scaleX
      // nearest year point by x
      let best = chart.seriesPts[0]
      let bestDist = Infinity
      for (const p of chart.seriesPts) {
        const d = Math.abs(p.x - svgX)
        if (d < bestDist) {
          bestDist = d
          best = p
        }
      }
      if (!best) return
      setHover({
        age: best.age,
        year: best.year,
        corpus: best.corpus,
        needs: best.needs,
        svgX: best.x,
        svgY: best.y,
      })
    },
    [chart],
  )

  const onLeave = useCallback(() => setHover(null), [])

  if (!chart) {
    return (
      <p className="text-sm text-muted-foreground">Add investments to see the growth path.</p>
    )
  }

  const { w, h, corpusPath, targetPaths, xOf, yOf, yTicks, xTicks, ageOf, pad } = chart

  // Tooltip position in % of container for HTML overlay
  const tipStyle =
    hover != null
      ? {
          left: `${(hover.svgX / w) * 100}%`,
          top: `${(hover.svgY / h) * 100}%`,
        }
      : undefined

  return (
    <div className={cn('w-full', className)}>
      <div className="relative w-full">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${w} ${h}`}
          className="h-auto w-full max-h-[min(360px,50vh)] text-foreground"
          role="img"
          aria-label="Portfolio growth versus FIRE targets by age. Hover for values."
          onMouseMove={onMove}
          onMouseLeave={onLeave}
        >
          {/* Plot background hit area for hover */}
          <rect
            x={pad.left}
            y={pad.top}
            width={chart.innerW}
            height={chart.innerH}
            fill="transparent"
            className="cursor-crosshair"
          />

          {yTicks.map((t) => (
            <g key={t.v}>
              <line
                x1={pad.left}
                x2={w - pad.right}
                y1={t.y}
                y2={t.y}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={pad.left - 6}
                y={t.y + 3}
                textAnchor="end"
                className="fill-muted-foreground"
                style={{ fontSize: 9 }}
              >
                {compactInr(t.v)}
              </text>
            </g>
          ))}

          {targetFireAge != null &&
          targetFireAge >= chart.minAge &&
          targetFireAge <= chart.maxAge ? (
            <g>
              <line
                x1={xOf(targetFireAge)}
                x2={xOf(targetFireAge)}
                y1={pad.top}
                y2={h - pad.bottom}
                className="stroke-muted-foreground"
                strokeWidth={1}
                strokeDasharray="2 3"
                opacity={0.6}
              />
              <text
                x={xOf(targetFireAge) + 3}
                y={pad.top + 10}
                className="fill-muted-foreground"
                style={{ fontSize: 8 }}
              >
                Target {targetFireAge}
              </text>
            </g>
          ) : null}

          {targetPaths.map((tp) => (
            <path
              key={tp.id}
              d={tp.d}
              fill="none"
              className={LINE_STROKE[tp.colorIdx % LINE_STROKE.length]}
              strokeWidth={1.5}
              strokeDasharray="4 3"
              opacity={0.85}
              pointerEvents="none"
            />
          ))}

          <path
            d={corpusPath}
            fill="none"
            className="stroke-primary"
            strokeWidth={2}
            pointerEvents="none"
          />

          {targets.map((t, i) => {
            if (t.yearsToReach == null) return null
            const age = ageOf(t.yearsToReach)
            if (age > chart.maxAge + 0.01) return null
            const pt = projection.find((p) => p.year === t.yearsToReach)
            const corpus = pt?.corpusReal ?? t.fireNumberAtReach ?? t.fireNumber
            return (
              <circle
                key={`m-${t.id}`}
                cx={xOf(age)}
                cy={yOf(corpus)}
                r={3.5}
                className={DOT_FILL[i % DOT_FILL.length]}
                pointerEvents="none"
              />
            )
          })}

          {hover ? (
            <g pointerEvents="none">
              <line
                x1={hover.svgX}
                x2={hover.svgX}
                y1={pad.top}
                y2={h - pad.bottom}
                className="stroke-muted-foreground"
                strokeWidth={1}
                opacity={0.5}
              />
              <circle
                cx={hover.svgX}
                cy={hover.svgY}
                r={4}
                className="fill-primary stroke-background"
                strokeWidth={1.5}
              />
            </g>
          ) : null}

          {xTicks.map((age) => (
            <text
              key={age}
              x={xOf(age)}
              y={h - 18}
              textAnchor="middle"
              className="fill-muted-foreground"
              style={{ fontSize: 9 }}
            >
              {age}
            </text>
          ))}
          <text
            x={(pad.left + w - pad.right) / 2}
            y={h - 6}
            textAnchor="middle"
            className="fill-muted-foreground"
            style={{ fontSize: 8 }}
          >
            Age
          </text>
        </svg>

        {hover && tipStyle ? (
          <div
            className="pointer-events-none absolute z-10 min-w-[10rem] -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-md border bg-popover px-2.5 py-2 text-[11px] text-popover-foreground shadow-md"
            style={tipStyle}
            role="tooltip"
          >
            <p className="font-semibold tabular-nums">Age {hover.age}</p>
            <p className="mt-1 flex justify-between gap-4 tabular-nums">
              <span className="text-muted-foreground">Corpus</span>
              <span className="font-medium">{formatInr(hover.corpus)}</span>
            </p>
            {hover.needs.map((n) => (
              <p
                key={n.id}
                className="mt-0.5 flex justify-between gap-4 tabular-nums"
              >
                <span className="text-muted-foreground">{n.label} need</span>
                <span>{formatInr(n.value)}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>

      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        Hover the chart for exact values. Ends at expected life when set; otherwise 5 years after
        FI at the lowest withdrawal rate.
      </p>

      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-3.5 bg-primary" /> Corpus
        </li>
        {targets.map((t, i) => (
          <li key={t.id} className="inline-flex items-center gap-1.5">
            <span
              className={cn('inline-block size-1.5 rounded-full', LEGEND_DOT[i % LEGEND_DOT.length])}
            />
            {t.label || `${t.ratePercent}%`}
            {t.yearsToReach != null
              ? ` · age ${currentAge + t.yearsToReach}`
              : ' · not in range'}
          </li>
        ))}
      </ul>
    </div>
  )
}

function uniqueAges(ages: number[]): number[] {
  return [...new Set(ages.map((a) => Math.round(a)))].sort((a, b) => a - b)
}

function compactInr(n: number): string {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(1)}L`
  if (n >= 1000) return `₹${(n / 1000).toFixed(0)}k`
  return `₹${Math.round(n)}`
}
