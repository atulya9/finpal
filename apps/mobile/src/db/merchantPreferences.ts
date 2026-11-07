import type { SQLiteDatabase } from 'expo-sqlite'
import type { ManualTransaction, TxDirection, TxKind, TxPurpose } from '../types'
import { enrichmentFacts } from '../sms/enrichmentFacts'
import { readParsedEvent } from '../sms/events'
import type { MerchantPreference } from '../sms/smsRule'
import { getDb } from './client'
import { nowIso } from './util'
import { REMEMBER_FIELDS, parseRememberFields, type RememberField } from '../rememberFields'

export { REMEMBER_FIELDS, type RememberField }

type PreferenceRow = {
  id: number
  merchant_key: string
  display_name: string | null
  category_id: string | null
  kind: TxPurpose | null
  ignored: number | null
  fields_json: string | null
}

type PreferenceEvent = {
  sender: string
  body: string
  parsed_json: string | null
  parser_version?: number | null
}

/** Preferences follow the bank-text direction, not an edited purpose's direction. */
export function merchantPreferenceDirection(
  event: PreferenceEvent | null,
  fallback: TxDirection,
): TxDirection {
  return event
    ? (enrichmentFacts(
        readParsedEvent(event.parsed_json, event.sender, event.body, event.parser_version),
        event.sender,
        event.body,
      )?.direction ?? fallback)
    : fallback
}

export type MerchantPreferenceStatus = {
  merchantKey: string
  direction: TxDirection
  preference: {
    name: string | null
    category: string | null
    labels: string[]
    kind: TxKind
    ignored: boolean
    fields: RememberField[]
  } | null
  pastCount: number
}

/** Use the preference that was effective for the original bank text, including on replay. */
export async function applicableMerchantPreference(
  db: SQLiteDatabase,
  key: string | null,
  messageId: string,
  direction: TxDirection | null,
): Promise<MerchantPreference | undefined> {
  if (!key) return undefined
  const row = await db.getFirstAsync<PreferenceRow>(
    `SELECT * FROM merchant_preference_revisions
    WHERE merchant_key=? AND (direction IS NULL OR direction=?)
      AND applies_from <= (SELECT received_at FROM sms_events WHERE message_id=?)
    ORDER BY id DESC LIMIT 1`,
    key,
    direction,
    messageId,
  )
  if (!row) return undefined
  const fields = new Set(parseRememberFields(row.fields_json))
  const labels = fields.has('labels')
    ? await db.getAllAsync<{ label_id: string }>(
        'SELECT label_id FROM merchant_preference_revision_labels WHERE revision_id=? ORDER BY label_id',
        row.id,
      )
    : null
  // Only remembered fields are present; the enricher overlays exactly the keys it finds.
  return {
    key,
    ...(labels ? { labelIds: labels.map((label) => label.label_id) } : {}),
    ...(fields.has('name') ? { displayMerchant: row.display_name } : {}),
    ...(fields.has('category') ? { categoryId: row.category_id } : {}),
    ...(fields.has('kind') && row.kind ? { kind: row.kind } : {}),
    ...(fields.has('ignored') && row.ignored !== null ? { ignored: Boolean(row.ignored) } : {}),
  }
}

