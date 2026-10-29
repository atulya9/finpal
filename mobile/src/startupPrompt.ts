import type { AppSettings } from './appSettings'

/** SMS is on, the app still opens on Add, and the prompt has not been offered. */
export function shouldOfferActivityStart(settings: AppSettings, smsOn: boolean): boolean {
  return smsOn && settings.startupView === 'entry' && !settings.activityStartOffered
}
