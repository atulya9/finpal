import type { SQLiteDatabase } from 'expo-sqlite'
import { namesMatch, normalizeName } from '../parseEntry'
import type { CategoryKind } from './types'
import { getDb } from './client'
import { firstGrapheme, newId, nowIso } from './util'

export type CategoryRecord = {
  id: string
  name: string
  emoji: string | null
  kind: CategoryKind
}

export type CategoryInput = {
  name: string
  emoji: string | null
  kind: CategoryKind
}

export async function loadCategoryRecords(): Promise<CategoryRecord[]> {
  const db = await getDb()
  return db.getAllAsync<CategoryRecord>(
    `SELECT id, name, emoji, kind FROM categories
     WHERE archived_at IS NULL
     ORDER BY sort_order ASC, name ASC`,
  )
}

export async function loadCategories(): Promise<string[]> {
  const rows = await loadCategoryRecords()
  return rows.map((r) => r.name)
}

/** Reorder active categories, keeping omitted ones in their existing order. */
export async function setCategoryOrder(ids: string[]): Promise<void> {
  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getAllAsync<{ id: string }>(
      `SELECT id FROM categories WHERE archived_at IS NULL
       ORDER BY sort_order ASC, name ASC`,
    )
    const active = new Set(existing.map((r) => r.id))
    const next = [...new Set([...ids.filter((id) => active.has(id)), ...active])]
    for (const [i, id] of next.entries()) {
      await txn.runAsync(
        `UPDATE categories SET sort_order = ?, updated_at = ?
         WHERE id = ? AND archived_at IS NULL`,
        i,
        now,
        id,
      )
    }
  })
}

/** Persist a full ordered category list (normalized, deduped, non-empty). */
export async function saveCategories(names: string[]): Promise<string[]> {
  const next = uniqueNames(names)
  const db = await getDb()
  const now = nowIso()

  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM categories WHERE archived_at IS NULL',
    )
    const byName = new Map(
      existing.map((r) => [r.name.toLocaleLowerCase(), r.id]),
    )
    const keep = new Set(next.map((n) => n.toLocaleLowerCase()))

    for (const [i, name] of next.entries()) {
      const id = byName.get(name.toLocaleLowerCase())
      if (id) {
        await txn.runAsync(
          'UPDATE categories SET sort_order = ?, updated_at = ? WHERE id = ?',
          i,
          now,
          id,
        )
      } else {
        await txn.runAsync(
          `INSERT INTO categories
            (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
           VALUES (?, ?, NULL, 'either', ?, NULL, ?, ?)`,
          newId(),
          name,
          i,
          now,
          now,
        )
      }
    }

    for (const row of existing) {
      if (!keep.has(row.name.toLocaleLowerCase())) {
        await txn.runAsync('DELETE FROM categories WHERE id = ?', row.id)
      }
    }
  })

  return next
}

export async function addCategory(name: string): Promise<string[]> {
  const key = normalizeName(name)
  if (!key) return loadCategories()
  const existing = await loadCategories()
  if (existing.some((n) => namesMatch(n, key))) return existing
  return saveCategories([key, ...existing])
}

export async function createCategory(
  input: CategoryInput,
): Promise<CategoryRecord[]> {
  const key = normalizeName(input.name)
  if (!key) return loadCategoryRecords()
  const existing = await loadCategoryRecords()
  if (existing.some((c) => namesMatch(c.name, key))) return existing

  const db = await getDb()
  const now = nowIso()
  const emoji = normalizeEmoji(input.emoji)
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      'UPDATE categories SET sort_order = sort_order + 1, updated_at = ?',
      now,
    )
    await txn.runAsync(
      `INSERT INTO categories
        (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, NULL, ?, ?)`,
      newId(),
      key,
      emoji,
      input.kind,
      now,
      now,
    )
  })
  return loadCategoryRecords()
}

/**
 * Update name / emoji / kind. Merges into `to` if that name already exists.
 */
