import { transactionNotificationId } from './alert'
import { cancelNativeNotification } from './native'

/** Registered from the app entry so the SMS drain can alert without a React tree. */
let notify: ((messageId: string) => Promise<void>) | null = null

export function setLiveNotifier(fn: ((messageId: string) => Promise<void>) | null): void {
  notify = fn
}

export async function notifyLiveBooking(messageId: string): Promise<void> {
  try {
    await notify?.(messageId)
  } catch {
    // The text is already saved. A failed alert must not stop the queue.
  }
}

/** A live text that did not become a row. Drop the preview posted at arrival. */
export async function dismissLivePreview(messageId: string): Promise<void> {
  try {
    await cancelNativeNotification(transactionNotificationId(messageId))
  } catch {
    // The preview may already be gone.
  }
}
