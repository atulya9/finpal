import { transactionNotificationId } from './alert'
import { cancelNativeNotification } from './native'

/** Registered from the app entry so the SMS drain can alert without a React tree. */
let notify: ((messageId: string) => Promise<boolean>) | null = null

export function setLiveNotifier(fn: ((messageId: string) => Promise<boolean>) | null): void {
  notify = fn
}

/**
 * Post the parsed card for a booked live text. A text that posts none (a second
 * leg attached to an earlier row, an ignored row) drops its arrival preview, so
 * one transaction never leaves two cards in the shade.
 */
export async function notifyLiveBooking(messageId: string): Promise<void> {
  let posted = false
  try {
    posted = (await notify?.(messageId)) ?? false
  } catch {
    // The text is already saved. A failed alert must not stop the queue.
  }
  if (!posted) await dismissLivePreview(messageId)
}

/** A live text that did not become a row. Drop the preview posted at arrival. */
export async function dismissLivePreview(messageId: string): Promise<void> {
  try {
    await cancelNativeNotification(transactionNotificationId(messageId))
  } catch {
    // The preview may already be gone.
  }
}
