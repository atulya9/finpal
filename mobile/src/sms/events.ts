import type { SQLiteDatabase } from 'expo-sqlite'
import type { IncomingSms } from './capture'
import { parseSms, type SmsParse } from './parseSms'

export const SMS_PARSER_VERSION = 2

export function readParsedEvent(raw: string | null, sender: string, body: string): SmsParse {
  if (raw) {
    try {
      const value = JSON.parse(raw) as SmsParse
      if (value && ['movement', 'review', 'reversal', 'ignore'].includes(value.outcome)) return value
    } catch { /* A legacy or damaged snapshot can be read from its original text. */ }
  }
  return parseSms({ sender, body })
}

/** Exact content/time across acquisition paths, never same-amount payment matching. */
export async function seenSmsEvent(db: SQLiteDatabase, message: IncomingSms): Promise<boolean> {
  const found = await db.getFirstAsync<{ message_id: string }>(
    `SELECT message_id FROM sms_events WHERE message_id = ? OR
      (? IS NOT NULL AND source <> ? AND sender = ? AND body = ? AND received_at = ?) LIMIT 1`,
    message.id, message.source ?? null, message.source ?? 'legacy',
    message.sender.trim().toUpperCase(), message.body.trim(), message.receivedAt,
  )
  return found != null
}

export async function saveSmsEvent(db: SQLiteDatabase, message: IncomingSms, parsed: SmsParse): Promise<void> {
  await db.runAsync(
    `INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome, parsed_json, parser_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET outcome = excluded.outcome,
       parsed_json = excluded.parsed_json, parser_version = excluded.parser_version`,
    message.id, message.sender.trim().toUpperCase(), message.body.trim(), message.receivedAt,
    message.source ?? 'legacy', parsed.outcome, JSON.stringify(parsed), SMS_PARSER_VERSION,
  )
}
