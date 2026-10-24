import type { IncomingSms } from './capture'
import { smsIdentity } from './identity'
import { classifySender, isPhoneNumber } from './sender'

/** Shown as the Shortcuts action. Keep this equal to the App Intent title. */
export const SHORTCUT_ACTION_TITLE = 'Log bank text'

/**
 * Message Contains for the one Personal Automation. A single space matches
 * every text, so one automation covers debits, credits and UPI, and a text
 * never runs twice. Finpal ignores texts that are not from a bank.
 */
export const SHORTCUT_MESSAGE_CONTAINS = 'a single space'

/** Matches the native queue. Longer texts are cut before they are stored. */
export const SHORTCUT_BODY_LIMIT = 4000

const SENDER_LIMIT = 80

export type ShortcutAddStatus = 'added' | 'unchanged' | 'failed'

export type ShortcutSetupStep = {
  title: string
  body: string
}

export function shortcutSetupSteps(): readonly ShortcutSetupStep[] {
  return [
    {
      title: 'Start a Message automation',
      body: 'Open Shortcuts. Tap Automation, then the plus, then Message.',
    },
    {
      title: 'Match every text',
      body: `In Message Contains, type ${SHORTCUT_MESSAGE_CONTAINS}. Choose Run Immediately, not Run After Confirmation. Tap Next.`,
    },
    {
      title: `Add ${SHORTCUT_ACTION_TITLE}`,
      body: `Tap Create New Shortcut. Search for ${SHORTCUT_ACTION_TITLE} and add it.`,
    },
    {
      title: 'Pass the text in',
      body: 'Tap Text and choose Shortcut Input. Tap Sender, choose Shortcut Input, then tap it again and pick Sender.',
    },
    {
      title: 'Save',
      body: 'Tap the check mark. The next bank text you receive comes into Finpal.',
    },
  ]
}

export function shortcutMisses(): readonly string[] {
  return [
    `Message Contains is not ${SHORTCUT_MESSAGE_CONTAINS}, so some texts do not match.`,
    'Run After Confirmation is still chosen, so iPhone waits for a tap.',
    'Open Finpal if the text is not in Activity yet. A Shortcut that did not finish is added when the app opens.',
  ]
}

/**
 * Status line under the guide. `lastAt` is the newest Shortcut text in ms,
 * or null before the first one arrives.
 */
export function describeShortcutStatus(
  lastAt: number | null,
  formatWhen: (iso: string) => string,
): string {
  if (lastAt == null || !Number.isFinite(lastAt) || lastAt <= 0) {
    return 'Waiting for your first bank text.'
  }
  const when = formatWhen(new Date(lastAt).toISOString()).replace(/^(Now|Yesterday)\b/, (w) =>
    w.toLowerCase(),
  )
  return `Working: last text received ${when}.`
}

/**
 * A phone number is untrusted on Android, where someone can forge a bank text.
 * On this path the user already handed the text over, so a phone number is
 * dropped and the body can be reviewed. A bank header is kept. A wallet header
 * is kept too, and the parser still ignores it.
 */
export function shortcutSender(sender: string): string {
  const trimmed = sender.trim().slice(0, SENDER_LIMIT)
  if (!trimmed) return ''
  if (classifySender(trimmed).trust === 'untrusted') return ''
  return trimmed
}

export function shortcutBody(body: string): string {
  return body
    .replace(/\u00a0/g, ' ')
    .trim()
    .slice(0, SHORTCUT_BODY_LIMIT)
}

/**
 * A pasted text. A paste has no send time, so the id comes from the sender and
 * text alone: pasting the same text again finds the first copy. A native
 * Shortcut keeps its own id.
 */
export function shortcutIncoming(
  body: string,
  sender: string,
  receivedAt: number,
): IncomingSms | null {
  const text = shortcutBody(body)
  if (!text) return null
  const from = shortcutSender(sender)
  const at = Number.isFinite(receivedAt) ? Math.trunc(receivedAt) : 0
  return {
    id: smsIdentity(from, text, 0),
    sender: from,
    body: text,
    receivedAt: at,
    source: 'shortcut',
  }
}

/**
 * Sender from the automation, which passes every text. A phone number or a
 * promotional header is kept so the parser ignores it. Anything else it does
 * not trust, such as a saved contact name, is blanked so the text can be
 * reviewed instead of dropped.
 */
export function automationSender(sender: string): string {
  const trimmed = sender.trim().slice(0, SENDER_LIMIT)
  const sent = classifySender(trimmed)
  if (sent.trust !== 'untrusted') return trimmed
  return isPhoneNumber(trimmed) || sent.header != null ? trimmed : ''
}

/**
 * Normalize a queued Shortcut delivery. The queue id is kept so it can be
 * acknowledged.
 */
export function normalizeShortcutDelivery(message: IncomingSms): IncomingSms | null {
  const text = shortcutBody(message.body)
  if (!text || !message.id) return null
  return {
    ...message,
    body: text,
    sender: automationSender(message.sender),
    source: 'shortcut',
  }
}

export function describeShortcutAdd(status: ShortcutAddStatus): string {
  if (status === 'added') {
    return 'Added to Activity. Confirm it there when the bank header was not included.'
  }
  if (status === 'unchanged') {
    return 'Nothing new was added. It may already be in Activity, or it is not a bank text.'
  }
  return 'That text could not be added. Try again.'
}
