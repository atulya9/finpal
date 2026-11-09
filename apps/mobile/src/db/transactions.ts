import type { SQLiteDatabase } from 'expo-sqlite'
import { buildFilterSql, type Filter } from '../filter'
import { calendarYearsFromTimestamps, monthKey } from '../monthSummary'
import type { ManualTransaction } from '../types'
import {
  accountChangedByPerson,
  classificationForPurpose,
  kindForPurpose,
  purposeOf,
} from '../txnKind'
import { isAccountType } from './accountFields'
import { ensureCategoryId } from './categories'
import { getDb } from './client'
import { loadLabelsForTransactions, replaceTransactionLabels } from './labels'
import { recordManualEdit } from './manualEdits'
import type { AccountType, TxInstrument, TxKind } from './types'
import { nowIso } from './util'
import {
  loadTransactionEnrichments,
  refreshSmsEnrichmentInTransaction,
  rememberTransactionEdits,
  type SaveEnrichmentOptions,
} from './smsEnrichment'

export type TransactionRange = {
  from: Date
  to: Date
}

type TxListRow = {
  id: string
  amount_paise: number
  direction: ManualTransaction['direction']
  kind: string
  note: string | null
  merchant: string | null
  instrument: string | null
  received_at: string
  origin: string
  origin_ref: string | null
  category_id: string | null
  category: string | null
  category_emoji: string | null
  account_id: string | null
  account_name: string | null
  account_institution: string | null
  account_icon_key: string | null
  account_last4: string | null
  account_type: string | null
  counterparty_account_id: string | null
  counterparty_name: string | null
  counterparty_institution: string | null
  counterparty_icon_key: string | null
  counterparty_last4: string | null
  counterparty_type: string | null
  ignored_at: string | null
  confirmed_at: string | null
}

const TX_KINDS: readonly TxKind[] = ['spend', 'income', 'transfer', 'unknown']

function parseKind(value: string, direction: ManualTransaction['direction']): TxKind {
  if (value === 'invest') return 'transfer'
  if ((TX_KINDS as readonly string[]).includes(value)) return value as TxKind
  return direction === 'credit' ? 'income' : 'spend'
}

function parseAccountType(value: string | null): AccountType | null {
  return value && isAccountType(value) ? value : null
}

function parseInstrument(value: string | null): TxInstrument | null {
  if (
    value === 'upi' ||
    value === 'card' ||
    value === 'neft' ||
    value === 'imps' ||
    value === 'cash' ||
    value === 'other'
  ) {
    return value
  }
  return null
}

/**
 * Local calendar years that have at least one row, newest first.
 * `received_at` is stored as UTC, so the year is read in JS, not from the
 * UTC prefix of the timestamp.
 */
export async function loadTransactionYears(): Promise<number[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<{ received_at: string }>(
    `SELECT received_at
     FROM transactions
     WHERE received_at IS NOT NULL`,
  )
  return calendarYearsFromTimestamps(rows.map((row) => row.received_at))
}

/**
 * Local `YYYY-MM` of the newest transaction, or null when the ledger is empty.
 * `received_at` is UTC, so the month is read in JS like `loadTransactionYears`.
 */
export async function latestTransactionMonth(): Promise<string | null> {
  const db = await getDb()
  const row = await db.getFirstAsync<{ received_at: string | null }>(
    'SELECT MAX(received_at) AS received_at FROM transactions',
  )
  if (!row?.received_at) return null
  const at = new Date(row.received_at)
  return Number.isNaN(at.getTime()) ? null : monthKey(at)
}

