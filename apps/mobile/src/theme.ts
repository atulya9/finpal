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

/** True black backgrounds for the Black palette. Surfaces stay black; hairlines separate cards. */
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

export type AccentId = 'teal' | 'indigo' | 'plum' | 'rose' | 'amber' | 'slate'

/**
 * Tokens that follow the accent. Tab tint, links, and filled buttons use
 * `primary` / `onPrimary`. Selection chips and prompts use `primaryMuted`.
 * Segment tracks, step controls, and credit / debit / danger stay put.
 */
export type AccentTokens = {
  primary: string
  primaryMuted: string
  onPrimary: string
}

export type Accent = {
  id: AccentId
  name: string
  light: AccentTokens
  dark: AccentTokens
  /** Dark ink, with a primaryMuted deep enough to read on true black. */
  amoled: AccentTokens
}

const onLight = lightColors.onPrimary
const onDark = darkColors.onPrimary

/**
 * Rose is magenta, not debit red. Amber is bronze and soft gold, not a warning yellow.
 * Teal points at paper and forest so the default cannot drift.
 * Black uses `amoled`; other dark palettes use `dark`; light palettes use `light`.
 */
export const ACCENTS: readonly Accent[] = [
  {
    id: 'teal',
    name: 'Teal',
    light: {
      primary: lightColors.primary,
      primaryMuted: lightColors.primaryMuted,
      onPrimary: lightColors.onPrimary,
    },
    dark: {
      primary: darkColors.primary,
      primaryMuted: darkColors.primaryMuted,
      onPrimary: darkColors.onPrimary,
    },
    amoled: {
      primary: amoledColors.primary,
      primaryMuted: amoledColors.primaryMuted,
      onPrimary: amoledColors.onPrimary,
    },
  },
  {
    id: 'indigo',
    name: 'Indigo',
    light: { primary: '#3730A3', primaryMuted: '#E4E3F4', onPrimary: onLight },
    dark: { primary: '#AFA8F5', primaryMuted: '#2E2A48', onPrimary: onDark },
    amoled: { primary: '#AFA8F5', primaryMuted: '#2A2644', onPrimary: onDark },
  },
  {
    id: 'plum',
    name: 'Plum',
    light: { primary: '#6B2D75', primaryMuted: '#EFE4F1', onPrimary: onLight },
    dark: { primary: '#D8A8F0', primaryMuted: '#3A2A46', onPrimary: onDark },
    amoled: { primary: '#D8A8F0', primaryMuted: '#342044', onPrimary: onDark },
  },
  {
    id: 'rose',
    name: 'Rose',
    light: { primary: '#A02878', primaryMuted: '#F6E4F0', onPrimary: onLight },
    dark: { primary: '#E0A0F0', primaryMuted: '#422434', onPrimary: onDark },
    amoled: { primary: '#E0A0F0', primaryMuted: '#3C1C30', onPrimary: onDark },
  },
  {
    id: 'amber',
    name: 'Amber',
    light: { primary: '#7E5410', primaryMuted: '#F3E8D4', onPrimary: onLight },
    dark: { primary: '#E4C878', primaryMuted: '#3A341C', onPrimary: onDark },
    amoled: { primary: '#E4C878', primaryMuted: '#322614', onPrimary: onDark },
  },
  {
    id: 'slate',
    name: 'Slate',
    light: { primary: '#3D5A78', primaryMuted: '#E4E9EF', onPrimary: onLight },
    dark: { primary: '#9FB4CC', primaryMuted: '#2A333C', onPrimary: onDark },
    amoled: { primary: '#9FB4CC', primaryMuted: '#222A34', onPrimary: onDark },
  },
]

export function isAccentId(value: unknown): value is AccentId {
  return typeof value === 'string' && ACCENTS.some((accent) => accent.id === value)
}

function accentById(id: AccentId): Accent {
  for (const accent of ACCENTS) {
    if (accent.id === id) return accent
  }
  return ACCENTS[0]!
}

function applyAccent(base: ThemeColors, tokens: AccentTokens): ThemeColors {
  if (
    base.primary === tokens.primary &&
    base.primaryMuted === tokens.primaryMuted &&
    base.onPrimary === tokens.onPrimary
  ) {
    return base
  }
  return {
    ...base,
    primary: tokens.primary,
    primaryMuted: tokens.primaryMuted,
    onPrimary: tokens.onPrimary,
  }
}

const LIGHT_PALETTE_IDS = ['paper', 'snow', 'mist'] as const
const DARK_PALETTE_IDS = ['forest', 'graphite', 'midnight', 'black'] as const

export type LightPaletteId = (typeof LIGHT_PALETTE_IDS)[number]
export type DarkPaletteId = (typeof DARK_PALETTE_IDS)[number]
export type PaletteId = LightPaletteId | DarkPaletteId

export type AppearancePreference = 'system' | 'light' | 'dark'
export type ColorScheme = 'light' | 'dark'

