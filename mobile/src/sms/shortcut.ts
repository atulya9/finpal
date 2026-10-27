import type { IncomingSms } from './capture'
import { smsIdentity } from './identity'
import { classifySender } from './sender'

/** Shown as the Shortcuts action. Keep this equal to the App Intent title. */
export const SHORTCUT_ACTION_TITLE = 'Log bank text'

/** Message Contains words for the Personal Automations. One automation each. */
export const SHORTCUT_FILTER_WORDS = ['debited', 'UPI', 'credited', 'salary'] as const

/** Matches the native queue. Longer texts are cut before they are stored. */
export const SHORTCUT_BODY_LIMIT = 4000

const SENDER_LIMIT = 80

export type ShortcutAddStatus = 'added' | 'unchanged' | 'failed'

export function shortcutSetupSteps(): readonly string[] {
  const words = SHORTCUT_FILTER_WORDS.join(', ')
  return [
    'Open Shortcuts. Tap Automation, then the plus, then Message.',
    `Choose Message Contains. Enter one of these words: ${words}. Make one automation for each word.`,
    `Add the action ${SHORTCUT_ACTION_TITLE}. Set Text to Shortcut Input. Leave Sender empty.`,
    'Turn on Run Immediately. If the switch says Ask Before Running, turn it off.',
  ]
}

export function shortcutMisses(): readonly string[] {
  const words = SHORTCUT_FILTER_WORDS.join(', ')
  return [
    `The text did not contain ${words}.`,
    'Ask Before Running is still on, so iPhone waits for a tap.',
    'Open Finpal if the text is not in Activity yet. A Shortcut that did not finish is added when the app opens.',
  ]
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
 * Normalize a queued Shortcut delivery. The queue id is kept so it can be
 * acknowledged. An untrusted sender is blanked before the parser sees it.
 */
export function normalizeShortcutDelivery(message: IncomingSms): IncomingSms | null {
  const text = shortcutBody(message.body)
  if (!text || !message.id) return null
  return {
    ...message,
    body: text,
    sender: shortcutSender(message.sender),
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
