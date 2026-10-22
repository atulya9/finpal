import { parseFilter, type Filter } from '../filter'
import { getDb } from './client'
import { newId, nowIso } from './util'

export type SavedFilterRecord = {
  id: string
  name: string
  filter: Filter
  position: number
  createdAt: string
  updatedAt: string
}

export type SavedFilterPatch = {
  name?: string
  filter?: Filter
}

type SavedFilterRow = {
  id: string
  name: string
  filter_json: string
  position: number
  created_at: string
  updated_at: string
}

function cleanName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Name is required')
  return trimmed
}

function requireFilter(filter: Filter): Filter {
  const parsed = parseFilter(filter)
  if (!parsed) throw new Error('Invalid filter')
  return parsed
}

/** Saved filters in display order. Rows whose JSON is not a filter are skipped. */
export async function loadSavedFilters(): Promise<SavedFilterRecord[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<SavedFilterRow>(
    `SELECT id, name, filter_json, position, created_at, updated_at
     FROM saved_filters
     ORDER BY position ASC, created_at ASC`,
  )
  const records: SavedFilterRecord[] = []
  for (const row of rows) {
    let json: unknown
    try {
      json = JSON.parse(row.filter_json)
    } catch {
      continue
    }
    const filter = parseFilter(json)
    if (!filter) continue
    records.push({
      id: row.id,
      name: row.name,
      filter,
      position: row.position,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })
  }
  return records
}

export async function createSavedFilter(name: string, filter: Filter): Promise<SavedFilterRecord> {
  const clean = cleanName(name)
  const parsed = requireFilter(filter)
  const db = await getDb()
  const now = nowIso()
  const id = newId()
  let position = 0
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ n: number | null }>(
      'SELECT COALESCE(MAX(position), -1) AS n FROM saved_filters',
    )
    position = (row?.n ?? -1) + 1
    await txn.runAsync(
      `INSERT INTO saved_filters
        (id, name, filter_json, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      id,
      clean,
      JSON.stringify(parsed),
      position,
      now,
      now,
    )
  })
  return {
    id,
    name: clean,
    filter: parsed,
    position,
    createdAt: now,
    updatedAt: now,
  }
}

export async function updateSavedFilter(id: string, patch: SavedFilterPatch): Promise<void> {
  const name = patch.name === undefined ? undefined : cleanName(patch.name)
  const filter = patch.filter === undefined ? undefined : requireFilter(patch.filter)
  if (name === undefined && filter === undefined) return
  const db = await getDb()
  const sets: string[] = []
  const params: (string | number | null)[] = []
  if (name !== undefined) {
    sets.push('name = ?')
    params.push(name)
  }
  if (filter !== undefined) {
    sets.push('filter_json = ?')
    params.push(JSON.stringify(filter))
  }
  sets.push('updated_at = ?')
  params.push(nowIso(), id)
  await db.runAsync(
    `UPDATE saved_filters SET ${sets.join(', ')} WHERE id = ?`,
    ...params,
  )
}

export async function deleteSavedFilter(id: string): Promise<void> {
  const db = await getDb()
  await db.runAsync('DELETE FROM saved_filters WHERE id = ?', id)
}

/**
 * `ids` become the front of the list, in that order. Unknown ids are ignored.
 * Saved filters left out keep their relative order after the ones named.
 */
export async function reorderSavedFilters(ids: string[]): Promise<void> {
  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getAllAsync<{ id: string; position: number }>(
      'SELECT id, position FROM saved_filters ORDER BY position ASC, created_at ASC',
    )
    const positions = new Map(existing.map((row) => [row.id, row.position]))
    const known = new Set(existing.map((row) => row.id))
    const next: string[] = []
    const seen = new Set<string>()
    for (const id of ids) {
      if (!known.has(id) || seen.has(id)) continue
      seen.add(id)
      next.push(id)
    }
    for (const row of existing) {
      if (seen.has(row.id)) continue
      next.push(row.id)
    }
    for (const [index, id] of next.entries()) {
      if (positions.get(id) === index) continue
      await txn.runAsync(
        'UPDATE saved_filters SET position = ?, updated_at = ? WHERE id = ?',
        index,
        now,
        id,
      )
    }
  })
}