type PaletteShape = {
  name: string
  suggestedAccent: AccentId
  /**
   * Full colors with the suggested accent already applied.
   * Paper, forest, and black point at the historical objects so teal resolves
   * to the same reference.
   */
  colors: ThemeColors
}

export type LightPalette = PaletteShape & { id: LightPaletteId; scheme: 'light' }
export type DarkPalette = PaletteShape & { id: DarkPaletteId; scheme: 'dark' }
export type Palette = LightPalette | DarkPalette

type PaletteBase = Omit<ThemeColors, 'primary' | 'primaryMuted' | 'onPrimary'>

function paint(base: PaletteBase, tokens: AccentTokens): ThemeColors {
  return { ...base, ...tokens }
}

const snowBase: PaletteBase = {
  background: '#F2F2F0',
  surface: '#FFFFFF',
  surfaceMuted: '#E6E6E4',
  border: '#D4D4D2',
  text: '#1A1C1E',
  textMuted: '#555750',
  debit: '#9E3D3D',
  debitMuted: '#F4E4E3',
  debitMutedBorder: '#E4D0CD',
  onDebitMuted: '#9E3D3D',
  credit: '#1C6B48',
  creditMuted: '#E3F1E9',
  creditMutedBorder: '#C8E3D4',
  onCreditMuted: '#1C6B48',
  danger: '#9E3D3D',
  tabInactive: '#8A8C88',
  onDanger: '#FFFFFF',
  overlay: 'rgba(26, 28, 30, 0.45)',
  segmentTrack: '#E4E4E2',
  segmentFill: '#FFFFFF',
  knob: '#FFFFFF',
  creditEmphasis: '#145538',
  debitEmphasis: '#7A2E2E',
  stepFill: '#FFFFFF',
  stepBorder: '#D4D4D2',
}

const mistBase: PaletteBase = {
  background: '#E3E8EE',
  surface: '#F4F7FA',
  surfaceMuted: '#E8EEF4',
  border: '#C9D3DE',
  text: '#17202C',
  textMuted: '#4A5666',
  debit: '#9E3D3D',
  debitMuted: '#F3E4E6',
  debitMutedBorder: '#E4D0D4',
  onDebitMuted: '#9E3D3D',
  credit: '#1C6B48',
  creditMuted: '#E2F0E9',
  creditMutedBorder: '#C6E2D4',
  onCreditMuted: '#1C6B48',
  danger: '#9E3D3D',
  tabInactive: '#7E8B99',
  onDanger: '#F4F7FA',
  overlay: 'rgba(23, 32, 44, 0.45)',
  segmentTrack: '#D5DEE8',
  segmentFill: '#F4F7FA',
  knob: '#F4F7FA',
  creditEmphasis: '#145538',
  debitEmphasis: '#7A2E2E',
  stepFill: '#F4F7FA',
  stepBorder: '#C9D3DE',
}

const graphiteBase: PaletteBase = {
  background: '#1A1A1B',
  surface: '#252628',
  surfaceMuted: '#303134',
  border: '#43454A',
  text: '#F3F4F2',
  textMuted: '#B3B1AA',
  debit: '#F0A8A8',
  debitMuted: '#2A2020',
  debitMutedBorder: '#443232',
  onDebitMuted: '#F6D0D0',
  credit: '#9AD4B4',
  creditMuted: '#1A2822',
  creditMutedBorder: '#2C4638',
  onCreditMuted: '#C6EBD6',
  danger: '#F0A8A8',
  tabInactive: '#8E8C86',
  onDanger: '#1A1A1B',
  overlay: 'rgba(0, 0, 0, 0.55)',
  segmentTrack: '#303134',
  segmentFill: '#252628',
  knob: '#F3F4F2',
  creditEmphasis: '#C6EBD6',
  debitEmphasis: '#F6C8C8',
  stepFill: '#252628',
  stepBorder: '#43454A',
}

const midnightBase: PaletteBase = {
  background: '#0F1522',
  surface: '#182033',
  surfaceMuted: '#243044',
  border: '#33415C',
  text: '#F1F4F8',
  textMuted: '#B3BCC9',
  debit: '#F0A8A8',
  debitMuted: '#2C2230',
  debitMutedBorder: '#463444',
  onDebitMuted: '#F6D0D0',
  credit: '#9AD4B4',
  creditMuted: '#142830',
  creditMutedBorder: '#2A4652',
  onCreditMuted: '#C6EBD6',
  danger: '#F0A8A8',
  tabInactive: '#8E97A6',
  onDanger: '#0F1522',
  overlay: 'rgba(0, 0, 0, 0.55)',
  segmentTrack: '#243044',
  segmentFill: '#182033',
  knob: '#F1F4F8',
  creditEmphasis: '#C6EBD6',
  debitEmphasis: '#F6C8C8',
  stepFill: '#182033',
  stepBorder: '#33415C',
}

const paper: LightPalette = {
  id: 'paper',
  name: 'Paper',
  scheme: 'light',
  suggestedAccent: 'teal',
  colors: lightColors,
}

