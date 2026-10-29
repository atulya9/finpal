import { useCallback, useEffect, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  acceptPrefetchResult,
  budgetViewedMonthForKey,
  canSeedMonthCache,
  emptyMonthCache,
  invalidateMonthCache,
  invalidatePrefetchGate,
  mapMonthCache,
  missingNeighbourKeys,
  monthCacheKeepKeys,
  neighbourMonthRangeKeys,
  rangeForMonthKey,
  readMonthEntry,
  writeMonthCache,
  type MonthBudgetSnapshot,
  type MonthCache,
  type MonthCacheEntry,
  type PrefetchGate,
} from './monthPreview'
import { loadAllBudgetProgress, loadTransactions } from './storage'
import type { ManualTransaction } from './types'

type Loaded = {
  rows: readonly ManualTransaction[]
  rangeKey: number
  /** Bumped when a storage reload lands. Cache hits keep the current value. */
  generation: number
} | null

/**
 * Keeps the current month and its neighbours loaded, rows and budget progress
 * together. `refreshKey` and a focus (the same signals as Activity's reload)
 * drop the cache and refuse to re-seed until a newer `loaded.generation` lands,
 * so a swipe away and back cannot commit the pre-edit rows.
 * Neighbour fetches are cancelled when the cursor or that invalidation epoch
 * changes, not when `loaded` changes identity.
 * Callers commit a cache hit onto the visible rows and budgets themselves.
 */
export function useMonthPrefetch(input: {
  enabled: boolean
  cursor: string
  currentKey: number
  /** Latest month with a transaction (`YYYY-MM`); the forward limit when past this month. */
  maxCursor: string | null
  refreshKey: number
  loaded: Loaded
  /** Null until the current month's budget window is the one on screen. */
  budgets: MonthBudgetSnapshot | null
}): {
  cache: MonthCache
  read: (key: number) => MonthCacheEntry | null
  /** Patch every cached month after a local edit (ignore, delete). */
  patch: (map: (rows: readonly ManualTransaction[]) => readonly ManualTransaction[]) => void
} {
  const [focusNonce, setFocusNonce] = useState(0)
  const [cache, setCache] = useState<MonthCache>(emptyMonthCache)
  const [gateEpoch, setGateEpoch] = useState(0)
  const cacheRef = useRef(cache)
  const gateRef = useRef<PrefetchGate>({ blockedGeneration: 0, epoch: 0 })
  // Generation last observed by an effect. Invalidation blocks this, not a
  // reload that landed in the same turn (that one is safe to seed).
  const committedGen = useRef<number | null>(null)
  const inputRef = useRef(input)
  inputRef.current = input

  const publish = useCallback((next: MonthCache) => {
    cacheRef.current = next
    setCache((curr) => (curr === next ? curr : next))
  }, [])

  const read = useCallback((key: number) => readMonthEntry(cacheRef.current, key), [])

  const patch = useCallback(
    (map: (rows: readonly ManualTransaction[]) => readonly ManualTransaction[]) => {
      publish(mapMonthCache(cacheRef.current, map))
    },
    [publish],
  )

  useFocusEffect(
    useCallback(() => {
      setFocusNonce((nonce) => nonce + 1)
    }, []),
  )

  useEffect(() => {
    const next = invalidatePrefetchGate(gateRef.current, committedGen.current)
    gateRef.current = next
    setGateEpoch(next.epoch)
    if (cacheRef.current.keys.length === 0) return
    publish(invalidateMonthCache())
  }, [input.refreshKey, focusNonce, publish])

  useEffect(() => {
    const { enabled, cursor, currentKey, loaded, budgets } = input
    const seed = canSeedMonthCache({
      enabled,
      loaded,
      budgetsReady: budgets != null,
      currentKey,
      blockedGeneration: gateRef.current.blockedGeneration,
    })
    if (seed) {
      const keep = monthCacheKeepKeys(
        currentKey,
        neighbourMonthRangeKeys(cursor, undefined, input.maxCursor),
      )
      const seeded = writeMonthCache(cacheRef.current, currentKey, loaded!.rows, keep, budgets!)
      if (seeded !== cacheRef.current) publish(seeded)
    }
    // After the invalidate effect above has snapshotted the previous generation.
    if (loaded) committedGen.current = loaded.generation
  }, [
    input.enabled,
    input.cursor,
    input.currentKey,
    input.maxCursor,
    input.loaded,
    input.budgets,
    input.refreshKey,
    focusNonce,
    publish,
  ])

  // A limit change that leaves these two alone must not cancel in-flight fetches.
  const { previous: previousKey, next: nextKey } = neighbourMonthRangeKeys(
    input.cursor,
    undefined,
    input.maxCursor,
  )

  useEffect(() => {
    if (!input.enabled) return
    const startedEpoch = gateRef.current.epoch
    const startedCursor = input.cursor
    const missing = missingNeighbourKeys(
      startedCursor,
      cacheRef.current,
      undefined,
      input.maxCursor,
    )
    if (missing.length === 0) return

    let cancelled = false
    for (const key of missing) {
      const span = rangeForMonthKey(key)
      const viewed = budgetViewedMonthForKey(key)
      void Promise.all([
        loadTransactions({ from: span.from, to: span.to }),
        loadAllBudgetProgress(undefined, viewed),
      ]).then(
        ([rows, progress]) => {
          if (cancelled) return
          const latest = inputRef.current
          const gate = gateRef.current
          if (
            !acceptPrefetchResult({
              startedEpoch,
              startedCursor,
              epoch: gate.epoch,
              cursor: latest.cursor,
              enabled: latest.enabled,
              key,
              currentKey: latest.currentKey,
              maxCursor: latest.maxCursor,
            })
          )
            return
          const stillKeep = monthCacheKeepKeys(
            latest.currentKey,
            neighbourMonthRangeKeys(latest.cursor, undefined, latest.maxCursor),
          )
          publish(
            writeMonthCache(cacheRef.current, key, rows, stillKeep, {
              active: progress.active,
              inactive: progress.inactive,
            }),
          )
        },
        () => {},
      )
    }
    return () => {
      cancelled = true
    }
    // `loaded` is intentionally not a dependency: a reload must not cancel
    // neighbour fetches that are already in flight. Cursor, the neighbour keys and
    // the invalidation epoch do.
  }, [input.enabled, input.cursor, input.currentKey, previousKey, nextKey, gateEpoch, publish])

  return { cache, read, patch }
}
