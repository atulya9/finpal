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
export function scanStripLabel(
  progress: Pick<SmsReloadProgress, 'done' | 'total'> & { phase?: string },
): string {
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
  const added =
    result.added === 0
      ? 'No transactions found in your texts'
      : `Added ${count(result.added)} from texts`
  if (result.review === 0) return added
  return `${added} · ${count(result.review)} need${result.review === 1 ? 's' : ''} review`
}

/** Tours Getting started can run, in order of preference. */
export type GettingStartedId =
  | 'getting-started'
  | 'getting-started-sms-intro'
  | 'getting-started-sms'
  | 'getting-started-sms-done'

/**
 * The next Getting started tour, or null to wait, or 'none' when there is
 * nothing left to show. Bank-text users first get a short Activity tour while
 * the inbox is read (`introDone` false), then a finish that depends on the
 * result: confirm a review, or an all-clear when nothing needs a check.
 */
export function gettingStartedTour(
  choice: TrackingChoice,
  scan: OnboardingScan,
  introDone = true,
): GettingStartedId | 'none' | null {
  if (choice === 'manual') return 'getting-started'
  if (!introDone) return 'getting-started-sms-intro'
  if (scan.status === 'running' || scan.status === 'idle') return null
  if (scan.status === 'failed') return 'none'
  return scan.review > 0 ? 'getting-started-sms' : 'getting-started-sms-done'
}