async function queryTransactions(
  where: string,
  params: (string | number)[],
): Promise<ManualTransaction[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<TxListRow>(
    `SELECT t.id, t.amount_paise, t.direction, t.kind, t.note, t.merchant, t.instrument, t.received_at,
            t.origin, t.origin_ref,
            t.category_id,
            c.name AS category, c.emoji AS category_emoji,
            t.account_id,
            a.name AS account_name,
            a.institution AS account_institution,
            a.icon_key AS account_icon_key,
            COALESCE(a.last4, t.account_last4) AS account_last4,
            a.type AS account_type,
            t.counterparty_account_id,
            cp.name AS counterparty_name,
            cp.institution AS counterparty_institution,
            cp.icon_key AS counterparty_icon_key,
            cp.last4 AS counterparty_last4,
            cp.type AS counterparty_type,
            t.ignored_at,
            t.confirmed_at
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN accounts a ON a.id = t.account_id
     LEFT JOIN accounts cp ON cp.id = t.counterparty_account_id
     WHERE ${where}
     ORDER BY t.received_at DESC`,
    ...params,
  )

  const ids = rows.map((r) => r.id)
  const labelsByTxn = await loadLabelsForTransactions(ids)
  const enrichments = await loadTransactionEnrichments(db, ids)
  const textRows =
    ids.length === 0
      ? []
      : await db.getAllAsync<{
          transaction_id: string
          sender: string
          body: string
        }>(
          `SELECT m.transaction_id, e.sender, e.body
     FROM sms_messages m
     JOIN sms_events e ON e.message_id = m.message_id
     WHERE m.transaction_id IN (${ids.map(() => '?').join(',')})
     ORDER BY e.received_at, m.message_id`,
          ...ids,
        )
  const textsByTxn = new Map<string, { sender: string; body: string }[]>()
  for (const text of textRows) {
    const list = textsByTxn.get(text.transaction_id)
    const leg = { sender: text.sender, body: text.body }
    if (list) list.push(leg)
    else textsByTxn.set(text.transaction_id, [leg])
  }
  return rows.map((r) => {
    const labels = labelsByTxn.get(r.id) ?? []
    return {
      id: r.id,
      amountPaise: r.amount_paise,
      direction: r.direction,
      kind: parseKind(r.kind, r.direction),
      note: r.note ?? '',
      merchant: r.merchant,
      instrument: parseInstrument(r.instrument),
      enrichment: enrichments.get(r.id),
      category: r.category ?? '',
      categoryId: r.category_id,
      categoryEmoji: r.category_emoji,
      labels: labels.map((label) => label.name),
      labelIds: labels.map((label) => label.id),
      accountId: r.account_id,
      accountName: r.account_name ?? '',
      accountInstitution: r.account_institution,
      accountIconKey: r.account_icon_key,
      accountLast4: r.account_last4,
      accountType: parseAccountType(r.account_type),
      counterpartyAccountId: r.counterparty_account_id,
      counterpartyAccountName: r.counterparty_name ?? '',
      counterpartyAccountInstitution: r.counterparty_institution,
      counterpartyAccountIconKey: r.counterparty_icon_key,
      counterpartyAccountLast4: r.counterparty_last4,
      counterpartyAccountType: parseAccountType(r.counterparty_type),
      ignored: r.ignored_at != null,
      confirmed: r.confirmed_at != null,
      smsTexts: textsByTxn.get(r.id) ?? [],
      originRef: r.origin === 'sms' && r.origin_ref ? `sms:${r.origin_ref}` : `tx:${r.id}`,
      createdAt: r.received_at,
    }
  })
}

export async function loadTransactions(range?: TransactionRange): Promise<ManualTransaction[]> {
  const params: (string | number)[] = []
  let where = '1 = 1'
  if (range) {
    where += ' AND t.received_at >= ? AND t.received_at < ?'
    params.push(range.from.toISOString(), range.to.toISOString())
  }
  return queryTransactions(where, params)
}

/**
 * Rows in a range that could belong to a recurring series: SMS rows with one of the
 * merchant keys, rows whose note is one of the names (trimmed, ASCII case-insensitive),
 * or rows referenced by a link (`sms:<message id>` / `tx:<id>`). The matcher decides.
 */
export async function loadRecurringCandidates(
  range: TransactionRange,
  merchantKeys: readonly string[],
  names: readonly string[],
  refs: readonly string[],
): Promise<ManualTransaction[]> {
  const ors: string[] = []
  const params: (string | number)[] = [range.from.toISOString(), range.to.toISOString()]
  const list = (n: number) => Array.from({ length: n }, () => '?').join(',')
  if (merchantKeys.length) {
    ors.push(`t.id IN (SELECT m.transaction_id FROM sms_messages m
      JOIN sms_enrichments s ON s.message_id = m.message_id
      WHERE s.merchant_key IN (${list(merchantKeys.length)}))`)
    params.push(...merchantKeys)
  }
  // SQLite folds case for ASCII only and keeps inner spaces, so this is loose: a word-by-word
  // LIKE, as typed and lowercased. The caller matches notes exactly (rowMatchesSeries).
  for (const name of names) {
    const words = name.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) continue
    const escape = (word: string) => word.replace(/[\\%_]/g, (c) => `\\${c}`)
    const pattern = (list: string[]) => `%${list.map(escape).join('%')}%`
    ors.push(`t.note LIKE ? ESCAPE '\\'`, `t.note LIKE ? ESCAPE '\\'`)
    params.push(pattern(words), pattern(words.map((word) => word.toLocaleLowerCase())))
  }
  const smsRefs = refs.filter((ref) => ref.startsWith('sms:')).map((ref) => ref.slice(4))
  const txRefs = refs.filter((ref) => ref.startsWith('tx:')).map((ref) => ref.slice(3))
  if (smsRefs.length) {
    ors.push(`(t.origin = 'sms' AND t.origin_ref IN (${list(smsRefs.length)}))`)
    params.push(...smsRefs)
  }
  if (txRefs.length) {
    ors.push(`t.id IN (${list(txRefs.length)})`)
    params.push(...txRefs)
  }
  if (ors.length === 0) return []
  return queryTransactions(
    `t.received_at >= ? AND t.received_at < ? AND (${ors.join(' OR ')})`,
    params,
  )
}

