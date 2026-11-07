import {
  isAccentId,
  isDarkPaletteId,
  isLightPaletteId,
  type AccentId,
  type AppearancePreference,
  type DarkPaletteId,
  type LightPaletteId,
} from './theme'
import type { StartupView } from './types'

/**
 * Palette and accent for one appearance.
 * `accentChosen` is set when the user picks an accent. Until then, choosing
 * a palette also adopts that palette's suggested accent.
 */
export type ThemeChoice<P extends string> = {
  palette: P
  accent: AccentId
  accentChosen: boolean
}

export type AppSettings = {
  startupView: StartupView
  /** Asked once, after SMS is turned on, about opening on Activity. */
  activityStartOffered: boolean
  appearance: AppearancePreference
  themeLight: ThemeChoice<LightPaletteId>
  themeDark: ThemeChoice<DarkPaletteId>
  /** Start sheet dismissed. An existing ledger sets this at boot. */
  startSheetSeen: boolean
  /** At least one transaction has been saved on this phone. */
  hasSavedTransaction: boolean
  /** First save landed on Activity; the month hint is still up. */
  activityHintPending: boolean
  /** First save should offer the Activity tour link once. */
  exploreToursOffered: boolean
  exploreToursDismissed: boolean
  /**
   * Opened Customize → Tours. Hides the prompts.
   * Which tours were started, and at which version, lives in `toursSeen`.
   */
  tourSeen: boolean
  /** Version of each tour the user has started. A missing id is new. */
  toursSeen: Record<string, number>
  /** First-visit hint place keys already shown. */
  hintsSeen: Record<string, true>
  /** Customize prompt: Don't show again. */
  tourPromptDismissed: boolean
  /** Getting started still to run once, for the way the user chose to track. */
  gettingStartedPending: 'manual' | 'sms' | null
  /** On-device error log. Off until the user opts in. */
  debugLog: boolean
  /** Ask for a biometric on a cold start. Off until the user opts in. */
  biometricLock: boolean
}

export const DEFAULT_THEME_LIGHT: ThemeChoice<LightPaletteId> = {
  palette: 'paper',
  accent: 'teal',
  accentChosen: false,
}

export const DEFAULT_THEME_DARK: ThemeChoice<DarkPaletteId> = {
  palette: 'forest',
  accent: 'teal',
  accentChosen: false,
}

export const DEFAULT_SETTINGS: AppSettings = {
  startupView: 'entry',
  activityStartOffered: false,
  appearance: 'system',
  themeLight: DEFAULT_THEME_LIGHT,
  themeDark: DEFAULT_THEME_DARK,
  startSheetSeen: false,
  hasSavedTransaction: false,
  activityHintPending: false,
  exploreToursOffered: false,
  exploreToursDismissed: false,
  tourSeen: false,
  toursSeen: {},
  hintsSeen: {},
  tourPromptDismissed: false,
  gettingStartedPending: null,
  debugLog: false,
  biometricLock: false,
}

/** Top-level fields, with each theme merged on its own so a palette write cannot drop the accent. */
export type SettingsPatch = Omit<
  Partial<AppSettings>,
  'themeLight' | 'themeDark' | 'toursSeen' | 'hintsSeen'
> & {
  themeLight?: Partial<ThemeChoice<LightPaletteId>>
  themeDark?: Partial<ThemeChoice<DarkPaletteId>>
  /** Merged by id. A patch records one tour without dropping the others. */
  toursSeen?: Record<string, number>
  /** Merged by place key. */
  hintsSeen?: Record<string, true>
}

export function applySettingsPatch(current: AppSettings, patch: SettingsPatch): AppSettings {
  const { themeLight, themeDark, toursSeen, hintsSeen, ...rest } = patch
  return {
    ...current,
    ...rest,
    themeLight: { ...current.themeLight, ...themeLight },
    themeDark: { ...current.themeDark, ...themeDark },
    toursSeen: { ...current.toursSeen, ...toursSeen },
    hintsSeen: { ...current.hintsSeen, ...hintsSeen },
  }
}

