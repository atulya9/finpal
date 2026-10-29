import {
  monthCursorKey,
  monthRangeFromCursor,
  shiftMonthCursor,
  transactionMatchesFilters,
  type ActivityFilters,
} from './activityFilters'
import { transactionMatchesSearch } from './activitySearch'
import { activityTotals, type ActivityTotals } from './activityTotals'
import type { BudgetProgress, BudgetRecord } from './db/budgets'
import { clampedMonthDelta } from './monthSwipe'
import type { ManualTransaction } from './types'

/** How many leading rows a neighbour preview paints. The real list is virtualized. */
export const MONTH_PREVIEW_ROWS = 12

/** Current month plus its two neighbours. Anything else is evicted. */
export const MONTH_CACHE_LIMIT = 3

/** Budget bars for one month window. Same split `loadAllBudgetProgress` returns. */
export type MonthBudgetSnapshot = {
  active: readonly BudgetProgress[]
  inactive: readonly BudgetRecord[]
}

export const EMPTY_MONTH_BUDGETS: MonthBudgetSnapshot = { active: [], inactive: [] }

export type MonthCacheEntry = {
  /** Newest first. Writers sort before storing so a preview does not sort again. */
  rows: readonly ManualTransaction[]
  budgets: MonthBudgetSnapshot
}

export type MonthCache = {
  /** Insertion order, newest write last. */
  keys: readonly number[]
  rows: Readonly<Record<number, readonly ManualTransaction[]>>
  budgets: Readonly<Record<number, MonthBudgetSnapshot>>
}

export type MonthPreviewModel = {
  /** Top of the list Activity will show after the month changes (review-only is off). */
  rows: ManualTransaction[]
  totals: ActivityTotals
  /**
   * Unconfirmed texts in the filtered rows, before search.
   * Activity's review pill uses that list. They stay in `rows` only when the
   * search also matches, and they stay out of `totals`.
   */
  reviewCount: number
}

export function emptyMonthCache(): MonthCache {
  return { keys: [], rows: {}, budgets: {} }
}

/** Drop every month. Transactions may have changed. */
export function invalidateMonthCache(_cache?: MonthCache): MonthCache {
  return emptyMonthCache()
}

export function readMonthCache(
  cache: MonthCache,
  key: number,
): readonly ManualTransaction[] | null {
  return cache.rows[key] ?? null
}

export function readMonthEntry(cache: MonthCache, key: number): MonthCacheEntry | null {
  const rows = cache.rows[key]
  if (!rows) return null
  return { rows, budgets: cache.budgets[key] ?? EMPTY_MONTH_BUDGETS }
}

/**
 * `loadAllBudgetProgress(undefined, viewedMonth)` — undefined for the live
 * window Activity uses on the current month, otherwise the month itself.
 */
export function budgetViewedMonthForKey(rangeKey: number, now = new Date()): Date | undefined {
  const currentKey = monthRangeFromCursor(monthCursorKey(now)).from.getTime()
  if (rangeKey === currentKey) return undefined
  return new Date(rangeKey)
}

/** Newest `createdAt` first. Already-ordered input is returned as-is. */
export function sortMonthRows(rows: readonly ManualTransaction[]): readonly ManualTransaction[] {
  if (rows.length < 2) return rows
  let prev = new Date(rows[0]!.createdAt).getTime()
  for (let i = 1; i < rows.length; i++) {
    const time = new Date(rows[i]!.createdAt).getTime()
    if (time > prev) {
      return [...rows].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
    }
    prev = time
  }
  return rows
}

/**
 * `[from, to)` for a range key that came from `monthRangeFromCursor(...).from`.
 * `from` is the key itself; `to` is the next local month.
 */
export function rangeForMonthKey(rangeKey: number): { from: Date; to: Date } {
  const from = new Date(rangeKey)
  return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 1) }
}

/**
 * Previous month, and the next one unless that would pass `now` or `maxCursor`
 * (the latest month with a transaction).
 * Keys are the range `from` timestamps Activity stores on `loaded`.
 */
