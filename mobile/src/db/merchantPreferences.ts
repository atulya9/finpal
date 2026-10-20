import type { SQLiteDatabase } from 'expo-sqlite'
import type { ManualTransaction, TxDirection, TxPurpose } from '../types'
import type { MerchantPreference } from '../sms/smsRule'
import { nowIso } from './util'

type PreferenceRow = {
  id: number; merchant_key: string; display_name: string | null;
  category_id: string | null; kind: TxPurpose | null; ignored: number | null;
}

/** Use the preference that was effective for the original bank text, including on replay. */
export async function applicableMerchantPreference(
  db: SQLiteDatabase, key: string | null, messageId: string, direction: TxDirection | null,
): Promise<MerchantPreference | undefined> {
  if (!key) return undefined
  const row = await db.getFirstAsync<PreferenceRow>(`SELECT * FROM merchant_preference_revisions
    WHERE merchant_key=? AND (direction IS NULL OR direction=?)
      AND applies_from <= (SELECT received_at FROM sms_events WHERE message_id=?)
    ORDER BY id DESC LIMIT 1`, key, direction, messageId)
  if (!row) return undefined
  const labels = await db.getAllAsync<{ label_id: string }>('SELECT label_id FROM merchant_preference_revision_labels WHERE revision_id=? ORDER BY label_id', row.id)
  return {
    key, labelIds: labels.map(label => label.label_id),
    displayMerchant: row.display_name,
    categoryId: row.category_id,
    ...(row.kind ? { kind: row.kind } : {}),
    ...(row.ignored !== null ? { ignored: Boolean(row.ignored) } : {}),
  }
}

export async function saveMerchantPreference(
  db: SQLiteDatabase, key: string, direction: TxDirection, row: ManualTransaction,
  categoryId: string | null, labelIds: string[], applyToPast: boolean,
): Promise<void> {
  const now = nowIso()
  const revision = await db.getFirstAsync<{ id: number }>(`INSERT INTO merchant_preference_revisions
    (merchant_key,direction,applies_from,display_name,category_id,kind,ignored,created_at)
    VALUES (?,?,?,?,?,?,?,?) RETURNING id`,
  key, direction, applyToPast ? 0 : Date.parse(now), row.note || null, categoryId, row.kind, row.ignored ? 1 : 0, now)
  if (!revision) throw new Error('Could not save merchant preference')
  for (const id of labelIds) await db.runAsync('INSERT INTO merchant_preference_revision_labels (revision_id,label_id) VALUES (?,?)', revision.id, id)
  // Date scoping decides which rows are affected; invalidation never grants
  // permission to apply a future-only preference to an older message.
  await db.runAsync('UPDATE sms_enrichments SET catalogue_version=0 WHERE merchant_key=?', key)
}
