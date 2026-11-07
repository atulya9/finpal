import type { SQLiteDatabase } from 'expo-sqlite'
import { namesMatch, normalizeName } from '../parseEntry'
import { getDb } from './client'
import { retargetStoredFilters } from './storedFilters'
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

/** Reorder labels, keeping omitted ones in their existing order. */
export async function setLabelOrder(ids: string[]): Promise<void> {
  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getAllAsync<{ id: string }>(
      'SELECT id FROM labels ORDER BY sort_order ASC, name ASC',
    )
    const known = new Set(existing.map((r) => r.id))
    const next = [...new Set([...ids.filter((id) => known.has(id)), ...known])]
    for (const [i, id] of next.entries()) {
      await txn.runAsync(
        'UPDATE labels SET sort_order = ?, updated_at = ? WHERE id = ?',
        i,
        now,
        id,
      )
    }
  })
}

export async function createLabel(name: string): Promise<LabelRecord[]> {
  const key = normalizeName(name)
  if (!key) return loadLabelRecords()
  const existing = await loadLabelRecords()
  if (existing.some((l) => namesMatch(l.name, key))) return existing

  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('UPDATE labels SET sort_order = sort_order + 1, updated_at = ?', now)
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

/** Ensure a rule label inside the caller's existing transaction. */
export async function ensureLabel(db: SQLiteDatabase, name: string): Promise<void> {
  const key = normalizeName(name)
  if (!key) return
  const found = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM labels WHERE name = ? COLLATE NOCASE',
    key,
  )
  if (found) return
  const now = nowIso()
  await db.runAsync('UPDATE labels SET sort_order = sort_order + 1, updated_at = ?', now)
  await db.runAsync(
    'INSERT INTO labels (id, name, sort_order, created_at, updated_at) VALUES (?, ?, 0, ?, ?)',
    newId(),
    key,
    now,
    now,
  )
}

/**
 * Rename a label. Merges into `to` if that name already exists
 * (repoints transaction_labels, dropping duplicate pairs).
 */
export async function updateLabel(from: string, to: string): Promise<LabelRecord[]> {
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
      await retargetStoredFilters(txn, 'label', fromRow.id, toRow.id)
      await retargetRuleLabels(txn, fromKey, toKey)
      await txn.runAsync(
        `INSERT OR IGNORE INTO merchant_preference_revision_labels (revision_id,label_id)
        SELECT revision_id,? FROM merchant_preference_revision_labels WHERE label_id=?`,
        toRow.id,
        fromRow.id,
      )
      await txn.runAsync(
        'DELETE FROM merchant_preference_revision_labels WHERE label_id=?',
        fromRow.id,
      )
      await remapEnrichmentLabels(txn, fromRow.id, toRow.id, fromKey, toKey)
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

    if (!namesMatch(fromKey, toKey)) await retargetRuleLabels(txn, fromKey, toKey)
    await txn.runAsync(
      'UPDATE labels SET name = ?, updated_at = ? WHERE id = ?',
      toKey,
      now,
      fromRow.id,
    )
  })

  return loadLabelRecords()
}

/** Keep stable selections and automatic-label provenance intact when labels merge. */
async function remapEnrichmentLabels(
  db: SQLiteDatabase,
  fromId: string,
  toId: string,
  fromName: string,
  toName: string,
): Promise<void> {
  const rows = await db.getAllAsync<{
    message_id: string
    override_labels_json: string | null
    result_json: string
  }>('SELECT message_id,override_labels_json,result_json FROM sms_enrichments')
  function remap(raw: string | null, keys: string[], legacyNames = false): string | null {
    if (!raw) return raw
    try {
      const value: unknown = JSON.parse(raw)
      let changed = false
      const replace = (items: unknown, names = false) => {
        if (!Array.isArray(items)) return items
        return [
          ...new Set(
            items.map((id) => {
              const matches = names
                ? typeof id === 'string' && namesMatch(id, fromName)
                : id === fromId
              if (!matches) return id
              changed = true
              return names ? toName : toId
            }),
          ),
        ]
      }
      if (Array.isArray(value) && legacyNames) {
        const next = replace(value, true)
        return changed ? JSON.stringify(next) : raw
      }
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const next = value as Record<string, unknown>
        for (const key of keys) if (Object.hasOwn(next, key)) next[key] = replace(next[key])
        return changed ? JSON.stringify(next) : raw
      }
    } catch {
      /* Preserve damaged optional metadata for the normal safe fallback. */
    }
    return raw
  }
  for (const row of rows) {
    const selection = remap(row.override_labels_json, ['overrideIds', 'retainedIds'], true)
    const result = remap(row.result_json, ['labelIds', 'appliedLabelIds'])!
    if (selection !== row.override_labels_json || result !== row.result_json)
      await db.runAsync(
        'UPDATE sms_enrichments SET override_labels_json=?,result_json=?,catalogue_version=0 WHERE message_id=?',
        selection,
        result,
        row.message_id,
      )
  }
}

