import { useEffect, useState } from 'react'
import { defaultActivityLayout, type ActivityCard } from './activityCards'
import { loadActivityLayout } from './db/activityCards'

/** The last layout read or saved, so a remount paints it at once instead of the default. */
let lastLayout: ActivityCard[] | null = null
const listeners = new Set<(cards: ActivityCard[]) => void>()
/** Bumped on every publish, so a read that started before one does not overwrite it. */
let generation = 0

/** Tell every mounted Activity about a layout that was just saved, without a reload. */
export function publishActivityLayout(cards: ActivityCard[]): void {
  generation += 1
  lastLayout = cards
  for (const listener of listeners) listener(cards)
}

/**
 * Activity's saved cards. Re-read whenever `refreshKey` changes (a restore),
 * and replaced at once when the cards screen saves. Until the first read it is
 * the default layout, which is what an unchanged ledger stores anyway.
 */
export function useActivityLayout(refreshKey: number): ActivityCard[] {
  const [layout, setLayout] = useState<ActivityCard[]>(() => lastLayout ?? defaultActivityLayout())
  useEffect(() => {
    listeners.add(setLayout)
    return () => {
      listeners.delete(setLayout)
    }
  }, [])
  useEffect(() => {
    const startedAt = generation
    loadActivityLayout()
      .then((cards) => {
        if (generation === startedAt) publishActivityLayout(cards)
      })
      .catch(() => {
        // Keep what is on screen: a layout that fails to load must not blank Activity.
      })
  }, [refreshKey])
  return layout
}