const snow: LightPalette = {
  id: 'snow',
  name: 'Snow',
  scheme: 'light',
  suggestedAccent: 'slate',
  colors: paint(snowBase, accentById('slate').light),
}

const mist: LightPalette = {
  id: 'mist',
  name: 'Mist',
  scheme: 'light',
  suggestedAccent: 'indigo',
  colors: paint(mistBase, accentById('indigo').light),
}

const forest: DarkPalette = {
  id: 'forest',
  name: 'Forest',
  scheme: 'dark',
  suggestedAccent: 'teal',
  colors: darkColors,
}

const graphite: DarkPalette = {
  id: 'graphite',
  name: 'Graphite',
  scheme: 'dark',
  suggestedAccent: 'slate',
  colors: paint(graphiteBase, accentById('slate').dark),
}

const midnight: DarkPalette = {
  id: 'midnight',
  name: 'Midnight',
  scheme: 'dark',
  suggestedAccent: 'indigo',
  colors: paint(midnightBase, accentById('indigo').dark),
}

const black: DarkPalette = {
  id: 'black',
  name: 'Black',
  scheme: 'dark',
  suggestedAccent: 'teal',
  colors: amoledColors,
}

export const LIGHT_PALETTES: readonly LightPalette[] = [paper, snow, mist]
export const DARK_PALETTES: readonly DarkPalette[] = [forest, graphite, midnight, black]
const PALETTES: readonly Palette[] = [...LIGHT_PALETTES, ...DARK_PALETTES]

export function isLightPaletteId(value: unknown): value is LightPaletteId {
  return typeof value === 'string' && (LIGHT_PALETTE_IDS as readonly string[]).includes(value)
}

export function isDarkPaletteId(value: unknown): value is DarkPaletteId {
  return typeof value === 'string' && (DARK_PALETTE_IDS as readonly string[]).includes(value)
}

export function paletteById(id: PaletteId): Palette {
  for (const palette of PALETTES) {
    if (palette.id === id) return palette
  }
  return paper
}

/** Black keeps the deeper amoled mix. Every other palette uses its scheme's tokens. */
export function accentTokensFor(paletteId: PaletteId, accentId: AccentId): AccentTokens {
  const accent = accentById(accentId)
  if (paletteId === 'black') return accent.amoled
  if (isLightPaletteId(paletteId)) return accent.light
  return accent.dark
}

/**
 * Accent to store when a palette is picked. A chosen accent sticks;
 * otherwise the palette's suggestion replaces it.
 */
export function accentAfterPalette(
  accentChosen: boolean,
  accent: AccentId,
  palette: PaletteId,
): AccentId {
  return accentChosen ? accent : paletteById(palette).suggestedAccent
}

export type ThemeChoiceInput<P extends PaletteId = PaletteId> = {
  palette: P
  accent: AccentId
}

export type ResolvedTheme = {
  scheme: ColorScheme
  colors: ThemeColors
  palette: PaletteId
  accent: AccentId
}

function paletteFor(scheme: ColorScheme, id: unknown): Palette {
  for (const palette of PALETTES) {
    if (palette.id === id && palette.scheme === scheme) return palette
  }
  return scheme === 'light' ? paper : forest
}

export function resolveTheme(
  appearance: AppearancePreference,
  system: ColorScheme | 'unspecified' | null | undefined,
  themeLight: ThemeChoiceInput<LightPaletteId> = { palette: 'paper', accent: 'teal' },
  themeDark: ThemeChoiceInput<DarkPaletteId> = { palette: 'forest', accent: 'teal' },
): ResolvedTheme {
  const scheme: ColorScheme =
    appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance
  const choice = scheme === 'light' ? themeLight : themeDark
  const palette = paletteFor(scheme, choice.palette)
  const accent = accentById(choice.accent)
  return {
    scheme,
    colors: applyAccent(palette.colors, accentTokensFor(palette.id, accent.id)),
    palette: palette.id,
    accent: accent.id,
  }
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
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const

export const radius = {
  xs: 4,
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  pill: 999,
} as const

export const font = {
  /** Hero totals at the top of Activity and History. */
  hero: 40,
  display: 28,
  title: 22,
  label: 18,
  body: 16,
  small: 13,
  caption: 12,
} as const

/** Minimum comfortable touch target. */
export const touchMin = 44

/** Heights of shared controls in `src/ui/`. */
export const control = {
  /** Full-width primary / danger action at the foot of a screen. */
  button: touchMin + 4,
  /** Selectable chip in a chip cloud. */
  chip: touchMin - 4,
  /** Compact chip, segment or date field on the dense Add and Edit forms. */
  chipSm: touchMin - 8,
  /** "‹ Customize" link above a screen title. */
  back: touchMin - 8,
} as const

/** Opacity for pressed and disabled controls. */
export const opacity = {
  pressed: 0.88,
  disabled: 0.45,
} as const

/**
 * Forms and lists stay in this column on tablets and foldables.
 * Phones are narrower, so portrait layout does not change.
 */
export const contentMaxWidth = 640
