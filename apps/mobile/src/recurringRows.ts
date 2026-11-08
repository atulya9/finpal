import { useSyncExternalStore } from 'react'
import { loadSeriesPayments, subscribeRecurringChange } from './db/recurring'
import type { Day } from './recurring'

/**
 * Which ledger rows pay a tracked bill, for the repeat icon on Activity rows. Loaded once,
 * then again after any recurring change or ledger reload.
 */
let bySeries = new Map<string, { ids: string[]; first: Day | null }>()
let rowIds = new Set<string>()
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null
let again = false

export function refreshRecurringRows(): Promise<void> {
  if (loading) {
    again = true
    return loading
  }
  loading = loadSeriesPayments()
    .then((found) => {
      bySeries = found
      rowIds = new Set([...found.values()].flatMap((entry) => entry.ids))
      for (const listener of listeners) listener()
    })
    .catch(() => {})
    .finally(() => {
      loading = null
      if (again) {
        again = false
        void refreshRecurringRows()
      }
    })
  return loading
}

let watching = false
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!watching) {
    watching = true
    subscribeRecurringChange(() => void refreshRecurringRows())
    void refreshRecurringRows()
  }
  return () => {
    listeners.delete(listener)
  }
}

/** True when this row pays a tracked bill. */
export function useIsRecurringRow(id: string): boolean {
  return useSyncExternalStore(subscribe, () => rowIds.has(id))
}

/** The rows that pay one bill and its first payment day, loaded fresh. */
export async function seriesPayments(
  seriesId: string,
): Promise<{ ids: string[]; first: Day | null }> {
  await refreshRecurringRows()
  return bySeries.get(seriesId) ?? { ids: [], first: null }
}