export function neighbourMonthRangeKeys(
  cursor: string,
  now = new Date(),
  maxCursor?: string | null,
): { previous: number; next: number | null } {
  const previous = monthRangeFromCursor(shiftMonthCursor(cursor, -1)).from.getTime()
  if (clampedMonthDelta(cursor, 1, now, maxCursor) <= 0) return { previous, next: null }
  const next = monthRangeFromCursor(shiftMonthCursor(cursor, 1)).from.getTime()
  return { previous, next }
}

/** Months the cache is allowed to hold: previous, current, and next when it exists. */
export function monthCacheKeepKeys(
  currentKey: number,
  neighbours: { previous: number; next: number | null },
): number[] {
  const keys = [neighbours.previous, currentKey]
  if (neighbours.next !== null) keys.push(neighbours.next)
  return keys
}

function allowedKeys(keepKeys: readonly number[]): number[] {
  const allowed: number[] = []
  const seen = new Set<number>()
  for (const key of keepKeys) {
    if (seen.has(key) || allowed.length >= MONTH_CACHE_LIMIT) continue
    seen.add(key)
    allowed.push(key)
  }
  return allowed
}

/** Drop entries outside `keepKeys` (first {@link MONTH_CACHE_LIMIT} unique keys). */
export function retainMonthCache(cache: MonthCache, keepKeys: readonly number[]): MonthCache {
  const allow = new Set(allowedKeys(keepKeys))
  const keys = cache.keys.filter((key) => allow.has(key))
  if (keys.length === cache.keys.length) return cache
  const rows: Record<number, readonly ManualTransaction[]> = {}
  const budgets: Record<number, MonthBudgetSnapshot> = {}
  for (const key of keys) {
    rows[key] = cache.rows[key]!
    budgets[key] = cache.budgets[key] ?? EMPTY_MONTH_BUDGETS
  }
  return { keys, rows, budgets }
}

/**
 * Apply `map` to every cached month. Return the same cache when every month
 * returns the same array (an ignore that did not touch these rows).
 */
export function mapMonthCache(
  cache: MonthCache,
  map: (rows: readonly ManualTransaction[]) => readonly ManualTransaction[],
): MonthCache {
  let changed = false
  const rows: Record<number, readonly ManualTransaction[]> = {}
  for (const key of cache.keys) {
    const current = cache.rows[key]!
    const next = map(current)
    if (next !== current) changed = true
    rows[key] = next
  }
  if (!changed) return cache
  return { keys: cache.keys, rows, budgets: cache.budgets }
}

/**
 * Remember `rows` for `key` when `key` is one of `keepKeys`, and evict the rest.
 * Returns the same cache when nothing changed.
 * A key outside the keep set is not stored (a prefetch that finished late).
 */
function sameBudgetSnapshot(
  current: MonthBudgetSnapshot | undefined,
  next: MonthBudgetSnapshot,
): boolean {
  return current != null && current.active === next.active && current.inactive === next.inactive
}

export function writeMonthCache(
  cache: MonthCache,
  key: number,
  rows: readonly ManualTransaction[],
  keepKeys: readonly number[],
  budgets: MonthBudgetSnapshot = EMPTY_MONTH_BUDGETS,
): MonthCache {
  const allowed = allowedKeys(keepKeys)
  const allow = new Set(allowed)
  if (!allow.has(key)) return retainMonthCache(cache, allowed)
  const storedRows = sortMonthRows(rows)
  const keys = cache.keys.filter((item) => allow.has(item) && item !== key)
  keys.push(key)
  const sameRows = cache.rows[key] === storedRows
  const sameBudgets = sameBudgetSnapshot(cache.budgets[key], budgets)
  const sameSet = cache.keys.length === keys.length && cache.keys.every((item) => allow.has(item))
  if (sameRows && sameBudgets && sameSet) return cache
  const nextRows: Record<number, readonly ManualTransaction[]> = {}
  const nextBudgets: Record<number, MonthBudgetSnapshot> = {}
  for (const item of keys) {
    nextRows[item] = item === key ? storedRows : cache.rows[item]!
    nextBudgets[item] = item === key ? budgets : (cache.budgets[item] ?? EMPTY_MONTH_BUDGETS)
  }
  return { keys, rows: nextRows, budgets: nextBudgets }
}