/** Rows matching a ledger filter. The query alias is `t`, same as loadTransactions. */
export async function loadTransactionsMatching(
  filter: Filter,
  now = new Date(),
): Promise<ManualTransaction[]> {
  const built = buildFilterSql(filter, now)
  return queryTransactions(built.where, built.params)
}

export async function loadTransactionById(id: string): Promise<ManualTransaction | null> {
  const rows = await queryTransactions('t.id = ?', [id])
  return rows[0] ?? null
}

export async function countTransactions(): Promise<number> {
  const db = await getDb()
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions')
  return row?.n ?? 0
}

export async function insertTransaction(row: ManualTransaction): Promise<void> {
  const db = await getDb()
  const now = nowIso()
  const kind = kindForPurpose(purposeOf(row))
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
       ?, ?, ?,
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
    row.counterpartyAccountId,
    categoryId,
    row.note || null,
    now,
  )

  if (row.labels.length > 0) {
    await replaceTransactionLabels(db, row.id, row.labels)
  }
}

export async function updateTransaction(
  row: ManualTransaction,
  options: SaveEnrichmentOptions = {},
): Promise<{ preferenceRevisionId: number | null }> {
  const db = await getDb()
  let result: { preferenceRevisionId: number | null } = { preferenceRevisionId: null }
  await db.withExclusiveTransactionAsync(async (txn) => {
    await refreshSmsEnrichmentInTransaction(txn)
    result = await writeTransactionEdit(txn, row, options, nowIso())
    await refreshSmsEnrichmentInTransaction(txn)
  })
  return result
}

/** One row's save, inside the caller's transaction. The caller refreshes enrichment around it. */
async function writeTransactionEdit(
  txn: SQLiteDatabase,
  row: ManualTransaction,
  options: SaveEnrichmentOptions,
  now: string,
): Promise<{ preferenceRevisionId: number | null }> {
  const kind = kindForPurpose(purposeOf(row))
  let result: { preferenceRevisionId: number | null } = { preferenceRevisionId: null }
  const categoryId = await ensureCategoryId(txn, row.category)
  const before = await txn.getFirstAsync<{
    note: string | null
    category_id: string | null
    kind: TxKind
    direction: ManualTransaction['direction']
    account_id: string | null
    counterparty_account_id: string | null
    account_last4: string | null
    counterparty_last4: string | null
    received_at: string
    amount_paise: number
  }>(
    `SELECT note, category_id, kind, direction, account_id, counterparty_account_id,
            account_last4, counterparty_last4, received_at, amount_paise
     FROM transactions WHERE id=?`,
    row.id,
  )
  const beforeSides = before
    ? {
        kind: before.kind,
        direction: before.direction,
        accountId: before.account_id,
        counterpartyAccountId: before.counterparty_account_id,
        accountLast4: before.account_last4,
        counterpartyLast4: before.counterparty_last4,
      }
    : null
  const accountEdited =
    !!beforeSides &&
    accountChangedByPerson(beforeSides, {
      kind,
      direction: row.direction,
      accountId: row.accountId,
      counterpartyAccountId: row.counterpartyAccountId,
    })
  // What the purpose change alone gives, so only a side the person picked is pinned.
  const expected = beforeSides
    ? classificationForPurpose(beforeSides, purposeOf({ kind, direction: row.direction }))
    : undefined
  const labels = await txn.getAllAsync<{ name: string }>(
    'SELECT l.name FROM labels l JOIN transaction_labels tl ON tl.label_id=l.id WHERE tl.transaction_id=?',
    row.id,
  )
  if (before)
    result = await rememberTransactionEdits(
      txn,
      { ...before, labels: labels.map((label) => label.name) },
      { ...row, kind },
      categoryId,
      options,
      accountEdited || before.kind !== kind
        ? {
            accountId: row.accountId,
            counterpartyAccountId: row.counterpartyAccountId,
            // A purpose change alone can swap sides; a manual account follows to its new side.
            onlyIfManual: !accountEdited,
            ...(expected
              ? {
                  expected: {
                    accountId: expected.accountId,
                    counterpartyAccountId: expected.counterpartyAccountId,
                  },
                }
              : {}),
          }
        : undefined,
    )
  await txn.runAsync(
    `UPDATE transactions
     SET amount_paise = ?,
         direction = ?,
         kind = ?,
         note = ?,
         category_id = ?,
         account_id = ?,
         counterparty_account_id = ?,
         received_at = ?,
         ignored_at = ?,
         confirmed_at = ?,
         updated_at = ?
     WHERE id = ?`,
    row.amountPaise,
    row.direction,
    kind,
    row.note || null,
    categoryId,
    row.accountId,
    row.counterpartyAccountId,
    row.createdAt,
    row.ignored ? now : null,
    now,
    now,
    row.id,
  )
  await replaceTransactionLabels(txn, row.id, row.labels)
  await recordManualEdit(txn, row.id, before, { confirmed: true })
  return result
}

