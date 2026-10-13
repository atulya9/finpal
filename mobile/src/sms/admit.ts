import { senderMatchesPrefix, type SenderClass } from './sender'

/**
 * Admission decides whether this sender may be read as a transaction.
 * It does not look at the amount. A user block cannot promote a phone
 * number, a promo suffix, or a wallet header into a bank.
 */
export type AdmissionReason = 'untrusted_sender' | 'commercial_sender' | 'user_sender'

export type Admission = { ok: true } | { ok: false; reason: AdmissionReason }

export function admitSender(
  sender: SenderClass,
  blockedSenderPrefixes: readonly string[],
): Admission {
  if (sender.trust === 'untrusted') return { ok: false, reason: 'untrusted_sender' }
  if (sender.trust === 'commercial') return { ok: false, reason: 'commercial_sender' }
  if (
    sender.trust === 'bank' &&
    blockedSenderPrefixes.some((prefix) => senderMatchesPrefix(sender, prefix))
  ) {
    return { ok: false, reason: 'user_sender' }
  }
  return { ok: true }
}