/**
 * SMS rules name their label as text, so a rule would quietly recreate a deleted label
 * and keep the old name after a rename. Point those rules at the new name, or clear the
 * label (`null`); a rule left with nothing to do is removed. Returns how many rules changed.
 */
async function retargetRuleLabels(
  txn: SQLiteDatabase,
  from: string,
  to: string | null,
): Promise<number> {
  const rows = await txn.getAllAsync<{ id: string; then_json: string }>(
    'SELECT id, then_json FROM sms_rules',
  )
  let changed = 0
  for (const row of rows) {
    let then: {
      action?: string
      category?: string
      merchant?: string
      label?: string
      accountId?: string
    }
    try {
      then = JSON.parse(row.then_json)
    } catch {
      continue
    }
    if (!then || typeof then.label !== 'string' || !namesMatch(normalizeName(then.label), from))
      continue
    changed += 1
    if (to) then.label = to
    else delete then.label
    if (
      then.action === 'label' &&
      !then.category &&
      !then.merchant?.trim() &&
      !then.label?.trim() &&
      !then.accountId?.trim()
    ) {
      await txn.runAsync('DELETE FROM sms_rules WHERE id = ?', row.id)
    } else {
      await txn.runAsync(
        'UPDATE sms_rules SET then_json = ?, updated_at = ? WHERE id = ?',
        JSON.stringify(then),
        nowIso(),
        row.id,
      )
    }
  }
  return changed
}

/** How many SMS rules set one of these labels, for the delete confirmation. */
export async function countRulesUsingLabels(names: string[]): Promise<number> {
  const keys = uniqueNames(names)
  const rows = await (
    await getDb()
  ).getAllAsync<{ then_json: string }>('SELECT then_json FROM sms_rules')
  return rows.filter((row) => {
    try {
      const label: unknown = JSON.parse(row.then_json)?.label
      return typeof label === 'string' && keys.some((key) => namesMatch(normalizeName(label), key))
    } catch {
      return false
    }
  }).length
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
      const row = await txn.getFirstAsync<{ id: string }>(
        'SELECT id FROM labels WHERE name = ? COLLATE NOCASE',
        name,
      )
      if (row) await retargetStoredFilters(txn, 'label', row.id, null)
      await retargetRuleLabels(txn, name, null)
      await txn.runAsync('DELETE FROM labels WHERE name = ? COLLATE NOCASE', name)
    }
  })

  return loadLabelRecords()
}

export async function loadLabelsForTransactions(
  ids: string[],
): Promise<Map<string, { id: string; name: string }[]>> {
  const map = new Map<string, { id: string; name: string }[]>()
  if (ids.length === 0) return map
  const db = await getDb()
  const placeholders = ids.map(() => '?').join(', ')
  const rows = await db.getAllAsync<{
    transaction_id: string
    id: string
    name: string
  }>(
    `SELECT tl.transaction_id, l.id, l.name
     FROM transaction_labels tl
     JOIN labels l ON l.id = tl.label_id
     WHERE tl.transaction_id IN (${placeholders})
     ORDER BY l.sort_order ASC, l.name ASC`,
    ...ids,
  )
  for (const row of rows) {
    const item = { id: row.id, name: row.name }
    const list = map.get(row.transaction_id)
    if (list) list.push(item)
    else map.set(row.transaction_id, [item])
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
  await db.runAsync('DELETE FROM transaction_labels WHERE transaction_id = ?', transactionId)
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
