import { shouldNotifyRegistration } from './alert'
import { findRegisteredSms, presentTransaction } from './present'
import { loadNotificationPrefs } from './store'

/**
 * Called after a live text is booked. Manual entries never reach this.
 * True when the parsed card replaced the arrival preview.
 */
export async function notifyLiveRegistration(messageId: string): Promise<boolean> {
  const prefs = await loadNotificationPrefs()
  if (!prefs.perTransaction) return false
  // A second text attached to an earlier row has no row of its own.
  const row = await findRegisteredSms(messageId)
  if (!row) return false
  if (
    !shouldNotifyRegistration({
      source: 'live',
      booked: true,
      originRef: messageId,
      messageId,
      ignored: row.ignored,
    })
  )
    return false
  // Same id the SMS receiver used, so this parsed card replaces that preview.
  await presentTransaction(row, messageId)
  return true
}
