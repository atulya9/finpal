import { getDb } from './client'
import { refreshSmsEnrichmentInTransaction } from './smsEnrichment'
import type { TransactionRow, TxKind } from './types'
import type { TxPurpose } from '../types'

type EnrichmentEditSnapshot = {
  message_id: string
  override_name: string | null
  name_set: number
  override_category_id: string | null
  category_set: number
  override_labels_json: string | null
  override_kind: TxPurpose | null
  override_ignored: number | null
  // Refresh needs the original projection's provenance, not the last autosave's.
  result_json: string
  applied_label: string | null
  base_kind: TxKind | null
  base_ignored_at: string | null
  manual_edit_json: string | null
}

export type TransactionEditSnapshot = {
  transaction: TransactionRow
  labelIds: string[]
  enrichments: EnrichmentEditSnapshot[]
}

export async function loadTransactionEditSnapshot(
  id: string,
): Promise<TransactionEditSnapshot | null> {
  const db = await getDb()
  let snapshot: TransactionEditSnapshot | null = null
  await db.withExclusiveTransactionAsync(async (txn) => {
    const transaction = await txn.getFirstAsync<TransactionRow>(
      'SELECT * FROM transactions WHERE id=?',
      id,
    )
    if (!transaction) return
    const labels = await txn.getAllAsync<{ label_id: string }>(
      'SELECT label_id FROM transaction_labels WHERE transaction_id=? ORDER BY label_id',
      id,
    )
    const enrichments = await txn.getAllAsync<EnrichmentEditSnapshot>(
      `SELECT s.message_id,s.override_name,s.name_set,s.override_category_id,s.category_set,
         s.override_labels_json,s.override_kind,s.override_ignored,s.result_json,s.applied_label,s.base_kind,s.base_ignored_at,s.manual_edit_json
       FROM sms_enrichments s JOIN sms_messages m ON m.message_id=s.message_id WHERE m.transaction_id=? ORDER BY s.message_id`,
      id,
    )
    snapshot = { transaction, labelIds: labels.map((label) => label.label_id), enrichments }
  })
  return snapshot
}

/**
 * Put back what the editor session changed. Only the columns `updateTransaction`
 * writes are restored, so SMS pairing or refreshes since then survive. Preference
 * revisions remembered during the session are dropped first; otherwise the refresh
 * below would re-apply them (applyToPast covers this row too).
 */
export async function restoreTransactionEditSnapshot(
  snapshot: TransactionEditSnapshot,
  options: { preferenceRevisionIds?: readonly number[] } = {},
): Promise<void> {
  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const id of options.preferenceRevisionIds ?? []) {
      const revision = await txn.getFirstAsync<{ merchant_key: string }>(
        'SELECT merchant_key FROM merchant_preference_revisions WHERE id=?',
        id,
      )
      if (!revision) continue
      await txn.runAsync('DELETE FROM merchant_preference_revision_labels WHERE revision_id=?', id)
      await txn.runAsync('DELETE FROM merchant_preference_revisions WHERE id=?', id)
      await txn.runAsync(
        'UPDATE sms_enrichments SET catalogue_version=0 WHERE merchant_key=?',
        revision.merchant_key,
      )
    }
    const row = snapshot.transaction
    // Referenced rows may have been deleted meanwhile: fall back to none, never fail the undo.
    await txn.runAsync(
      `UPDATE transactions SET amount_paise=?,direction=?,kind=?,note=?,
      category_id=(SELECT id FROM categories WHERE id=?),
      account_id=(SELECT id FROM accounts WHERE id=?),
      counterparty_account_id=(SELECT id FROM accounts WHERE id=?),
      received_at=?,ignored_at=?,confirmed_at=?,updated_at=? WHERE id=?`,
      row.amount_paise,
      row.direction,
      row.kind,
      row.note,
      row.category_id,
      row.account_id,
      row.counterparty_account_id,
      row.received_at,
      row.ignored_at,
      row.confirmed_at,
      row.updated_at,
      row.id,
    )
    await txn.runAsync('DELETE FROM transaction_labels WHERE transaction_id=?', row.id)
    for (const id of snapshot.labelIds) {
      await txn.runAsync(
        'INSERT INTO transaction_labels (transaction_id,label_id) SELECT ?,id FROM labels WHERE id=?',
        row.id,
        id,
      )
    }
    for (const state of snapshot.enrichments) {
      await txn.runAsync(
        `UPDATE sms_enrichments SET override_name=?,name_set=?,override_category_id=?,category_set=?,
        override_labels_json=?,override_kind=?,override_ignored=?,result_json=?,applied_label=?,base_kind=?,base_ignored_at=?,manual_edit_json=?,catalogue_version=0 WHERE message_id=?`,
        state.override_name,
        state.name_set,
        state.override_category_id,
        state.category_set,
        state.override_labels_json,
        state.override_kind,
        state.override_ignored,
        state.result_json,
        state.applied_label,
        state.base_kind,
        state.base_ignored_at,
        state.manual_edit_json,
        state.message_id,
      )
    }
    await refreshSmsEnrichmentInTransaction(txn)
  })
}
