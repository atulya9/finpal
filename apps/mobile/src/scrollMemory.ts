import type { ActivityFilters } from './activityFilters'
import { MONTH_PREVIEW_ROWS, rangeForMonthKey } from './monthPreview'
import { activityListKey } from './pinnedTotals'

/**
 * Activity remembers where each month's list was left, for as long as the
 * screen lives. Keys are `activityListKey` (preset + range). Nothing here is
 * persisted: a restart starts every list at the top.
 */

/** Offsets below this are the top. They are not stored. */
export const SCROLL_TOP_EPSILON = 1

/** What a page reads and writes. Bound to one filter context, see {@link ScrollMemory.view}. */
export type ScrollMemoryView = {
  /** Saved offset for the view, or 0. */
  read: (key: string) => number
  /** Record where a list came to rest. The top, overscroll and junk values forget the view. */
  save: (key: string, offset: number) => void
  forget: (key: string) => void
}

/** A copy of the offsets for a return trip to put back. */
export type ScrollSnapshot = { context: string | null; entries: [string, number][] }

export type ScrollMemory = ScrollMemoryView & {
  clear: () => void
  /**
   * Tell the memory which filters and search the offsets belong to. A different
   * context drops every saved offset (returns true); the same one keeps them.
   * Changing month is not a context change, which is the point of the memory.
   * Call it from a layout effect: rendering must not change what is saved.
   */
  sync: (context: string) => boolean
  /**
   * The memory as one context sees it. Offsets saved under another context are
   * invisible to it and it stamps what it saves, so a page rendered for new
   * filters never reads the old filters' offsets, before `sync` has run or if
   * that render is thrown away.
   */
  view: (context: string) => ScrollMemoryView
  snapshot: () => ScrollSnapshot
  restore: (snapshot: ScrollSnapshot) => void
}

export function createScrollMemory(): ScrollMemory {
  const offsets = new Map<string, { offset: number; context: string | null }>()
  let current: string | null = null

  function read(key: string, context: string | null): number {
    const entry = offsets.get(key)
    return entry && entry.context === context ? entry.offset : 0
  }
  function save(key: string, offset: number, context: string | null) {
    if (!Number.isFinite(offset) || offset < SCROLL_TOP_EPSILON) offsets.delete(key)
    else offsets.set(key, { offset, context })
  }
  return {
    read: (key) => read(key, current),
    save: (key, offset) => save(key, offset, current),
    forget: (key) => {
      offsets.delete(key)
    },
    clear: () => offsets.clear(),
    sync: (next) => {
      if (next === current) return false
      current = next
      offsets.clear()
      return true
    },
    view: (context) => ({
      read: (key) => read(key, context),
      save: (key, offset) => save(key, offset, context),
      forget: (key) => {
        offsets.delete(key)
      },
    }),
    snapshot: () => ({
      context: current,
      entries: [...offsets]
        .filter(([, entry]) => entry.context === current)
        .map(([key, entry]) => [key, entry.offset]),
    }),
    restore: (snapshot) => {
      offsets.clear()
      current = snapshot.context
      for (const [key, offset] of snapshot.entries) {
        offsets.set(key, { offset, context: snapshot.context })
      }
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
  return JSON.stringify([
    filters.filter,
    filters.budgetIds,
    filters.series?.id ?? null,
    query.trim(),
  ])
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

/** Forget the month starting at `from`, whichever preset keyed it (Activity's month, or last month). */
export function forgetMonthOffsets(memory: Pick<ScrollMemoryView, 'forget'>, from: number): void {
  const to = rangeForMonthKey(from).to.getTime()
  memory.forget(activityListKey('month', from, to))
  memory.forget(activityListKey('lastMonth', from, to))
}

/** Start of the local month holding `at`, the `from` of that month's range. */
export function monthStartMs(at: number): number {
  const date = new Date(at)
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}

/** Tour anchors that live in Activity's list header, so they scroll away with it. */
const LIST_TOUR_ANCHORS: readonly string[] = ['activity-review']

/** Whether a tour step points at something inside the list rather than the fixed chrome. */
export function tourAnchorInList(anchor: string | undefined): boolean {
  return anchor !== undefined && LIST_TOUR_ANCHORS.includes(anchor)
}
