import AsyncStorage from '@react-native-async-storage/async-storage'
import type { SQLiteDatabase } from 'expo-sqlite'
import { normalizeName } from '../parseEntry'
import type { TxDirection } from '../types'
import { nowIso } from './util'

const TX_KEY = 'finpal.manual-transactions.v3'
const LABELS_KEY = 'finpal.labels.v1'

type LegacyTransaction = {
  id: string
  amountPaise: number
  direction: TxDirection
  note: string
  labels: string[]
  createdAt: string
}

/**
 * One-shot copy of the AsyncStorage prototype ledger into SQLite.
 * Old label names become categories; first label on a row is category_id.
 */
export async function importLegacyIfNeeded(
  db: SQLiteDatabase,
): Promise<void> {
  const existing = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM transactions',
  )
  if ((existing?.n ?? 0) > 0) return

  const [rawTx, rawLabels] = await Promise.all([
    AsyncStorage.getItem(TX_KEY),
    AsyncStorage.getItem(LABELS_KEY),
  ])

  const rows = parseLegacyTransactions(rawTx)
  const catalogNames = parseLegacyNames(rawLabels)

  if (rows.length === 0 && catalogNames.length === 0) return

  const now = nowIso()
  const categoryIdByName = new Map<string, string>()

  await db.withExclusiveTransactionAsync(async (txn) => {
    const existingCats = await txn.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM categories',
    )
    for (const row of existingCats) categoryIdByName.set(row.name, row.id)

    const ordered = uniqueNames([
      ...catalogNames,
      ...rows.flatMap((r) => r.labels.map(normalizeName).filter(Boolean)),
    ])

    const maxRow = await txn.getFirstAsync<{ n: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) AS n FROM categories',
    )
    let sort = maxRow?.n ?? -1

    for (const name of ordered) {
      if (categoryIdByName.has(name)) continue
      sort += 1
      const id = `cat:${name}`
      await txn.runAsync(
        `INSERT OR IGNORE INTO categories
          (id, name, emoji, kind, sort_order, archived_at, created_at, updated_at)
         VALUES (?, ?, NULL, 'either', ?, NULL, ?, ?)`,
        id,
        name,
        sort,
        now,
        now,
      )
      const stored = await txn.getFirstAsync<{ id: string }>(
        'SELECT id FROM categories WHERE name = ?',
        name,
      )
      if (stored) categoryIdByName.set(name, stored.id)
    }

    for (const t of rows) {
      const kind = t.direction === 'debit' ? 'spend' : 'income'
      const first = t.labels.map(normalizeName).find(Boolean) ?? null
      const extra = t.labels
        .map(normalizeName)
        .filter((n) => n && n !== first)
      const note = [t.note, ...extra].filter(Boolean).join(' ')
      const categoryId = first ? (categoryIdByName.get(first) ?? null) : null

      await txn.runAsync(
        `INSERT OR IGNORE INTO transactions (
           id, amount_paise, direction, kind, origin, origin_ref,
           received_at, created_at, updated_at,
           account_id, counterparty_account_id, category_id,
           merchant, note, instrument, upi_ref, account_last4,
           balance_after_paise, confidence, confirmed_at, ignored_at
         ) VALUES (
           ?, ?, ?, ?, 'manual', NULL,
           ?, ?, ?,
           NULL, NULL, ?,
           NULL, ?, NULL, NULL, NULL,
           NULL, 'high', ?, NULL
         )`,
        t.id,
        t.amountPaise,
        t.direction,
        kind,
        t.createdAt,
        t.createdAt,
        now,
        categoryId,
        note || null,
        t.createdAt,
      )
    }
  })

  await AsyncStorage.multiRemove([TX_KEY, LABELS_KEY])
}

function parseLegacyTransactions(raw: string | null): LegacyTransaction[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isLegacyTransaction)
  } catch {
    return []
  }
}

function parseLegacyNames(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return uniqueNames(
      parsed.filter((x): x is string => typeof x === 'string'),
    )
  } catch {
    return []
  }
}

function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const raw of names) {
    const key = normalizeName(raw)
    if (!key || seen.has(key)) continue
    seen.add(key)
    next.push(key)
  }
  return next
}

function isLegacyTransaction(value: unknown): value is LegacyTransaction {
  if (!value || typeof value !== 'object') return false
  const t = value as Record<string, unknown>
  return (
    typeof t.id === 'string' &&
    typeof t.amountPaise === 'number' &&
    Number.isSafeInteger(t.amountPaise) &&
    t.amountPaise >= 0 &&
    (t.direction === 'debit' || t.direction === 'credit') &&
    typeof t.note === 'string' &&
    Array.isArray(t.labels) &&
    t.labels.every((l) => typeof l === 'string') &&
    typeof t.createdAt === 'string'
  )
}