export async function updateCategory(
  from: string,
  input: CategoryInput,
): Promise<CategoryRecord[]> {
  const fromKey = normalizeName(from)
  const toKey = normalizeName(input.name)
  if (!fromKey || !toKey) return loadCategoryRecords()

  const db = await getDb()
  const now = nowIso()
  const emoji = normalizeEmoji(input.emoji)

  await db.withExclusiveTransactionAsync(async (txn) => {
    const fromRow = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM categories WHERE name = ? COLLATE NOCASE',
      fromKey,
    )
    if (!fromRow) return

    const toRow = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM categories WHERE name = ? COLLATE NOCASE',
      toKey,
    )

    if (toRow && toRow.id !== fromRow.id) {
      await txn.runAsync('UPDATE merchant_category_mappings SET category_id=? WHERE category_id=?', toRow.id, fromRow.id)
      await txn.runAsync('UPDATE merchant_preference_revisions SET category_id=? WHERE category_id=?', toRow.id, fromRow.id)
      await txn.runAsync('UPDATE sms_enrichments SET applied_category_id=? WHERE applied_category_id=?', toRow.id, fromRow.id)
      await txn.runAsync('UPDATE sms_enrichments SET override_category_id=? WHERE override_category_id=?', toRow.id, fromRow.id)
      await txn.runAsync(
        'UPDATE transactions SET category_id = ?, updated_at = ? WHERE category_id = ?',
        toRow.id,
        now,
        fromRow.id,
      )
      await txn.runAsync(
        'UPDATE budgets SET category_id = ?, updated_at = ? WHERE category_id = ?',
        toRow.id,
        now,
        fromRow.id,
      )
      await txn.runAsync('DELETE FROM categories WHERE id = ?', fromRow.id)
      return
    }

    await txn.runAsync(
      `UPDATE categories
       SET name = ?, emoji = ?, kind = ?, updated_at = ?
       WHERE id = ?`,
      toKey,
      emoji,
      input.kind,
      now,
      fromRow.id,
    )
  })

  return loadCategoryRecords()
}

/**
 * Rename a category. Merges if `to` already exists (repoints transactions).
 */
export async function renameCategory(
  from: string,
  to: string,
): Promise<string[]> {
  const fromKey = normalizeName(from)
  const toKey = normalizeName(to)
  if (!fromKey || !toKey || namesMatch(fromKey, toKey)) return loadCategories()
  const fromRow = await (await getDb()).getFirstAsync<CategoryRecord>(
    'SELECT id, name, emoji, kind FROM categories WHERE name = ? COLLATE NOCASE',
    fromKey,
  )
  if (!fromRow) return loadCategories()
  await updateCategory(fromKey, {
    name: toKey,
    emoji: fromRow.emoji,
    kind: fromRow.kind,
  })
  return loadCategories()
}

export async function deleteCategory(name: string): Promise<string[]> {
  return deleteCategories([name])
}

export async function deleteCategories(names: string[]): Promise<string[]> {
  const remove = uniqueNames(names)
  if (remove.length === 0) return loadCategories()

  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const name of remove) {
      await txn.runAsync(
        'DELETE FROM categories WHERE name = ? COLLATE NOCASE',
        name,
      )
    }
  })

  return loadCategories()
}

/** Resolve a category id, creating a spend/either row if needed. */
export async function ensureCategoryId(
  db: SQLiteDatabase,
  name: string,
): Promise<string | null> {
  const key = normalizeName(name)
  if (!key) return null

  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM categories WHERE name = ? COLLATE NOCASE',
    key,
  )
  if (existing) return existing.id

  const id = newId()
  const now = nowIso()
  const max = await db.getFirstAsync<{ n: number }>(
    'SELECT COALESCE(MAX(sort_order), -1) AS n FROM categories',
  )
  await db.runAsync(
    `INSERT INTO categories
      (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
     VALUES (?, ?, NULL, 'either', ?, NULL, ?, ?)`,
    id,
    key,
    (max?.n ?? -1) + 1,
    now,
    now,
  )
  return id
}

function normalizeEmoji(raw: string | null): string | null {
  if (!raw) return null
  return firstGrapheme(raw.trim())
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
