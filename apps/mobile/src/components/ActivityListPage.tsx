import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import {
  StyleSheet,
  View,
  type FlatList,
  type LayoutChangeEvent,
  type ListRenderItem,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Animated, { runOnJS, useAnimatedScrollHandler } from 'react-native-reanimated'
import { decideHeroSnap, dragEndSettlesNow, heroCollapseRange } from '../heroCollapse'
import {
  SCROLL_TOP_EPSILON,
  clampScrollOffset,
  previewRowLimit,
  type ScrollMemoryView,
} from '../scrollMemory'
import type { ManualTransaction } from '../types'
import { ActivityHero, HeroSpacer, useHeroCollapse, type ActivityHeroProps } from './ActivityHero'

/** If the list never grows tall enough for the saved offset, restore to what it has after this. */
const RESTORE_WAIT_MS = 400
/** After a fling-looking release, how long to wait for the list to start coasting before settling. */
const MOMENTUM_WAIT_MS = 150

type Props = {
  /** `activityListKey` of this list. Offsets are remembered under it. */
  listKey: string
  memory: ScrollMemoryView
  /** The screen's handle on the list. Only the page that is mounted holds it. */
  listRef: { current: FlatList<ManualTransaction> | null }
  /** False while the month's rows load, as the list is empty and the totals are hidden. */
  rowsReady: boolean
  /** Bumped by the screen to open this page at the top: it forgets its offset and scrolls up. */
  topSignal: number
  /** Do not restore a saved offset: something in the list header must be in view. */
  skipRestore: boolean
  hero: Omit<ActivityHeroProps, 'collapse'>
  /** Everything between the hero and the rows: hints, review banner, budgets. */
  header: ReactNode
  empty: ReactElement
  data: readonly ManualTransaction[]
  renderItem: ListRenderItem<ManualTransaction>
  contentContainerStyle: StyleProp<ViewStyle>
}

/**
 * One month's page: the list, and the hero that shrinks over it as it scrolls.
 * The page owns its scroll value, so a month sliding in (or out) during a
 * swipe carries its own hero and bar with it. It also restores the offset the
 * month was left at, and settles the hero at an end whenever the list is at
 * rest part-way through the collapse, however it got there.
 */
export function ActivityListPage({
  listKey,
  memory,
  listRef,
  rowsReady,
  topSignal,
  skipRestore,
  hero,
  header,
  empty,
  data,
  renderItem,
  contentContainerStyle,
}: Props) {
  // Where this month was left, read once even if its rows are still loading, so
  // the hero starts where it will end. The list itself only starts there when
  // it has rows to show.
  const [initialOffset] = useState(() => (skipRestore ? 0 : memory.read(listKey)))
  const [startedReady] = useState(rowsReady)
  // Draw the rows that reach the saved offset on the first pass, so it is not blank there.
  const initialRows = initialOffset > 0 ? previewRowLimit(initialOffset) : undefined
  const collapse = useHeroCollapse(initialOffset, hero.budget !== null)
  // An unpinned hero scrolls away whole: there is no bar to settle at.
  const pinTotals = hero.pinned !== false
  const ownRef = useRef<FlatList<ManualTransaction> | null>(null)
  const setRefs = useCallback(
    (instance: FlatList<ManualTransaction> | null) => {
      const previous = ownRef.current
      ownRef.current = instance
      if (instance) listRef.current = instance
      else if (listRef.current === previous) listRef.current = null
    },
    [listRef],
  )

  const sizes = useRef({ content: 0, viewport: 0 })
  const restore = useRef({ done: false, rowsReady, skip: skipRestore })
  restore.current.rowsReady = rowsReady
  restore.current.skip = skipRestore
  /** A finger is down, or the list is coasting. The hero is not settled meanwhile. */
  const moving = useRef(false)
  const momentumTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearMomentumTimer = useCallback(() => {
    if (momentumTimer.current) clearTimeout(momentumTimer.current)
    momentumTimer.current = null
  }, [])

  const scrollTo = useCallback(
    (target: number, animated: boolean) => {
      // The scroll may not report an end on every platform, so save the target here.
      memory.save(listKey, target)
      if (!animated) collapse.scrollY.value = target
      ownRef.current?.scrollToOffset({ offset: target, animated })
    },
    [collapse.scrollY, listKey, memory],
  )
  const snapTo = useCallback((target: number) => scrollTo(target, true), [scrollTo])

  // The hero must never be left half-way. A drag settles it, but so must a
  // restore that landed inside the range, and content that shrinks under it
  // (a filter toggle, a deleted row), or a bar that changes height.
  const reconcile = useCallback(
    (animated: boolean) => {
      if (moving.current) return
      const { content, viewport } = sizes.current
      if (content <= 0 || viewport <= 0) return
      if (!pinTotals) return
      const range = heroCollapseRange(collapse.expandedHeight.value, collapse.collapsedHeight.value)
      const target = decideHeroSnap(collapse.scrollY.value, range, content - viewport)
      if (target !== null) scrollTo(target, animated)
    },
    [collapse.collapsedHeight, collapse.expandedHeight, collapse.scrollY, pinTotals, scrollTo],
  )

  // One scroll to the saved offset, once the rows are in and the list is tall
  // enough to reach it. The list only estimates the rows it has not drawn, so
  // the first sizes can be short; `force` (the timer) takes what it has.
  const attemptRestore = useCallback(
    (force: boolean) => {
      const state = restore.current
      if (state.done || !state.rowsReady) return
      const { content, viewport } = sizes.current
      if (content <= 0 || viewport <= 0) return
      const saved = state.skip ? 0 : memory.read(listKey)
      if (saved < SCROLL_TOP_EPSILON) {
        state.done = true
        return
      }
      if (!force && content - viewport < saved) return
      state.done = true
      const target = clampScrollOffset(saved, content, viewport)
      collapse.scrollY.value = target
      ownRef.current?.scrollToOffset({ offset: target, animated: false })
      // A clamped offset can land inside the collapse range.
      reconcile(false)
    },
    [collapse.scrollY, listKey, memory, reconcile],
  )
  useEffect(() => {
    if (!rowsReady) return
    const timer = setTimeout(() => attemptRestore(true), RESTORE_WAIT_MS)
    return () => clearTimeout(timer)
  }, [attemptRestore, rowsReady])
  // A different bar height (a budget filter, a font change) moves the end of the range.
  useEffect(() => {
    if (restore.current.done) reconcile(true)
  }, [collapse.bar.height, reconcile])

  // The screen asked for the top: a manual add, a tour step in the header, a
  // jump by route params, a second tap on the tab. Works at offset 0 too,
  // where there is no scroll event to bring the hero back in step.
  const lastTopSignal = useRef(topSignal)
  useEffect(() => {
    if (lastTopSignal.current === topSignal) return
    lastTopSignal.current = topSignal
    restore.current.done = true
    clearMomentumTimer()
    memory.forget(listKey)
    collapse.scrollY.value = 0
    ownRef.current?.scrollToOffset({ offset: 0, animated: false })
  }, [clearMomentumTimer, collapse.scrollY, listKey, memory, topSignal])

  // Leaving the page (a month swap, a new range) keeps where it stopped. Not
  // before a restore finished, or a page that never got there would save the top.
  useEffect(() => {
    const state = restore.current
    return () => {
      clearMomentumTimer()
      if (state.done) memory.save(listKey, collapse.scrollY.value)
    }
  }, [clearMomentumTimer, collapse.scrollY, listKey, memory])

  const beginDrag = useCallback(() => {
    // A finger on the list beats a restore that has not landed yet.
    restore.current.done = true
    moving.current = true
    clearMomentumTimer()
  }, [clearMomentumTimer])
  const endDrag = useCallback(
    (settlesNow: boolean) => {
      if (settlesNow) {
        moving.current = false
        return
      }
      // A fling follows and its momentum end settles the hero. If the list
      // never starts coasting there is no such event, so settle here instead.
      clearMomentumTimer()
      momentumTimer.current = setTimeout(() => {
        momentumTimer.current = null
        moving.current = false
        reconcile(true)
      }, MOMENTUM_WAIT_MS)
    },
    [clearMomentumTimer, reconcile],
  )
  const beginMomentum = useCallback(() => {
    moving.current = true
    clearMomentumTimer()
  }, [clearMomentumTimer])
  const endMomentum = useCallback(() => {
    moving.current = false
  }, [])
  const remember = useCallback(
    (offset: number) => {
      memory.save(listKey, offset)
    },
    [listKey, memory],
  )

  const settle = (offset: number, maxOffset: number) => {
    'worklet'
    if (!pinTotals) return
    const range = heroCollapseRange(collapse.expandedHeight.value, collapse.collapsedHeight.value)
    const target = decideHeroSnap(offset, range, maxOffset)
    if (target !== null) runOnJS(snapTo)(target)
  }
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const previous = collapse.scrollY.value
      collapse.scrollY.value = event.contentOffset.y
      // The status bar tap scrolls to the top without a momentum end.
      if (event.contentOffset.y <= 0 && previous > 0) runOnJS(remember)(0)
    },
    onBeginDrag: () => {
      runOnJS(beginDrag)()
    },
    onEndDrag: (event) => {
      const maxOffset = event.contentSize.height - event.layoutMeasurement.height
      runOnJS(remember)(event.contentOffset.y)
      // A fling keeps going; the momentum end settles it. At the top or bottom
      // there is nothing to coast to, so settle now.
      const settlesNow = dragEndSettlesNow(event.velocity?.y, event.contentOffset.y, maxOffset)
      runOnJS(endDrag)(settlesNow)
      if (settlesNow) settle(event.contentOffset.y, maxOffset)
    },
    onMomentumBegin: () => {
      runOnJS(beginMomentum)()
    },
    onMomentumEnd: (event) => {
      runOnJS(remember)(event.contentOffset.y)
      runOnJS(endMomentum)()
      settle(event.contentOffset.y, event.contentSize.height - event.layoutMeasurement.height)
    },
  })

  const onContentSizeChange = (_width: number, height: number) => {
    sizes.current.content = height
    attemptRestore(false)
    if (restore.current.done) reconcile(true)
  }
  const onLayout = (event: LayoutChangeEvent) => {
    sizes.current.viewport = event.nativeEvent.layout.height
    attemptRestore(false)
    if (restore.current.done) reconcile(true)
  }

  return (
    <View style={styles.page}>
      {/* First, so a screen reader meets the month and totals before the rows. It is drawn on top by zIndex. */}
      <ActivityHero collapse={collapse} {...hero} />
      <Animated.FlatList
        ref={setRefs}
        data={data}
        keyExtractor={keyOf}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={initialRows}
        contentOffset={startedReady && initialOffset > 0 ? { x: 0, y: initialOffset } : undefined}
        onContentSizeChange={onContentSizeChange}
        onLayout={onLayout}
        contentContainerStyle={contentContainerStyle}
        ListHeaderComponent={
          <View>
            <HeroSpacer totals={hero.totals} caption={hero.caption} />
            {header}
          </View>
        }
        ListEmptyComponent={empty}
        renderItem={renderItem}
      />
    </View>
  )
}

function keyOf(item: ManualTransaction): string {
  return item.id
}

const styles = StyleSheet.create({
  page: { flex: 1 },
})
