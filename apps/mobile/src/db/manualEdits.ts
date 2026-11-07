import type { SQLiteDatabase } from 'expo-sqlite'
import { readParsedEvent } from '../sms/events'
import { newId, nowIso } from './util'

/**
 * What a person changed on an SMS row, kept on its primary text so an SMS reload
 * can put it back. Name, category, labels, type, ignored and account have their
 * own overrides on `sms_enrichments`; this covers the rest.
 *
 * `row` is the whole row at the last edit. It only matters when the parser or a
 * rule no longer books the text, so the edited row can stand on its own.
 */
export type ManualEdit = {
  receivedAt?: string
  amountPaise?: number
  /** Set once the person saved or confirmed the row, so a review stays settled. */
  confirmedAt?: string
  /** What had been refunded when the amount was typed. Later refunds still come off it. */
  reversedAtPin?: number
  /** Every text on the row, so a leg that still books carries the edit if this one stops. */
  legs?: string[]
  row: ManualEditRow
}

type ManualEditRow = {
  amount_paise: number
  direction: string
  kind: string
  received_at: string
  account_id: string | null
  counterparty_account_id: string | null
  category_id: string | null
  merchant: string | null
  note: string | null
  instrument: string | null
  account_last4: string | null
  counterparty_last4: string | null
  balance_after_paise: number | null
  confidence: string
  confirmed_at: string | null
  ignored_at: string | null
  labelIds: string[]
}

/** Follows a merge. A deleted account stays as a tombstone and resolves to nothing. */
const LIVE_ACCOUNT_SQL = `SELECT COALESCE(merged_into_id, id) FROM accounts
  WHERE id = ? AND (archived_at IS NULL OR merged_into_id IS NOT NULL)`

function readManualEdit(raw: string | null | undefined): ManualEdit | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const edit = value as ManualEdit
    return edit.row && typeof edit.row === 'object' ? edit : null
  } catch {
    return null
  }
}

function sameInstant(a: string, b: string): boolean {
  const left = Date.parse(a)
  const right = Date.parse(b)
  return Number.isFinite(left) && Number.isFinite(right) ? left === right : a === b
}

async function primaryMessage(db: SQLiteDatabase, transactionId: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ message_id: string }>(
    `SELECT m.message_id FROM sms_messages m
     JOIN transactions t ON t.id = m.transaction_id
     JOIN sms_events e ON e.message_id = m.message_id
     WHERE m.transaction_id = ?
     ORDER BY CASE WHEN t.origin_ref = m.message_id THEN 0 ELSE 1 END, e.received_at, m.message_id
     LIMIT 1`,
    transactionId,
  )
  return row?.message_id ?? null
}

async function snapshotRow(
  db: SQLiteDatabase,
  transactionId: string,
): Promise<ManualEditRow | null> {
  const row = await db.getFirstAsync<Omit<ManualEditRow, 'labelIds'>>(
    `SELECT amount_paise, direction, kind, received_at, account_id, counterparty_account_id,
            category_id, merchant, note, instrument, account_last4, counterparty_last4,
            balance_after_paise, confidence, confirmed_at, ignored_at
     FROM transactions WHERE id = ?`,
    transactionId,
  )
  if (!row) return null
  const labels = await db.getAllAsync<{ label_id: string }>(
    'SELECT label_id FROM transaction_labels WHERE transaction_id = ? ORDER BY label_id',
    transactionId,
  )
  return { ...row, labelIds: labels.map((label) => label.label_id) }
}

async function writeManualEdit(db: SQLiteDatabase, messageId: string, edit: ManualEdit) {
  const now = nowIso()
  await db.runAsync(
    `INSERT INTO sms_enrichments (message_id, manual_edit_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET manual_edit_json = excluded.manual_edit_json,
       updated_at = excluded.updated_at`,
    messageId,
    JSON.stringify(edit),
    now,
  )
}

async function legsOf(db: SQLiteDatabase, transactionId: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ message_id: string }>(
    'SELECT message_id FROM sms_messages WHERE transaction_id = ? ORDER BY message_id',
    transactionId,
  )
  return rows.map((row) => row.message_id)
}

async function reversedSum(db: SQLiteDatabase, transactionId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number | null }>(
    'SELECT SUM(amount_paise) AS n FROM sms_reversal_links WHERE transaction_id = ?',
    transactionId,
  )
  return Number(row?.n ?? 0)
}

/**
 * Call after the row is written. `before` is the row as it stood, so only a field
 * the person changed is pinned: an untouched date keeps following the text.
 */
