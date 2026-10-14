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
  /** Disc behind a circular previous/next control. */
  stepFill: string
  /** Ring around that control. Stronger than `border` on true black. */
  stepBorder: string
}

export const lightColors: ThemeColors = {
  background: '#E9E3D6',
  surface: '#F7F4EC',
  surfaceMuted: '#EFEAE0',
  border: '#D9D0C2',
  text: '#1C2430',
  textMuted: '#5E584E',
  primary: '#0E6A60',
  primaryMuted: '#DCECEA',
  debit: '#9E3D3D',
  debitMuted: '#F6E6E4',
  debitMutedBorder: '#E7CFCB',
  onDebitMuted: '#9E3D3D',
  credit: '#1C6B48',
  creditMuted: '#E3F1E8',
  creditMutedBorder: '#C9E4D4',
  onCreditMuted: '#1C6B48',
  danger: '#9E3D3D',
  tabInactive: '#8A8478',
  onPrimary: '#F7F4EC',
  onDanger: '#F7F4EC',
  overlay: 'rgba(28, 36, 48, 0.45)',
  segmentTrack: '#E4DDD0',
  segmentFill: '#F7F4EC',
  knob: '#F7F4EC',
  creditEmphasis: '#145538',
  debitEmphasis: '#7A2E2E',
  stepFill: '#F7F4EC',
  stepBorder: '#D9D0C2',
}

export const darkColors: ThemeColors = {
  background: '#121815',
  surface: '#1C2621',
  surfaceMuted: '#24302A',
  border: '#2E3A34',
  text: '#F4F0E6',
  textMuted: '#B3AB9E',
  primary: '#8FE0D4',
  primaryMuted: '#1A3330',
  debit: '#F0A8A8',
  debitMuted: '#2C1E1E',
  debitMutedBorder: '#4A3333',
  onDebitMuted: '#F6D0D0',
  credit: '#9AD4B4',
  creditMuted: '#17281F',
  creditMutedBorder: '#2C4638',
  onCreditMuted: '#C6EBD6',
  danger: '#F0A8A8',
  tabInactive: '#8A8478',
  onPrimary: '#121815',
  onDanger: '#121815',
  overlay: 'rgba(0, 0, 0, 0.55)',
  segmentTrack: '#24302A',
  segmentFill: '#1C2621',
  knob: '#F4F0E6',
  creditEmphasis: '#C6EBD6',
  debitEmphasis: '#F6C8C8',
  stepFill: '#1C2621',
  stepBorder: '#2E3A34',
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
  // Surface matches the page, so a hairline card border disappears.
  stepFill: '#161616',
  stepBorder: '#6B6B6B',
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