/**
 * The rows and totals Activity shows for one loaded month.
 * `rows` must already be newest-first (the cache stores them that way).
 * Date is not applied: the caller already loaded that month. Category, label,
 * account, budget, kind, ignored, and search match the list. Review-only is
 * not applied — changing months clears it. The review pill counts the filtered
 * rows before search, matching Activity. Totals still ignore review rows.
 */
export function shapeSortedMonthPreview(input: {
  rows: readonly ManualTransaction[]
  filters: ActivityFilters
  query: string
  budgets: readonly BudgetRecord[]
  /** Rows to keep. A month saved deep in its list needs more than the usual top. */
  limit?: number
}): MonthPreviewModel {
  const filtered = input.rows.filter((item) =>
    transactionMatchesFilters(item, input.filters, input.budgets as BudgetRecord[]),
  )
  const searched = filtered.filter((item) => transactionMatchesSearch(item, input.query))
  let reviewCount = 0
  for (const item of filtered) {
    if (item.confirmed === false && !item.ignored) reviewCount += 1
  }
  return {
    rows: searched.slice(0, input.limit ?? MONTH_PREVIEW_ROWS),
    totals: activityTotals(searched),
    reviewCount,
  }
}

export function shapeMonthPreview(input: {
  rows: readonly ManualTransaction[]
  filters: ActivityFilters
  query: string
  budgets: readonly BudgetRecord[]
  limit?: number
}): MonthPreviewModel {
  return shapeSortedMonthPreview({ ...input, rows: sortMonthRows(input.rows) })
}

export type PrefetchGate = {
  /** `loaded.generation` captured at the last invalidation. Seed waits for a newer one. */
  blockedGeneration: number
  /** Bumped on invalidate. In-flight neighbour fetches carry the epoch they started with. */
  epoch: number
}

export function invalidatePrefetchGate(
  gate: PrefetchGate,
  loadedGeneration: number | null,
): PrefetchGate {
  return {
    blockedGeneration: loadedGeneration == null ? gate.blockedGeneration : loadedGeneration,
    epoch: gate.epoch + 1,
  }
}

/**
 * The current month may be copied into the cache only after a reload that
 * landed since the last invalidation, and only once its budgets are in too.
 * Focus clears the cache and re-runs in the same turn as this check; the
 * generation block stops that turn from re-seeding the pre-edit rows.
 */
export function canSeedMonthCache(input: {
  enabled: boolean
  loaded: { rangeKey: number; generation: number } | null
  budgetsReady: boolean
  currentKey: number
  blockedGeneration: number
}): boolean {
  if (!input.enabled || !input.budgetsReady) return false
  const loaded = input.loaded
  if (!loaded || loaded.rangeKey !== input.currentKey) return false
  return loaded.generation > input.blockedGeneration
}

/** Neighbour fetches restart when this changes — not when `loaded` does. */
export function prefetchCancellationKey(cursor: string, epoch: number): string {
  return `${epoch}:${cursor}`
}

/** Neighbour months that are not cached yet. Never the current key. */
export function missingNeighbourKeys(
  cursor: string,
  cache: MonthCache,
  now = new Date(),
  maxCursor?: string | null,
): number[] {
  const neighbours = neighbourMonthRangeKeys(cursor, now, maxCursor)
  return [neighbours.previous, neighbours.next].filter(
    (key): key is number => key != null && readMonthEntry(cache, key) == null,
  )
}

/** A neighbour response may land only if its cursor and epoch are still current. */
export function acceptPrefetchResult(input: {
  startedEpoch: number
  startedCursor: string
  epoch: number
  cursor: string
  enabled: boolean
  key: number
  currentKey: number
  now?: Date
  maxCursor?: string | null
}): boolean {
  if (!input.enabled) return false
  if (input.startedEpoch !== input.epoch) return false
  if (input.startedCursor !== input.cursor) return false
  const neighbours = neighbourMonthRangeKeys(input.cursor, input.now, input.maxCursor)
  return monthCacheKeepKeys(input.currentKey, neighbours).includes(input.key)
}
