import type { AppearancePreference } from './theme'
import type { StartupView } from './types'

export type AppSettings = {
  startupView: StartupView
  appearance: AppearancePreference
  amoled: boolean
  /** Start sheet dismissed. An existing ledger sets this at boot. */
  startSheetSeen: boolean
  /** At least one transaction has been saved on this phone. */
  hasSavedTransaction: boolean
  /** First save landed on Activity; the month hint is still up. */
  activityHintPending: boolean
  /** First save should offer the Activity tutorial link once. */
  exploreTutorialOffered: boolean
  exploreTutorialDismissed: boolean
  /** Opened Customize → Tutorial. */
  tutorialSeen: boolean
  /** Customize prompt: Don't show again. */
  tutorialPromptDismissed: boolean
  /** On-device error log. Off until the user opts in. */
  debugLog: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  startupView: 'entry',
  appearance: 'system',
  amoled: false,
  startSheetSeen: false,
  hasSavedTransaction: false,
  activityHintPending: false,
  exploreTutorialOffered: false,
  exploreTutorialDismissed: false,
  tutorialSeen: false,
  tutorialPromptDismissed: false,
  debugLog: false,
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
    startSheetSeen: parsed.startSheetSeen === true,
    hasSavedTransaction: parsed.hasSavedTransaction === true,
    activityHintPending: parsed.activityHintPending === true,
    exploreTutorialOffered: parsed.exploreTutorialOffered === true,
    exploreTutorialDismissed: parsed.exploreTutorialDismissed === true,
    tutorialSeen: parsed.tutorialSeen === true,
    tutorialPromptDismissed: parsed.tutorialPromptDismissed === true,
    debugLog: parsed.debugLog === true,
  }
}
