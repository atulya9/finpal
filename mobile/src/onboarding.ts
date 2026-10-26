import type { AppSettings } from './appSettings'
import { hintTourFor } from './tour'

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

export function showExploreTours(settings: AppSettings): boolean {
  return (
    settings.exploreToursOffered &&
    !settings.exploreToursDismissed &&
    !settings.tourSeen
  )
}

/** Top-of-Customize prompt. The Tours row itself always stays. */
export function showToursPrompt(settings: AppSettings): boolean {
  return !settings.tourSeen && !settings.tourPromptDismissed
}

/**
 * First-visit banner for the tour that hints at `place`.
 * Hidden once that hint has been shown, once the tour has been started, or while a tour is running.
 */
export function showTourHint(
  settings: AppSettings,
  place: string,
  tourRunning: boolean,
): boolean {
  if (tourRunning || settings.hintsSeen[place]) return false
  const id = hintTourFor(place)
  if (!id) return false
  return !Object.prototype.hasOwnProperty.call(settings.toursSeen, id)
}
