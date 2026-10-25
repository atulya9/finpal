import type { SmsReloadCounts, SmsReloadProgress } from './sms/reloadLedger'

/** First-run choice on the welcome screen. */
export type TrackingChoice = 'manual' | 'sms'

/** Inbox read that runs in the background after onboarding. */
export type OnboardingScan =
  | { status: 'idle' }
  | { status: 'running'; phase?: string; done: number; total: number }
  | {
      status: 'done'
      added: number
      review: number
      /** `YYYY-MM` of the newest text to review. Activity opens there. */
      reviewMonth: string | null
    }
  | { status: 'failed' }

const count = (n: number) => n.toLocaleString('en-IN')

/**
 * Slim strip text. Only `reading` is named; every other phase (`booking`,
 * `linking`, anything a later rebuild adds) reads as adding.
 */
export function scanStripLabel(progress: Pick<SmsReloadProgress, 'done' | 'total'> & { phase?: string }): string {
  if (progress.total <= 0) return 'Opening your texts…'
  const of = `${count(Math.min(progress.done, progress.total))} / ${count(progress.total)}`
  return progress.phase === 'reading' ? `Reading texts… ${of}` : `Adding transactions… ${of}`
}

export function scanFraction(progress: { done: number; total: number }): number {
  if (progress.total <= 0) return 0
  return Math.max(0, Math.min(1, progress.done / progress.total))
}

export function scanResult(counts: SmsReloadCounts): { added: number; review: number } {
  return { added: counts.spend + counts.income + counts.transfer, review: counts.review }
}

/** "Added 839 from texts · 14 need review" */
export function scanDoneLabel(result: { added: number; review: number }): string {
  const added = result.added === 0
    ? 'No transactions found in your texts'
    : `Added ${count(result.added)} from texts`
  if (result.review === 0) return added
  return `${added} · ${count(result.review)} need${result.review === 1 ? 's' : ''} review`
}

/**
 * Which Getting started variant to run. The SMS one confirms a review, so it
 * needs at least one; otherwise the user logs an entry by hand.
 */
export function gettingStartedTour(
  choice: TrackingChoice,
  scan: OnboardingScan,
): 'getting-started' | 'getting-started-sms' | null {
  if (choice === 'manual') return 'getting-started'
  if (scan.status === 'running' || scan.status === 'idle') return null
  if (scan.status === 'done' && scan.review > 0) return 'getting-started-sms'
  return 'getting-started'
}
