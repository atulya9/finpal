import { formatPaiseCompact } from './format'
import { displayAccent, type ColorScheme } from './theme'

/** Chart libraries are happier with rupees than integer paise. */
export function toChartValue(paise: number): number {
  return Math.max(0, Math.round(paise / 100))
}

/** Smallest drawn bar, in pixels — not a share of the max amount. */
export const MIN_BAR_PX = 4

export function visibleBarValue(
  value: number,
  max: number,
  chartPx: number,
): number {
  if (value <= 0 || max <= 0 || chartPx <= 0) return 0
  return Math.max(value, max * (MIN_BAR_PX / chartPx))
}

export function visibleBarPx(
  value: number,
  max: number,
  trackPx: number,
): number {
  if (value <= 0 || max <= 0 || trackPx <= 0) return 0
  return Math.max(MIN_BAR_PX, (value / max) * trackPx)
}

export function formatChartLabel(label: string): string {
  const rupees = Number(label)
  if (!Number.isFinite(rupees)) return label
  return formatPaiseCompact(Math.round(rupees * 100))
}

export const CATEGORY_COLORS = [
  '#0369a1',
  '#0d9488',
  '#7c3aed',
  '#ea580c',
  '#2563eb',
  '#db2777',
  '#ca8a04',
  '#4f46e5',
  '#0891b2',
  '#65a30d',
] as const

export const UNKNOWN_COLOR = '#94a3b8'

export function categoryColor(
  index: number,
  unknown: boolean,
  scheme: ColorScheme = 'light',
): string {
  if (unknown) return displayAccent(UNKNOWN_COLOR, scheme)
  return displayAccent(
    CATEGORY_COLORS[index % CATEGORY_COLORS.length]!,
    scheme,
  )
}