export function parseAppSettings(raw: unknown): AppSettings {
  const record = asRecord(raw)
  if (!record) return freshSettings()
  const appearance: AppearancePreference =
    record.appearance === 'light' || record.appearance === 'dark' ? record.appearance : 'system'
  return {
    startupView: record.startupView === 'activity' ? 'activity' : 'entry',
    activityStartOffered: record.activityStartOffered === true,
    appearance,
    themeLight: parseThemeLight(record),
    themeDark: parseThemeDark(record),
    startSheetSeen: record.startSheetSeen === true,
    hasSavedTransaction: record.hasSavedTransaction === true,
    activityHintPending: record.activityHintPending === true,
    exploreToursOffered:
      record.exploreToursOffered === true || record.exploreTutorialOffered === true,
    exploreToursDismissed:
      record.exploreToursDismissed === true || record.exploreTutorialDismissed === true,
    tourSeen: record.tourSeen === true || record.tutorialSeen === true,
    toursSeen: parseToursSeen(record),
    hintsSeen: parseHintsSeen(record.hintsSeen),
    tourPromptDismissed:
      record.tourPromptDismissed === true || record.tutorialPromptDismissed === true,
    gettingStartedPending:
      record.gettingStartedPending === 'manual' || record.gettingStartedPending === 'sms'
        ? record.gettingStartedPending
        : null,
    debugLog: record.debugLog === true,
    biometricLock: record.biometricLock === true,
  }
}

function freshSettings(): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    themeLight: { ...DEFAULT_SETTINGS.themeLight },
    themeDark: { ...DEFAULT_SETTINGS.themeDark },
    toursSeen: {},
    hintsSeen: {},
  }
}

/**
 * Tours that existed before per-tour versions. Seeding them keeps an existing
 * install from showing New on the old list. Logging and totals were rewritten
 * as task tours, so they start at 0 and show Updated.
 */
const LEGACY_TOUR_VERSIONS: Record<string, number> = {
  // They already know how to log, so Getting started is not New to them.
  'getting-started': 1,
  logging: 0,
  accounts: 1,
  budgets: 1,
  totals: 0,
  labels: 1,
}

function parseToursSeen(raw: Record<string, unknown>): Record<string, number> {
  const legacySeen = raw.tourSeen === true || raw.tutorialSeen === true
  if (!Object.prototype.hasOwnProperty.call(raw, 'toursSeen')) {
    return legacySeen ? { ...LEGACY_TOUR_VERSIONS } : {}
  }
  const record = asRecord(raw.toursSeen)
  if (!record) return {}
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value
  }
  return out
}

function parseHintsSeen(raw: unknown): Record<string, true> {
  const record = asRecord(raw)
  if (!record) return {}
  const out: Record<string, true> = {}
  for (const [key, value] of Object.entries(record)) {
    if (value === true) out[key] = true
  }
  return out
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

/**
 * New `themeLight` wins. Otherwise the old `accentLight` is kept, and a
 * non-teal value counts as an explicit accent choice.
 */
function parseThemeLight(raw: Record<string, unknown>): ThemeChoice<LightPaletteId> {
  const theme = asRecord(raw.themeLight)
  if (theme) {
    return {
      palette: isLightPaletteId(theme.palette) ? theme.palette : 'paper',
      accent: isAccentId(theme.accent) ? theme.accent : 'teal',
      accentChosen: theme.accentChosen === true,
    }
  }
  const legacy = raw.accentLight
  return {
    palette: 'paper',
    accent: isAccentId(legacy) ? legacy : 'teal',
    accentChosen: isAccentId(legacy) && legacy !== 'teal',
  }
}

/** New `themeDark` wins. Otherwise `amoled: true` selects Black and `accentDark` is kept. */
function parseThemeDark(raw: Record<string, unknown>): ThemeChoice<DarkPaletteId> {
  const theme = asRecord(raw.themeDark)
  if (theme) {
    return {
      palette: isDarkPaletteId(theme.palette) ? theme.palette : 'forest',
      accent: isAccentId(theme.accent) ? theme.accent : 'teal',
      accentChosen: theme.accentChosen === true,
    }
  }
  const legacy = raw.accentDark
  return {
    palette: raw.amoled === true ? 'black' : 'forest',
    accent: isAccentId(legacy) ? legacy : 'teal',
    accentChosen: isAccentId(legacy) && legacy !== 'teal',
  }
}
