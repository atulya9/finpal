import type { SQLiteDatabase } from 'expo-sqlite'
import { namesMatch, normalizeName } from '../parseEntry'
import { getDb } from './client'
import { newId, nowIso } from './util'

export type LabelRecord = {
  id: string
  name: string
}

export async function loadLabelRecords(): Promise<LabelRecord[]> {
  const db = await getDb()
  return db.getAllAsync<LabelRecord>(
    `SELECT id, name FROM labels
     ORDER BY sort_order ASC, name ASC`,
  )
}

export async function createLabel(name: string): Promise<LabelRecord[]> {
  const key = normalizeName(name)
  if (!key) return loadLabelRecords()
  const existing = await loadLabelRecords()
  if (existing.some((l) => namesMatch(l.name, key))) return existing

  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      'UPDATE labels SET sort_order = sort_order + 1, updated_at = ?',
      now,
    )
    await txn.runAsync(
      `INSERT INTO labels (id, name, sort_order, created_at, updated_at)
       VALUES (?, ?, 0, ?, ?)`,
      newId(),
      key,
      now,
      now,
    )
  })
  return loadLabelRecords()
}

/**
 * Rename a label. Merges into `to` if that name already exists
 * (repoints transaction_labels, dropping duplicate pairs).
 */
export async function updateLabel(
  from: string,
  to: string,
): Promise<LabelRecord[]> {
  const fromKey = normalizeName(from)
  const toKey = normalizeName(to)
  if (!fromKey || !toKey) return loadLabelRecords()

  const db = await getDb()
  const now = nowIso()

  await db.withExclusiveTransactionAsync(async (txn) => {
    const fromRow = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM labels WHERE name = ? COLLATE NOCASE',
      fromKey,
    )
    if (!fromRow) return

    const toRow = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM labels WHERE name = ? COLLATE NOCASE',
      toKey,
    )

    if (toRow && toRow.id !== fromRow.id) {
      await txn.runAsync(
        `DELETE FROM transaction_labels
         WHERE label_id = ?
           AND transaction_id IN (
             SELECT transaction_id FROM (
               SELECT transaction_id FROM transaction_labels WHERE label_id = ?
             )
           )`,
        fromRow.id,
        toRow.id,
      )
      await txn.runAsync(
        'UPDATE transaction_labels SET label_id = ? WHERE label_id = ?',
        toRow.id,
        fromRow.id,
      )
      await txn.runAsync('DELETE FROM labels WHERE id = ?', fromRow.id)
      return
    }

    await txn.runAsync(
      'UPDATE labels SET name = ?, updated_at = ? WHERE id = ?',
      toKey,
      now,
      fromRow.id,
    )
  })

  return loadLabelRecords()
}

export async function deleteLabel(name: string): Promise<LabelRecord[]> {
  return deleteLabels([name])
}

export async function deleteLabels(names: string[]): Promise<LabelRecord[]> {
  const remove = uniqueNames(names)
  if (remove.length === 0) return loadLabelRecords()

  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const name of remove) {
      await txn.runAsync(
        'DELETE FROM labels WHERE name = ? COLLATE NOCASE',
        name,
      )
    }
  })

  return loadLabelRecords()
}

export async function loadLabelsForTransactions(
  ids: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (ids.length === 0) return map
  const db = await getDb()
  const placeholders = ids.map(() => '?').join(', ')
  const rows = await db.getAllAsync<{ transaction_id: string; name: string }>(
    `SELECT tl.transaction_id, l.name
     FROM transaction_labels tl
     JOIN labels l ON l.id = tl.label_id
     WHERE tl.transaction_id IN (${placeholders})
     ORDER BY l.sort_order ASC, l.name ASC`,
    ...ids,
  )
  for (const row of rows) {
    const list = map.get(row.transaction_id)
    if (list) list.push(row.name)
    else map.set(row.transaction_id, [row.name])
  }
  return map
}

/** Link one catalog label. Leaves every other label on the row in place. */
export async function addTransactionLabel(
  db: SQLiteDatabase,
  transactionId: string,
  name: string,
): Promise<void> {
  const key = normalizeName(name)
  if (!key) return
  const label = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM labels WHERE name = ? COLLATE NOCASE',
    key,
  )
  if (!label) return
  await db.runAsync(
    `INSERT OR IGNORE INTO transaction_labels (transaction_id, label_id)
     VALUES (?, ?)`,
    transactionId,
    label.id,
  )
}

export async function replaceTransactionLabels(
  db: SQLiteDatabase,
  transactionId: string,
  names: string[],
): Promise<void> {
  await db.runAsync(
    'DELETE FROM transaction_labels WHERE transaction_id = ?',
    transactionId,
  )
  for (const name of uniqueNames(names)) {
    const label = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM labels WHERE name = ? COLLATE NOCASE',
      name,
    )
    if (!label) continue
    await db.runAsync(
      `INSERT OR IGNORE INTO transaction_labels (transaction_id, label_id)
       VALUES (?, ?)`,
      transactionId,
      label.id,
    )
  }
}

function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const raw of names) {
    const key = normalizeName(raw)
    if (!key) continue
    const fold = key.toLocaleLowerCase()
    if (seen.has(fold)) continue
    seen.add(fold)
    next.push(key)
  }
  return next
}
