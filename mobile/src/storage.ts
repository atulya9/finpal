import AsyncStorage from '@react-native-async-storage/async-storage'
import { normalizeLabel } from './parseEntry'
import { DEFAULT_LABELS, type ManualTransaction, type StartupView } from './types'

/** v3: amountPaise + labels[]; prior keys ignored. */
const TX_KEY = 'finpal.manual-transactions.v3'
const LABELS_KEY = 'finpal.labels.v1'
const SETTINGS_KEY = 'finpal.settings.v1'

export type AppSettings = {
  startupView: StartupView
}

const DEFAULT_SETTINGS: AppSettings = {
  startupView: 'entry',
}

export async function loadTransactions(): Promise<ManualTransaction[]> {
  const raw = await AsyncStorage.getItem(TX_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isManualTransaction)
  } catch {
    return []
  }
}

export async function saveTransactions(
  rows: ManualTransaction[],
): Promise<void> {
  await AsyncStorage.setItem(TX_KEY, JSON.stringify(rows))
}

export async function loadLabels(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(LABELS_KEY)
  if (!raw) return [...DEFAULT_LABELS]
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return [...DEFAULT_LABELS]
    const labels = parsed.filter(
      (x): x is string => typeof x === 'string' && x.trim().length > 0,
    )
    return labels.length > 0 ? labels : [...DEFAULT_LABELS]
  } catch {
    return [...DEFAULT_LABELS]
  }
}

/** Persist a full ordered label list (normalized, deduped, non-empty). */
export async function saveLabels(labels: string[]): Promise<string[]> {
  const seen = new Set<string>()
  const next: string[] = []
  for (const raw of labels) {
    const key = normalizeLabel(raw)
    if (!key || seen.has(key)) continue
    seen.add(key)
    next.push(key)
  }
  await AsyncStorage.setItem(LABELS_KEY, JSON.stringify(next))
  return next
}

/** Move used labels to the front (most recent first), create missing ones. */
export async function touchLabels(used: string[]): Promise<string[]> {
  const existing = await loadLabels()
  const normalized = used.map((l) => normalizeLabel(l)).filter(Boolean)
  const rest = existing.filter((l) => !normalized.includes(l))
  return saveLabels([...normalized, ...rest])
}

/** Add a label at the front if missing. */
export async function addLabel(label: string): Promise<string[]> {
  const key = normalizeLabel(label)
  if (!key) return loadLabels()
  const existing = await loadLabels()
  if (existing.includes(key)) return existing
  return saveLabels([key, ...existing])
}

/**
 * Rename a label in the catalog and on all transactions.
 * No-op if `from` missing or `to` empty; merges if `to` already exists.
 */
export async function renameLabel(
  from: string,
  to: string,
): Promise<string[]> {
  const fromKey = normalizeLabel(from)
  const toKey = normalizeLabel(to)
  if (!fromKey || !toKey || fromKey === toKey) return loadLabels()

  const existing = await loadLabels()
  if (!existing.includes(fromKey)) return existing

  // Keep position of `from`; if `to` already exists, drop `from` (merge).
  const withTo = existing.includes(toKey)
    ? existing.filter((l) => l !== fromKey)
    : existing.map((l) => (l === fromKey ? toKey : l))

  await saveLabels(withTo)

  const rows = await loadTransactions()
  let changed = false
  const updated = rows.map((t) => {
    if (!t.labels.includes(fromKey)) return t
    changed = true
    const labels = [
      ...new Set(t.labels.map((l) => (l === fromKey ? toKey : l))),
    ]
    return { ...t, labels }
  })
  if (changed) await saveTransactions(updated)

  return loadLabels()
}

/** Remove a label from the catalog and strip it from all transactions. */
export async function deleteLabel(label: string): Promise<string[]> {
  return deleteLabels([label])
}

/** Remove many labels from the catalog and strip them from all transactions. */
export async function deleteLabels(labels: string[]): Promise<string[]> {
  const remove = new Set(
    labels.map(normalizeLabel).filter((k) => k.length > 0),
  )
  if (remove.size === 0) return loadLabels()

  const existing = await loadLabels()
  const next = existing.filter((l) => !remove.has(l))
  await saveLabels(next)

  const rows = await loadTransactions()
  let changed = false
  const updated = rows.map((t) => {
    const filtered = t.labels.filter((l) => !remove.has(l))
    if (filtered.length === t.labels.length) return t
    changed = true
    return { ...t, labels: filtered }
  })
  if (changed) await saveTransactions(updated)

  return next
}

export async function loadSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY)
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      startupView:
        parsed.startupView === 'activity' ? 'activity' : 'entry',
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

function isManualTransaction(value: unknown): value is ManualTransaction {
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

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}
