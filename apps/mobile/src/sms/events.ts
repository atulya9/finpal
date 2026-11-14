import type { SQLiteDatabase } from 'expo-sqlite'
import type { IncomingSms } from './capture'
import { parseSms, type SmsParse } from './parseSms'

/**
 * Stamped on each saved parse. Bump when a stored snapshot would book
 * differently, so an inbox reload rebuilds those texts with the new rules.
 */
export const SMS_PARSER_VERSION = 7

/**
 * A stored snapshot is reused only when it was written by this parser.
 * An older `parser_version` is parsed again so a reload books the new rules.
 * A missing version is treated as old.
 *
 * Re-parsing here never rewrites the stored row. Amount, direction and the
 * booked transaction change only when an inbox reload replays the text
 * (`replaceSmsLedger`): it rewrites `parsed_json`/`parser_version` and rebuilds
 * the ledger, or drops the row's transaction when the text now parses as
 * `ignore`. Before that reload, pairing reads the new parse, and an enrichment
 * refresh (any rule save or account edit) projects name, category and account
 * from it onto the existing row. Nothing migrates old events on startup, so after
 * a version bump the user needs one reload (the SMS reload in Settings) for the
 * financial facts to agree.
 *
 * The refresh deliberately does not save the new parse either. The stamp means
 * "the booked row and `outcome` follow this parse". A refresh changes only
 * presentation, so stamping there would mark a row current whose amount,
 * direction or outcome still come from the old parse. Parsing is deterministic,
 * so every reader already sees the same new parse without the write.
 */
export function readParsedEvent(
  raw: string | null,
  sender: string,
  body: string,
  parserVersion?: number | null,
): SmsParse {
  if (raw && parserVersion != null && parserVersion >= SMS_PARSER_VERSION) {
    try {
      const value = JSON.parse(raw) as SmsParse
      if (value && ['movement', 'review', 'reversal', 'ignore'].includes(value.outcome))
        return value
    } catch {
      /* A legacy or damaged snapshot can be read from its original text. */
    }
  }
  return parseSms({ sender, body })
}

/**
 * One SMS can run more than one Message automation (a UPI debit contains both
 * "debited" and "UPI"). Each run is stamped when it runs, so the same text
 * arrives again a few seconds later under a new id.
 */
export const SHORTCUT_REPEAT_WINDOW_MS = 2 * 60 * 1000

/** Exact content/time across acquisition paths, never same-amount payment matching. */
export async function seenSmsEvent(db: SQLiteDatabase, message: IncomingSms): Promise<boolean> {
  const sender = message.sender.trim().toUpperCase()
  const body = message.body.trim()
  const source = message.source ?? null
  const found = await db.getFirstAsync<{ message_id: string }>(
    `SELECT message_id FROM sms_events WHERE message_id = ? OR
      (? IS NOT NULL AND source <> ? AND sender = ? AND body = ? AND received_at = ?) OR
      (? = 'shortcut' AND source = 'shortcut' AND sender = ? AND body = ? AND ABS(received_at - ?) <= ?) LIMIT 1`,
    message.id,
    source,
    source,
    sender,
    body,
    message.receivedAt,
    source,
    sender,
    body,
    message.receivedAt,
    SHORTCUT_REPEAT_WINDOW_MS,
  )
  return found != null
}

/** True when this exact text is already stored. Used before a paste. */
export async function seenSmsBody(db: SQLiteDatabase, body: string): Promise<boolean> {
  const text = body.trim()
  if (!text) return false
  const found = await db.getFirstAsync<{ found: number }>(
    'SELECT 1 AS found FROM sms_events WHERE body = ? LIMIT 1',
    text,
  )
  return found != null
}

/** The person deleted the transaction this text booked; a reload leaves it out. */
export async function deletedSmsEvent(db: SQLiteDatabase, messageId: string): Promise<boolean> {
  const row = await db.getFirstAsync<{ deleted_at: string | null }>(
    'SELECT deleted_at FROM sms_events WHERE message_id = ?',
    messageId,
  )
  return row?.deleted_at != null
}

export async function saveSmsEvent(
  db: SQLiteDatabase,
  message: IncomingSms,
  parsed: SmsParse,
): Promise<void> {
  if (!message.source) throw new Error('SMS source is required')
  await db.runAsync(
    `INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome, parsed_json, parser_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET outcome = excluded.outcome,
       parsed_json = excluded.parsed_json, parser_version = excluded.parser_version`,
    message.id,
    message.sender.trim().toUpperCase(),
    message.body.trim(),
    message.receivedAt,
    message.source,
    parsed.outcome,
    JSON.stringify(parsed),
    SMS_PARSER_VERSION,
  )
}
