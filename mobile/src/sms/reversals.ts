import type { SQLiteDatabase } from 'expo-sqlite'
import { nowIso } from '../db/util'
import { readParsedEvent } from './events'

/** Reconcile retained reversals in either delivery order. Partial returns reduce the projection only. */
export async function reconcileSmsReversals(db: SQLiteDatabase): Promise<boolean> {
  const events = await db.getAllAsync<{
    message_id: string
    sender: string
    body: string
    received_at: number
    parsed_json: string | null
    parser_version: number | null
  }>(`SELECT message_id, sender, body, received_at, parsed_json, parser_version FROM sms_events
      WHERE outcome = 'reversal' AND message_id NOT IN (SELECT event_id FROM sms_reversal_links)
      ORDER BY received_at, message_id`)
  let changed = false
  for (const event of events) {
    const reversal = readParsedEvent(
      event.parsed_json,
      event.sender,
      event.body,
      event.parser_version,
    )
    if (reversal.outcome !== 'reversal' || !reversal.upiRef || !reversal.amountPaise) continue
    const rows = await db.getAllAsync<{
      id: string
      amount_paise: number
      ignored_at: string | null
      original_amount: number | null
      reversed_amount: number
    }>(
      `SELECT t.id, t.amount_paise, t.ignored_at,
        (SELECT MAX(original_amount_paise) FROM sms_reversal_links WHERE transaction_id=t.id) AS original_amount,
        COALESCE((SELECT SUM(amount_paise) FROM sms_reversal_links WHERE transaction_id=t.id),0) AS reversed_amount
        FROM transactions t WHERE t.origin='sms' AND t.direction='debit' AND t.kind IN ('spend','transfer')
        AND t.confirmed_at IS NOT NULL AND t.upi_ref = ?`,
      reversal.upiRef,
    )
    const matches = []
    for (const row of rows) {
      if (row.ignored_at && !row.original_amount) continue // Respect a user's ignore.
      const legs = await db.getAllAsync<{
        sender: string
        body: string
        parsed_json: string | null
        parser_version: number | null
      }>(
        `SELECT e.sender, e.body, e.parsed_json, e.parser_version FROM sms_messages m
         JOIN sms_events e ON e.message_id=m.message_id WHERE m.transaction_id=?`,
        row.id,
      )
      const debit = legs
        .map((leg) => readParsedEvent(leg.parsed_json, leg.sender, leg.body, leg.parser_version))
        .find((leg) => leg.outcome === 'movement' && leg.direction === 'debit')
      if (!debit || debit.outcome !== 'movement') continue
      if (reversal.institution && debit.institution && reversal.institution !== debit.institution)
        continue
      if (
        reversal.instrument &&
        reversal.instrument !== 'other' &&
        debit.instrument !== 'other' &&
        reversal.instrument !== debit.instrument
      )
        continue
      if (
        reversal.accountLast4 &&
        debit.accountLast4 &&
        !reversal.accountLast4.endsWith(debit.accountLast4) &&
        !debit.accountLast4.endsWith(reversal.accountLast4)
      )
        continue
      const original = row.original_amount ?? row.amount_paise
      if (row.reversed_amount + reversal.amountPaise > original) continue
      matches.push({ row, original })
    }
    if (matches.length !== 1) continue
    const { row, original } = matches[0]!
    // An earlier unmatched reversal may be visible as a review. Its event remains.
    await db.runAsync(
      `DELETE FROM transactions WHERE origin='sms' AND origin_ref=? AND confirmed_at IS NULL AND kind='unknown'`,
      event.message_id,
    )
    await db.runAsync(
      `INSERT INTO sms_reversal_links (event_id, transaction_id, amount_paise, original_amount_paise) VALUES (?, ?, ?, ?)`,
      event.message_id,
      row.id,
      reversal.amountPaise,
      original,
    )
    const remaining = original - row.reversed_amount - reversal.amountPaise
    const now = nowIso()
    await db.runAsync(
      `UPDATE transactions SET amount_paise=?, ignored_at=?, updated_at=? WHERE id=?`,
      remaining === 0 ? original : remaining,
      remaining === 0 ? now : null,
      now,
      row.id,
    )
    await db.runAsync(
      `INSERT OR IGNORE INTO sms_messages (message_id, transaction_id) VALUES (?, ?)`,
      event.message_id,
      row.id,
    )
    changed = true
  }
  return changed
}
