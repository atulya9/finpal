/**
 * The ledger windows Activity's data cards read, shared between cards (and the
 * neighbour-month previews) that read the same one. Pure apart from `load`, so
 * the cache rules can be tested without SQLite or React.
 */
export type CacheWindow = { from: number; to: number }

export type RowsEntry<T> = {
  refreshKey: number
  /** Null until the read lands, and for good if it fails. */
  rows: T[] | null
  pending: Promise<void>
}

export type RowsCache<T> = {
  /** The entry for `window` at `refreshKey`, starting a read when there is none for that key. */
  read(window: CacheWindow, refreshKey: number): RowsEntry<T>
  /** Rows already loaded for `window` at `refreshKey`, without starting a read. */
  peek(window: CacheWindow, refreshKey: number): T[] | null
  size(): number
}

export function windowKey(window: CacheWindow): string {
  return `${window.from}:${window.to}`
}

/**
 * At most `limit` windows, least recently read dropped first. A new
 * `refreshKey` reads the window again. A failed read is forgotten, so the next
 * read tries again.
 */
export function createRowsCache<T>(
  load: (window: CacheWindow) => Promise<T[]>,
  limit: number,
): RowsCache<T> {
  const entries = new Map<string, RowsEntry<T>>()
  return {
    read(window, refreshKey) {
      const key = windowKey(window)
      const hit = entries.get(key)
      if (hit && hit.refreshKey === refreshKey) {
        // Most recently used goes to the back.
        entries.delete(key)
        entries.set(key, hit)
        return hit
      }
      const entry: RowsEntry<T> = { refreshKey, rows: null, pending: Promise.resolve() }
      entry.pending = load(window)
        .then((rows) => {
          entry.rows = rows
        })
        .catch(() => {
          if (entries.get(key) === entry) entries.delete(key)
        })
      entries.delete(key)
      entries.set(key, entry)
      while (entries.size > limit) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
      return entry
    },
    peek(window, refreshKey) {
      const hit = entries.get(windowKey(window))
      return hit && hit.refreshKey === refreshKey ? hit.rows : null
    },
    size() {
      return entries.size
    },
  }
}