export async function saveMerchantPreference(
  db: SQLiteDatabase,
  key: string,
  direction: TxDirection,
  row: ManualTransaction,
  categoryId: string | null,
  labelIds: string[],
  applyToPast: boolean,
  fields: readonly RememberField[] = REMEMBER_FIELDS,
): Promise<number> {
  const now = nowIso()
  const keep = new Set(fields)
  const revision = await db.getFirstAsync<{ id: number }>(
    `INSERT INTO merchant_preference_revisions
    (merchant_key,direction,applies_from,display_name,category_id,kind,ignored,fields_json,created_at)
    VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`,
    key,
    direction,
    applyToPast ? 0 : Date.parse(now),
    keep.has('name') ? row.note || null : null,
    keep.has('category') ? categoryId : null,
    keep.has('kind') ? row.kind : null,
    keep.has('ignored') ? (row.ignored ? 1 : 0) : null,
    JSON.stringify(REMEMBER_FIELDS.filter((field) => keep.has(field))),
    now,
  )
  if (!revision) throw new Error('Could not save merchant preference')
  for (const id of keep.has('labels') ? labelIds : [])
    await db.runAsync(
      'INSERT INTO merchant_preference_revision_labels (revision_id,label_id) VALUES (?,?)',
      revision.id,
      id,
    )
  // Date scoping decides which rows are affected; invalidation never grants
  // permission to apply a future-only preference to an older message.
  await db.runAsync('UPDATE sms_enrichments SET catalogue_version=0 WHERE merchant_key=?', key)
  return revision.id
}

export async function loadMerchantPreferenceStatus(
  transactionId: string,
): Promise<MerchantPreferenceStatus | null> {
  const db = await getDb()
  const primary = await db.getFirstAsync<
    PreferenceEvent & { merchant_key: string | null; direction: TxDirection }
  >(
    `SELECT s.merchant_key,t.direction,e.sender,e.body,e.parsed_json,e.parser_version
     FROM transactions t JOIN sms_messages m ON m.transaction_id=t.id
     JOIN sms_events e ON e.message_id=m.message_id
     LEFT JOIN sms_enrichments s ON s.message_id=m.message_id
     WHERE t.id=? AND t.origin='sms'
     ORDER BY CASE WHEN t.origin_ref=m.message_id THEN 0 ELSE 1 END, e.received_at, m.message_id LIMIT 1`,
    transactionId,
  )
  if (!primary?.merchant_key) return null
  const direction = merchantPreferenceDirection(primary, primary.direction)
  const preference = await db.getFirstAsync<PreferenceRow & { category: string | null }>(
    `SELECT p.*,c.name AS category FROM merchant_preference_revisions p
     LEFT JOIN categories c ON c.id=p.category_id
     WHERE p.merchant_key=? AND (p.direction IS NULL OR p.direction=?) ORDER BY p.id DESC LIMIT 1`,
    primary.merchant_key,
    direction,
  )
  const labels = preference
    ? await db.getAllAsync<{ name: string }>(
        `SELECT l.name FROM labels l JOIN merchant_preference_revision_labels pl ON pl.label_id=l.id
     WHERE pl.revision_id=? ORDER BY l.sort_order, l.name`,
        preference.id,
      )
    : []
  const past = await db.getAllAsync<PreferenceEvent & { direction: TxDirection }>(
    `SELECT t.direction,e.sender,e.body,e.parsed_json,e.parser_version
     FROM transactions t JOIN sms_messages m ON m.transaction_id=t.id
     JOIN sms_events e ON e.message_id=m.message_id JOIN sms_enrichments s ON s.message_id=m.message_id
     WHERE t.origin='sms' AND t.id<>? AND s.merchant_key=? AND s.name_set=0 AND s.category_set=0
       AND m.message_id=COALESCE(
         (SELECT message_id FROM sms_messages WHERE transaction_id=t.id AND message_id=t.origin_ref),
         (SELECT m2.message_id FROM sms_messages m2 JOIN sms_events e2 ON e2.message_id=m2.message_id
          WHERE m2.transaction_id=t.id ORDER BY e2.received_at, m2.message_id LIMIT 1))`,
    transactionId,
    primary.merchant_key,
  )
  return {
    merchantKey: primary.merchant_key,
    direction,
    preference: preference
      ? {
          name: preference.display_name,
          category: preference.category,
          labels: labels.map((label) => label.name),
          kind: preference.kind ?? (direction === 'credit' ? 'income' : 'spend'),
          ignored: Boolean(preference.ignored),
          fields: parseRememberFields(preference.fields_json),
        }
      : null,
    pastCount: past.filter(
      (event) => merchantPreferenceDirection(event, event.direction) === direction,
    ).length,
  }
}