export async function recordManualEdit(
  db: SQLiteDatabase,
  transactionId: string,
  before: { received_at: string; amount_paise: number } | null,
  options: { confirmed: boolean },
): Promise<void> {
  const messageId = await primaryMessage(db, transactionId)
  if (!messageId) return
  const row = await snapshotRow(db, transactionId)
  if (!row) return
  const legs = await legsOf(db, transactionId)
  // The primary leg can change. One text holds the edit, or a reload would apply a stale copy.
  let previous: ManualEdit | null = null
  for (const leg of [messageId, ...legs.filter((id) => id !== messageId)]) {
    const state = await db.getFirstAsync<{ manual_edit_json: string | null }>(
      'SELECT manual_edit_json FROM sms_enrichments WHERE message_id = ?',
      leg,
    )
    previous = previous ?? readManualEdit(state?.manual_edit_json)
    if (leg !== messageId) {
      await db.runAsync(
        'UPDATE sms_enrichments SET manual_edit_json = NULL WHERE message_id = ?',
        leg,
      )
    }
  }
  const edit: ManualEdit = { ...previous, legs, row }
  if (before && !sameInstant(before.received_at, row.received_at)) edit.receivedAt = row.received_at
  else if (previous?.receivedAt !== undefined) edit.receivedAt = row.received_at
  if (before && before.amount_paise !== row.amount_paise) {
    edit.amountPaise = row.amount_paise
    edit.reversedAtPin = await reversedSum(db, transactionId)
  }
  if (options.confirmed && row.confirmed_at) edit.confirmedAt = row.confirmed_at
  await writeManualEdit(db, messageId, edit)
}

async function rebookEditedRow(db: SQLiteDatabase, messageId: string, edit: ManualEdit) {
  const { row } = edit
  const id = newId()
  const now = nowIso()
  // The reference stays off: another row may hold it, and this text no longer books.
  await db.runAsync(
    `INSERT INTO transactions (
       id, amount_paise, direction, kind, origin, origin_ref,
       received_at, created_at, updated_at,
       account_id, counterparty_account_id, category_id,
       merchant, note, instrument, upi_ref, account_last4, counterparty_last4,
       balance_after_paise, confidence, confirmed_at, ignored_at
     ) VALUES (
       ?, ?, ?, ?, 'sms', ?,
       ?, ?, ?,
       (${LIVE_ACCOUNT_SQL}),
       (${LIVE_ACCOUNT_SQL}),
       COALESCE((SELECT id FROM categories WHERE id = ?),
         (SELECT override_category_id FROM sms_enrichments WHERE message_id = ?)),
       ?, ?, ?, NULL, ?, ?,
       ?, ?, ?, ?
     )`,
    id,
    row.amount_paise,
    row.direction,
    row.kind,
    messageId,
    row.received_at,
    now,
    now,
    row.account_id,
    row.counterparty_account_id,
    row.category_id,
    messageId,
    row.merchant,
    row.note,
    row.instrument,
    row.account_last4,
    row.counterparty_last4,
    row.balance_after_paise,
    row.confidence,
    row.confirmed_at,
    row.ignored_at,
  )
  await db.runAsync(
    'INSERT INTO sms_messages (message_id, transaction_id) VALUES (?, ?)',
    messageId,
    id,
  )
  for (const labelId of row.labelIds ?? []) {
    await db.runAsync(
      'INSERT INTO transaction_labels (transaction_id, label_id) SELECT ?, id FROM labels WHERE id = ?',
      id,
      labelId,
    )
  }
}

/**
 * The last step of an SMS rebuild. Puts back what a person changed and rebooks an
 * edited row whose text no longer books. A row the person deleted stays deleted.
 */
