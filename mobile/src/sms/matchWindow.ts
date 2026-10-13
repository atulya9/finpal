/** How far back a later text may look for the other leg of a transfer. */
export const SMS_MATCH_WINDOW_MS = 14 * 24 * 60 * 60 * 1000

/**
 * The window ends at the text's own timestamp, so a dump replays in its own
 * fortnight. A missing timestamp falls back to the clock.
 */
export function smsMatchSince(receivedAt: number, now = Date.now()): string {
  const end = Number.isFinite(receivedAt) && receivedAt > 0 ? receivedAt : now
  return new Date(end - SMS_MATCH_WINDOW_MS).toISOString()
}

/** Unreferenced alerts can only pair with one missing opposite leg delivered nearby. */
export const SMS_UNREFERENCED_PAIR_WINDOW_MS = 5 * 60 * 1000
