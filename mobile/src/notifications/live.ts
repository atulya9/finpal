import { shouldNotifyRegistration } from './alert'
import { findRegisteredSms, presentTransaction } from './present'
import { loadNotificationPrefs } from './store'

/** Called after a live text is booked. Manual entries never reach this. */
export async function notifyLiveRegistration(messageId: string): Promise<void> {
  const prefs = await loadNotificationPrefs()
  if (!prefs.perTransaction) return
  const row = await findRegisteredSms(messageId)
  if (!row) return
  if (
    !shouldNotifyRegistration({
      source: 'live',
      booked: true,
      originRef: messageId,
      messageId,
      ignored: row.ignored,
    })
  )
    return
  // Same id the SMS receiver used, so this parsed card replaces that preview.
  await presentTransaction(row, messageId)
}
