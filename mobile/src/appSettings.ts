import type { AppearancePreference } from './theme'
import type { StartupView } from './types'

export type AppSettings = {
  startupView: StartupView
  appearance: AppearancePreference
  amoled: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  startupView: 'entry',
  appearance: 'system',
  amoled: false,
}

export function parseAppSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS }
  const parsed = raw as Partial<AppSettings>
  const appearance: AppearancePreference =
    parsed.appearance === 'light' || parsed.appearance === 'dark'
      ? parsed.appearance
      : 'system'
  return {
    startupView: parsed.startupView === 'activity' ? 'activity' : 'entry',
    appearance,
    amoled: parsed.amoled === true,
  }
}
