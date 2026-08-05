/** Compact rupee labels for chart axes (e.g. ₹1.2Cr, ₹5.0L). */
export function compactInr(n: number): string {
  if (!Number.isFinite(n)) return '—'
  const abs = Math.abs(n)
  if (abs >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`
  if (abs >= 100_000) return `₹${(n / 100_000).toFixed(1)}L`
  if (abs >= 1_000) return `₹${(n / 1_000).toFixed(0)}k`
  return `₹${Math.round(n)}`
}

/** Palette for multi-series charts (targets, categories). */
export const CHART_SERIES_COLORS = [
  '#0ea5e9', // sky-500
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#f43f5e', // rose-500
] as const

export const CHART_PRIMARY = 'var(--primary)'
export const CHART_MUTED = 'var(--muted-foreground)'
export const CHART_BORDER = 'var(--border)'
export const CHART_EMERALD = '#10b981'
export const CHART_AMBER = '#f59e0b' // amber-500 — interest, real corpus, etc.

/** Shared Recharts tooltip chrome (light/dark). */
export const CHART_TOOLTIP_STYLE = {
  background: 'var(--popover)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--popover-foreground)',
} as const