/**
 * Ignore or unignore these rows. Does not remember a merchant or write a rule.
 * A review row keeps `confirmed_at` null: it leaves the review queue because it
 * is ignored, and returns there if unignored. The per-text `override_ignored`
 * pin stops a later enrichment refresh from undoing the choice.
 */
export async function setTransactionsIgnored(ids: string[], ignored: boolean): Promise<void> {
  if (ids.length === 0) return
  const db = await getDb()
  const now = nowIso()
  const marks = ids.map(() => '?').join(',')
  await db.withExclusiveTransactionAsync(async (txn) => {
    if (ignored) {
      await txn.runAsync(
        `UPDATE transactions
         SET ignored_at = COALESCE(ignored_at, ?),
             updated_at = CASE WHEN ignored_at IS NULL THEN ? ELSE updated_at END
         WHERE id IN (${marks})`,
        now,
        now,
        ...ids,
      )
    } else {
      await txn.runAsync(
        `UPDATE transactions
         SET ignored_at = NULL,
             updated_at = CASE WHEN ignored_at IS NOT NULL THEN ? ELSE updated_at END
         WHERE id IN (${marks})`,
        now,
        ...ids,
      )
    }
    await txn.runAsync(
      `UPDATE sms_enrichments
       SET override_ignored = ?,
           updated_at = ?
       WHERE message_id IN (
         SELECT message_id FROM sms_messages WHERE transaction_id IN (${marks})
       )`,
      ignored ? 1 : 0,
      now,
      ...ids,
    )
    for (const id of ids) await recordManualEdit(txn, id, null, { confirmed: false })
  })
}

/**
 * Confirm these review rows the way the editor's Confirm button does: each row is
 * saved as it stands with its selections pinned, so a later enrichment refresh
 * cannot rewrite its kind, name, category or labels. Does not remember a merchant
 * or write a rule. Rows that are ignored or already confirmed are skipped.
 * Returns the ids actually confirmed.
 */
export async function setTransactionsConfirmed(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return []
  const db = await getDb()
  const marks = ids.map(() => '?').join(',')
  const rows = await queryTransactions(
    `t.id IN (${marks}) AND t.confirmed_at IS NULL AND t.ignored_at IS NULL`,
    ids,
  )
  if (rows.length === 0) return []
  const now = nowIso()
  const confirmed: string[] = []
  await db.withExclusiveTransactionAsync(async (txn) => {
    await refreshSmsEnrichmentInTransaction(txn)
    for (const row of rows) {
      // Another writer may have settled the row since it was read.
      const state = await txn.getFirstAsync<{ id: string }>(
        'SELECT id FROM transactions WHERE id = ? AND confirmed_at IS NULL AND ignored_at IS NULL',
        row.id,
      )
      if (!state) continue
      await writeTransactionEdit(txn, row, { pinSelections: true }, now)
      confirmed.push(row.id)
    }
    await refreshSmsEnrichmentInTransaction(txn)
  })
  return confirmed
}

/**
 * Permanent delete. Label links cascade. The texts an SMS row came from are
 * marked deleted, so an inbox reload does not book them again.
 */
export async function deleteTransaction(id: string): Promise<void> {
  await deleteTransactions([id])
}

export async function deleteTransactions(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    const now = nowIso()
    for (const id of ids) {
      await txn.runAsync(
        `UPDATE sms_events SET deleted_at = COALESCE(deleted_at, ?)
         WHERE message_id IN (SELECT message_id FROM sms_messages WHERE transaction_id = ?)`,
        now,
        id,
      )
      await txn.runAsync('DELETE FROM transactions WHERE id = ?', id)
    }
  })
}

/** When the newest text still waiting for review arrived, or null when none wait. */
export async function latestReviewAt(): Promise<string | null> {
  const db = await getDb()
  const row = await db.getFirstAsync<{ received_at: string }>(
    `SELECT received_at FROM transactions
     WHERE confirmed_at IS NULL AND ignored_at IS NULL
     ORDER BY received_at DESC LIMIT 1`,
  )
  return row?.received_at ?? null
}
