import type { SQLiteDatabase } from 'expo-sqlite'

type FilterFacet = 'category' | 'label' | 'account'
type FacetField = 'categoryIds' | 'labelIds' | 'accountIds'

const FIELD: Record<FilterFacet, FacetField> = {
  category: 'categoryIds',
  label: 'labelIds',
  account: 'accountIds',
}

const TABLES = ['budgets', 'saved_filters'] as const

/**
 * Repoint or drop a category/label id inside every stored filter.
 * `toId` merges (replacing `fromId`, deduped); `null` removes it from budgets.
 * A saved filter keeps a deleted id, so it matches nothing instead of quietly widening to everything.
 * Invalid JSON is left untouched. Ids that are not referenced are not rewritten.
 */
export async function retargetStoredFilters(
  txn: SQLiteDatabase,
  facet: FilterFacet,
  fromId: string,
  toId: string | null,
): Promise<void> {
  const field = FIELD[facet]
  for (const table of TABLES) {
    if (toId === null && table === 'saved_filters') continue
    await rewriteTable(txn, table, field, fromId, toId)
  }
}

async function rewriteTable(
  txn: SQLiteDatabase,
  table: (typeof TABLES)[number],
  field: FacetField,
  fromId: string,
  toId: string | null,
): Promise<void> {
  const rows = await txn.getAllAsync<{ id: string; filter_json: string | null }>(
    `SELECT id, filter_json FROM ${table} WHERE filter_json IS NOT NULL`,
  )
  for (const row of rows) {
    if (!row.filter_json) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(row.filter_json)
    } catch {
      continue
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
    const filter = parsed as Record<string, unknown>
    const current = filter[field]
    if (!Array.isArray(current) || !current.includes(fromId)) continue
    const next: unknown[] = []
    const seen = new Set<string>()
    for (const id of current) {
      const value = id === fromId ? toId : id
      if (typeof value !== 'string') continue
      if (seen.has(value)) continue
      seen.add(value)
      next.push(value)
    }
    if (next.length > 0) filter[field] = next
    else delete filter[field]
    await txn.runAsync(
      `UPDATE ${table} SET filter_json = ? WHERE id = ?`,
      JSON.stringify(filter),
      row.id,
    )
  }
}
