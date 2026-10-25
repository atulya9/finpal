import type { SmsAccess } from './permissions'

/**
 * Android still needs both SMS permissions. The Play disclosure has to come
 * before the system dialog in that case, and only then.
 */
export function needsSmsDisclosure(access: SmsAccess): boolean {
  return access.platform === 'android' && !(access.receive && access.read)
}

/** 'declined' is Not now or back. 'denied' is the system dialog; `access.blocked` means it will not ask again. */
export type SmsConsentResult =
  | { kind: 'granted'; access: SmsAccess }
  | { kind: 'denied'; access: SmsAccess }
  | { kind: 'declined' }
  | { kind: 'unsupported' }

/** Copy for the disclosure screen. Tests lock the same words. */
export const SMS_DISCLOSURE = {
  title: 'Read bank texts on this phone?',
  paragraphs: [
    'Finpal reads bank transaction texts on this phone — the sender, the message text, and the time.',
    'It turns them into transactions in your Finpal ledger, including new texts as they arrive while the app is closed.',
    'Texts are processed and stored only on this phone. Finpal has no server.',
    'A copy leaves this phone only in a backup you make, such as Google Drive backup. Nothing else is uploaded.',
    'You can turn this off any time in Customize → Privacy or in Android settings.',
  ],
  agree: 'Agree and continue',
  notNow: 'Not now',
} as const
