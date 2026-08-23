export type ThemeColors = {
  background: string
  surface: string
  surfaceMuted: string
  border: string
  text: string
  textMuted: string
  primary: string
  primaryMuted: string
  debit: string
  debitMuted: string
  debitMutedBorder: string
  onDebitMuted: string
  credit: string
  creditMuted: string
  creditMutedBorder: string
  onCreditMuted: string
  danger: string
  tabInactive: string
  onPrimary: string
  onDanger: string
  overlay: string
  segmentTrack: string
  segmentFill: string
  knob: string
  creditEmphasis: string
  debitEmphasis: string
}

export const lightColors: ThemeColors = {
  background: '#f8fafc',
  surface: '#ffffff',
  surfaceMuted: '#f1f5f9',
  border: '#e2e8f0',
  text: '#0f172a',
  textMuted: '#64748b',
  primary: '#0369a1',
  primaryMuted: '#e0f2fe',
  debit: '#b91c1c',
  debitMuted: '#fee2e2',
  debitMutedBorder: '#fecaca',
  onDebitMuted: '#b91c1c',
  credit: '#15803d',
  creditMuted: '#dcfce7',
  creditMutedBorder: '#bbf7d0',
  onCreditMuted: '#15803d',
  danger: '#dc2626',
  tabInactive: '#94a3b8',
  onPrimary: '#ffffff',
  onDanger: '#ffffff',
  overlay: 'rgba(15, 23, 42, 0.45)',
  segmentTrack: '#e2e8f0',
  segmentFill: '#ffffff',
  knob: '#ffffff',
  creditEmphasis: '#166534',
  debitEmphasis: '#991b1b',
}

export const darkColors: ThemeColors = {
  background: '#0b1220',
  surface: '#111827',
  surfaceMuted: '#1e293b',
  border: '#1f2937',
  text: '#e2e8f0',
  textMuted: '#94a3b8',
  primary: '#38bdf8',
  primaryMuted: '#0c4a6e',
  debit: '#f87171',
  debitMuted: '#2a1c1e',
  debitMutedBorder: '#4a3336',
  onDebitMuted: '#e0b0b0',
  credit: '#4ade80',
  creditMuted: '#1b2620',
  creditMutedBorder: '#334a3c',
  onCreditMuted: '#b4d4bc',
  danger: '#f87171',
  tabInactive: '#64748b',
  onPrimary: '#0f172a',
  onDanger: '#0f172a',
  overlay: 'rgba(0, 0, 0, 0.62)',
  segmentTrack: '#0b1220',
  segmentFill: '#1e293b',
  knob: '#e2e8f0',
  creditEmphasis: '#86efac',
  debitEmphasis: '#fca5a5',
}

/** True black backgrounds for OLED pixels. Surfaces stay black; hairlines separate cards. */
export const amoledColors: ThemeColors = {
  ...darkColors,
  background: '#000000',
  surface: '#000000',
  surfaceMuted: '#111111',
  border: '#2a2a2a',
  primaryMuted: '#082f49',
  overlay: 'rgba(0, 0, 0, 0.75)',
  segmentTrack: '#111111',
  segmentFill: '#2a2a2a',
  debitMuted: '#1a1414',
  debitMutedBorder: '#3a2828',
  creditMuted: '#141a16',
  creditMutedBorder: '#28382e',
}

export type AppearancePreference = 'system' | 'light' | 'dark'
export type ColorScheme = 'light' | 'dark'

export function resolveTheme(
  appearance: AppearancePreference,
  amoled: boolean,
  system: ColorScheme | 'unspecified' | null | undefined,
): {
  scheme: ColorScheme
  colors: ThemeColors
  amoledActive: boolean
} {
  const scheme: ColorScheme =
    appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance
  const amoledActive = scheme === 'dark' && amoled
  const colors =
    scheme === 'light' ? lightColors : amoledActive ? amoledColors : darkColors
  return { scheme, colors, amoledActive }
}

export function showAmoledOption(
  appearance: AppearancePreference,
  scheme: ColorScheme,
): boolean {
  return appearance === 'dark' || (appearance === 'system' && scheme === 'dark')
}

/**
 * Canonical accents are the light-theme hexes (budget rows store those).
 * Dark / AMOLED swap in a brighter twin so dots and bars stay visible.
 */
const ACCENT_DARK: Record<string, string> = {
  '#0369a1': '#38bdf8',
  '#0d9488': '#2dd4bf',
  '#7c3aed': '#a78bfa',
  '#db2777': '#f472b6',
  '#ea580c': '#fb923c',
  '#2563eb': '#60a5fa',
  '#059669': '#34d399',
  '#ca8a04': '#facc15',
  '#4f46e5': '#818cf8',
  '#0891b2': '#22d3ee',
  '#dc2626': '#f87171',
  '#65a30d': '#a3e635',
  '#94a3b8': '#cbd5e1',
}

export function displayAccent(hex: string, scheme: ColorScheme): string {
  const key = hex.trim().toLowerCase()
  if (!key) return hex
  if (scheme === 'light') return key
  return ACCENT_DARK[key] ?? liftHex(key)
}

function liftHex(hex: string): string {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex
  if (raw.length !== 6) return hex
  const n = Number.parseInt(raw, 16)
  if (!Number.isFinite(n)) return hex
  const mix = (ch: number) => Math.round(ch + (255 - ch) * 0.28)
  const r = mix((n >> 16) & 255)
  const g = mix((n >> 8) & 255)
  const b = mix(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const

export const radius = {
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  pill: 999,
} as const

export const font = {
  title: 22,
  body: 16,
  small: 13,
  caption: 12,
} as const

/** Minimum comfortable touch target. */
export const touchMin = 44