export async function applyManualEdits(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ message_id: string; manual_edit_json: string }>(
    `SELECT s.message_id, s.manual_edit_json FROM sms_enrichments s
     JOIN sms_events e ON e.message_id = s.message_id
     WHERE s.manual_edit_json IS NOT NULL AND e.deleted_at IS NULL
     ORDER BY e.received_at, s.message_id`,
  )
  for (const item of rows) {
    const edit = readManualEdit(item.manual_edit_json)
    if (!edit) continue
    const legs = [item.message_id, ...(edit.legs ?? []).filter((id) => id !== item.message_id)]
    let booked: { id: string; confirmed_at: string | null; amount_paise: number } | null = null
    for (const leg of legs) {
      booked = await db.getFirstAsync(
        `SELECT t.id, t.confirmed_at, t.amount_paise FROM sms_messages m
         JOIN transactions t ON t.id = m.transaction_id WHERE m.message_id = ?`,
        leg,
      )
      if (booked) break
    }
    if (!booked) {
      const taken = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM transactions WHERE origin_ref = ?',
        item.message_id,
      )
      if (!taken) await rebookEditedRow(db, item.message_id, edit)
      continue
    }
    if (edit.receivedAt !== undefined) {
      await db.runAsync(
        'UPDATE transactions SET received_at = ? WHERE id = ?',
        edit.receivedAt,
        booked.id,
      )
    }
    if (edit.amountPaise !== undefined) {
      const reversed = await reversedSum(db, booked.id)
      const remaining = edit.amountPaise - (reversed - (edit.reversedAtPin ?? 0))
      // Fully refunded rows keep their amount and stay ignored, as a reversal leaves them.
      await db.runAsync(
        `UPDATE transactions SET amount_paise = ?,
           ignored_at = CASE WHEN ? THEN COALESCE(ignored_at, ?) ELSE ignored_at END
         WHERE id = ?`,
        remaining > 0 ? remaining : edit.amountPaise,
        remaining > 0 ? 0 : 1,
        nowIso(),
        booked.id,
      )
      // The next live reversal works from this gross, not the text's own figure.
      await db.runAsync(
        'UPDATE sms_reversal_links SET original_amount_paise = ? WHERE transaction_id = ?',
        Math.max(remaining, 0) + reversed,
        booked.id,
      )
    }
    if (edit.confirmedAt !== undefined && !booked.confirmed_at) {
      // A review is rebooked as unknown; the saved row says what the person settled on.
      // Merges retarget the live values, so a value already on the row wins over the copy.
      await db.runAsync(
        `UPDATE transactions SET confirmed_at = ?, kind = ?, direction = ?, note = COALESCE(note, ?),
           confidence = ?,
           category_id = COALESCE(category_id, (SELECT id FROM categories WHERE id = ?)),
           account_id = COALESCE(account_id,
             (${LIVE_ACCOUNT_SQL})),
           counterparty_account_id = COALESCE(counterparty_account_id,
             (${LIVE_ACCOUNT_SQL}))
         WHERE id = ?`,
        edit.confirmedAt,
        edit.row.kind,
        edit.row.direction,
        edit.row.note,
        edit.row.confidence,
        edit.row.category_id,
        edit.row.account_id,
        edit.row.counterparty_account_id,
        booked.id,
      )
    }
  }
}

/**
 * v28 backfill: edits made before this version. A date that matches none of the
 * row's texts, or an amount that differs from a lone unreversed text, was typed
 * by a person. Edits an earlier reload already wiped cannot be recovered.
 */
export async function backfillManualEdits(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{
    id: string
    message_id: string
    received_at: string
    amount_paise: number
    confirmed_at: string | null
    override_kind: string | null
    parsed_json: string | null
    parser_version: number | null
    sender: string
    body: string
    has_enrichment: number
  }>(
    `SELECT t.id, m.message_id, t.received_at, t.amount_paise, t.confirmed_at, s.override_kind, e.parsed_json,
       e.parser_version, e.sender, e.body,
       s.message_id IS NOT NULL AS has_enrichment
     FROM transactions t JOIN sms_messages m ON m.transaction_id = t.id
     JOIN sms_events e ON e.message_id = m.message_id
     LEFT JOIN sms_enrichments s ON s.message_id = m.message_id
     WHERE t.origin = 'sms' AND m.message_id = COALESCE(
       (SELECT message_id FROM sms_messages WHERE transaction_id = t.id AND message_id = t.origin_ref),
       (SELECT m2.message_id FROM sms_messages m2 JOIN sms_events e2 ON e2.message_id = m2.message_id
        WHERE m2.transaction_id = t.id ORDER BY e2.received_at, m2.message_id LIMIT 1))`,
  )
  for (const item of rows) {
    const legs = await db.getAllAsync<{ received_at: number }>(
      `SELECT e.received_at FROM sms_messages m JOIN sms_events e ON e.message_id = m.message_id
       WHERE m.transaction_id = ?`,
      item.id,
    )
    const at = Date.parse(item.received_at)
    const dateEdited = legs.length > 0 && !legs.some((leg) => Number(leg.received_at) === at)
    let amountEdited = false
    if (item.override_kind !== null && legs.length === 1) {
      const reversal = await db.getFirstAsync<{ event_id: string }>(
        'SELECT event_id FROM sms_reversal_links WHERE transaction_id = ? LIMIT 1',
        item.id,
      )
      const parsed = readParsedEvent(item.parsed_json, item.sender, item.body, item.parser_version)
      // A review with no amount in its text books as zero.
      const booked = parsed.outcome === 'ignore' ? null : (parsed.amountPaise ?? 0)
      amountEdited = !reversal && booked !== null && booked !== item.amount_paise
    }
    // Every editor save refreshes enrichment first, so an edited row has this row.
    if (!item.has_enrichment || item.override_kind === null) continue
    const row = await snapshotRow(db, item.id)
    if (!row) continue
    const edit: ManualEdit = { row, legs: await legsOf(db, item.id) }
    if (dateEdited) edit.receivedAt = item.received_at
    if (amountEdited) {
      edit.amountPaise = item.amount_paise
      edit.reversedAtPin = 0
    }
    if (item.override_kind !== null && item.confirmed_at) edit.confirmedAt = item.confirmed_at
    await writeManualEdit(db, item.message_id, edit)
  }
}
