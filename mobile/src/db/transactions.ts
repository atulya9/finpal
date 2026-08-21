import type { ManualTransaction } from '../types'
import { isAccountType } from './accountFields'
import { ensureCategoryId } from './categories'
import { getDb } from './client'
import {
  loadLabelsForTransactions,
  replaceTransactionLabels,
} from './labels'
import { nowIso } from './util'

export type TransactionRange = {
  from: Date
  to: Date
}

type TxListRow = {
  id: string
  amount_paise: number
  direction: ManualTransaction['direction']
  note: string | null
  received_at: string
  category: string | null
  category_emoji: string | null
  account_id: string | null
  account_name: string | null
  account_institution: string | null
  account_icon_key: string | null
  account_last4: string | null
  account_type: string | null
  ignored_at: string | null
}

export async function loadTransactions(
  range?: TransactionRange,
): Promise<ManualTransaction[]> {
  const db = await getDb()
  const params: string[] = []
  let where = '1 = 1'
  if (range) {
    where += ' AND t.received_at >= ? AND t.received_at < ?'
    params.push(range.from.toISOString(), range.to.toISOString())
  }
  const rows = await db.getAllAsync<TxListRow>(
    `SELECT t.id, t.amount_paise, t.direction, t.note, t.received_at,
            c.name AS category, c.emoji AS category_emoji,
            t.account_id,
            a.name AS account_name,
            a.institution AS account_institution,
            a.icon_key AS account_icon_key,
            a.last4 AS account_last4,
            a.type AS account_type,
            t.ignored_at
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN accounts a ON a.id = t.account_id
     WHERE ${where}
     ORDER BY t.received_at DESC`,
    ...params,
  )

  const labelsByTxn = await loadLabelsForTransactions(rows.map((r) => r.id))
  return rows.map((r) => ({
    id: r.id,
    amountPaise: r.amount_paise,
    direction: r.direction,
    note: r.note ?? '',
    category: r.category ?? '',
    categoryEmoji: r.category_emoji,
    labels: labelsByTxn.get(r.id) ?? [],
    accountId: r.account_id,
    accountName: r.account_name ?? '',
    accountInstitution: r.account_institution,
    accountIconKey: r.account_icon_key,
    accountLast4: r.account_last4,
    accountType:
      r.account_type && isAccountType(r.account_type) ? r.account_type : null,
    ignored: r.ignored_at != null,
    createdAt: r.received_at,
  }))
}

export async function insertTransaction(
  row: ManualTransaction,
): Promise<void> {
  const db = await getDb()
  const now = nowIso()
  const kind = row.direction === 'debit' ? 'spend' : 'income'
  const categoryId = await ensureCategoryId(db, row.category)

  await db.runAsync(
    `INSERT INTO transactions (
       id, amount_paise, direction, kind, origin, origin_ref,
       received_at, created_at, updated_at,
       account_id, counterparty_account_id, category_id,
       merchant, note, instrument, upi_ref, account_last4,
       balance_after_paise, confidence, confirmed_at, ignored_at
     ) VALUES (
       ?, ?, ?, ?, 'manual', NULL,
       ?, ?, ?,
       ?, NULL, ?,
       NULL, ?, NULL, NULL, NULL,
       NULL, 'high', ?, NULL
     )`,
    row.id,
    row.amountPaise,
    row.direction,
    kind,
    row.createdAt,
    now,
    now,
    row.accountId,
    categoryId,
    row.note || null,
    now,
  )

  if (row.labels.length > 0) {
    await replaceTransactionLabels(db, row.id, row.labels)
  }
}

export async function updateTransaction(row: ManualTransaction): Promise<void> {
  const db = await getDb()
  const now = nowIso()
  const kind = row.direction === 'debit' ? 'spend' : 'income'
  const categoryId = await ensureCategoryId(db, row.category)
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      `UPDATE transactions
       SET amount_paise = ?,
           direction = ?,
           kind = ?,
           note = ?,
           category_id = ?,
           account_id = ?,
           received_at = ?,
           ignored_at = ?,
           updated_at = ?
       WHERE id = ?`,
      row.amountPaise,
      row.direction,
      kind,
      row.note || null,
      categoryId,
      row.accountId,
      row.createdAt,
      row.ignored ? now : null,
      now,
      row.id,
    )
    await replaceTransactionLabels(txn, row.id, row.labels)
  })
}

/** Permanent delete. Label links cascade. */
export async function deleteTransaction(id: string): Promise<void> {
  await deleteTransactions([id])
}

export async function deleteTransactions(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const id of ids) {
      await txn.runAsync('DELETE FROM transactions WHERE id = ?', id)
    }
  })
}
