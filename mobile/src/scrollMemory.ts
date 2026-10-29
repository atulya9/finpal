import type { ActivityFilters } from './activityFilters'
import { MONTH_PREVIEW_ROWS } from './monthPreview'

/**
 * Activity remembers where each month's list was left, for as long as the
 * screen lives. Keys are `activityListKey` (preset + range). Nothing here is
 * persisted: a restart starts every list at the top.
 */

/** Offsets below this are the top. They are not stored. */
export const SCROLL_TOP_EPSILON = 1

export type ScrollMemory = {
  /** Saved offset for the view, or 0. */
  read: (key: string) => number
  /** Record where a list came to rest. The top, overscroll and junk values forget the view. */
  save: (key: string, offset: number) => void
  forget: (key: string) => void
  clear: () => void
  /**
   * Tell the memory which filters and search the offsets belong to. A different
   * context drops every saved offset (returns true); the same one keeps them.
   * Changing month is not a context change, which is the point of the memory.
   */
  sync: (context: string) => boolean
}

export function createScrollMemory(): ScrollMemory {
  const offsets = new Map<string, number>()
  let context: string | null = null
  return {
    read: (key) => offsets.get(key) ?? 0,
    save: (key, offset) => {
      if (!Number.isFinite(offset) || offset < SCROLL_TOP_EPSILON) offsets.delete(key)
      else offsets.set(key, offset)
    },
    forget: (key) => {
      offsets.delete(key)
    },
    clear: () => offsets.clear(),
    sync: (next) => {
      if (next === context) return false
      context = next
      offsets.clear()
      return true
    },
  }
}

/** Keep a saved offset inside what the list can scroll. Content that fits has no offset. */
export function clampScrollOffset(
  offset: number,
  contentHeight: number,
  viewportHeight: number,
): number {
  const max = Math.max(0, contentHeight - viewportHeight)
  if (!Number.isFinite(offset)) return 0
  return Math.min(Math.max(0, offset), max)
}

/**
 * What the saved offsets belong to: the filter facets, budget filter and search.
 * The month is left out on purpose, and so is the review toggle (a swipe resets it).
 */
export function scrollContextKey(filters: ActivityFilters, query: string): string {
  return JSON.stringify([filters.filter, filters.budgetIds, query.trim()])
}

/** Smallest row is 52pt, so no more than this many rows can scroll past an offset. */
const ROW_MIN_HEIGHT = 52
/** Ceiling on a neighbour preview, which paints its rows without virtualization. */
export const PREVIEW_ROWS_CAP = 60

/** Rows a neighbour preview must paint to show a month at its saved offset. */
export function previewRowLimit(offset: number): number {
  const past = Number.isFinite(offset) && offset > 0 ? Math.ceil(offset / ROW_MIN_HEIGHT) : 0
  return Math.min(PREVIEW_ROWS_CAP, MONTH_PREVIEW_ROWS + past)
}

/*
 * A manual add on the Add tab asks for the month it lands in to open at the
 * top. Add and Activity are separate tabs, so the request waits here until
 * Activity is focused and takes it.
 */
const scrollTopRequests: number[] = []

/** Called by the Add tab after a save. `createdAt` is the new row's timestamp. */
export function requestActivityScrollTop(createdAt: string | number | Date): void {
  const at = new Date(createdAt).getTime()
  if (Number.isFinite(at) && !scrollTopRequests.includes(at)) scrollTopRequests.push(at)
}

/** Timestamps of rows added since Activity last looked. Empties the queue. */
export function takeActivityScrollTopRequests(): number[] {
  return scrollTopRequests.splice(0, scrollTopRequests.length)
}

/** Start of the local month holding `at`, the `from` of that month's range. */
export function monthStartMs(at: number): number {
  const date = new Date(at)
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}
