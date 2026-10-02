import type { AppSettings } from './appSettings'

/** When to show first-run chrome. The flags themselves live on AppSettings. */

/** Welcome screen, shown before the tab bar. App reads `startSheetSeen` after `noteExistingLedger`. */
export function showStartSheet(
  txnCount: number,
  settings: AppSettings,
): boolean {
  return txnCount === 0 && !settings.startSheetSeen
}

/** Empty field legend. Stays off after the first save, even if the ledger is cleared. */
export function showEntryLegend(
  txnCount: number,
  settings: AppSettings,
): boolean {
  return txnCount === 0 && !settings.hasSavedTransaction
}

export function showActivityHint(settings: AppSettings): boolean {
  return settings.activityHintPending
}

export function showExploreTutorial(settings: AppSettings): boolean {
  return (
    settings.exploreTutorialOffered &&
    !settings.exploreTutorialDismissed &&
    !settings.tutorialSeen
  )
}

/** Top-of-Customize prompt. The Tutorial row itself always stays. */
export function showTutorialPrompt(settings: AppSettings): boolean {
  return !settings.tutorialSeen && !settings.tutorialPromptDismissed
}
