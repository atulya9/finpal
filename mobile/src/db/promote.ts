import AsyncStorage from '@react-native-async-storage/async-storage'
import type { SQLiteDatabase } from 'expo-sqlite'
import { nowIso } from './util'

const PROMOTE_KEY = 'finpal.promoted-labels-to-categories.v1'

/**
 * One-shot: copy leftover label-catalog / junction rows onto categories.
 */
export async function promoteLabelsToCategories(
  db: SQLiteDatabase,
): Promise<void> {
  if ((await AsyncStorage.getItem(PROMOTE_KEY)) === '1') return

  const now = nowIso()
  const labels = await db.getAllAsync<{ name: string; sort_order: number }>(
    'SELECT name, sort_order FROM labels ORDER BY sort_order ASC, name ASC',
  )
  if (labels.length === 0) {
    await assignCategoriesFromJunction(db, now)
    await AsyncStorage.setItem(PROMOTE_KEY, '1')
    return
  }

  const existing = await db.getAllAsync<{ name: string }>(
    'SELECT name FROM categories',
  )
  const have = new Set(existing.map((r) => r.name))
  const maxRow = await db.getFirstAsync<{ n: number }>(
    'SELECT COALESCE(MAX(sort_order), -1) AS n FROM categories',
  )
  let sort = maxRow?.n ?? -1

  for (const label of labels) {
    if (have.has(label.name)) continue
    sort += 1
    await db.runAsync(
      `INSERT INTO categories
        (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
       VALUES (?, ?, NULL, 'either', ?, NULL, ?, ?)`,
      `cat:${label.name}`,
      label.name,
      sort,
      now,
      now,
    )
    have.add(label.name)
  }

  for (const [i, label] of labels.entries()) {
    await db.runAsync(
      'UPDATE categories SET sort_order = ?, updated_at = ? WHERE name = ?',
      i,
      now,
      label.name,
    )
  }

  const keep = new Set(labels.map((l) => l.name))
  const extras = await db.getAllAsync<{ id: string; name: string }>(
    'SELECT id, name FROM categories',
  )
  const used = await db.getAllAsync<{ category_id: string }>(
    'SELECT DISTINCT category_id FROM transactions WHERE category_id IS NOT NULL',
  )
  const usedIds = new Set(used.map((r) => r.category_id))
  for (const cat of extras) {
    if (keep.has(cat.name) || usedIds.has(cat.id)) continue
    await db.runAsync('DELETE FROM categories WHERE id = ?', cat.id)
  }

  await assignCategoriesFromJunction(db, now)
  await AsyncStorage.setItem(PROMOTE_KEY, '1')
}

async function assignCategoriesFromJunction(
  db: SQLiteDatabase,
  now: string,
): Promise<void> {
  const pending = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM transactions WHERE category_id IS NULL',
  )
  if (pending.length === 0) return

  const links = await db.getAllAsync<{
    transaction_id: string
    name: string
  }>(
    `SELECT tl.transaction_id, l.name
     FROM transaction_labels tl
     JOIN labels l ON l.id = tl.label_id`,
  )
  const firstName = new Map<string, string>()
  for (const link of links) {
    if (!firstName.has(link.transaction_id)) {
      firstName.set(link.transaction_id, link.name)
    }
  }

  const cats = await db.getAllAsync<{ id: string; name: string }>(
    'SELECT id, name FROM categories',
  )
  const idByName = new Map(cats.map((c) => [c.name, c.id]))

  for (const tx of pending) {
    const name = firstName.get(tx.id)
    if (!name) continue
    const categoryId = idByName.get(name)
    if (!categoryId) continue
    await db.runAsync(
      'UPDATE transactions SET category_id = ?, updated_at = ? WHERE id = ?',
      categoryId,
      now,
      tx.id,
    )
  }
}
