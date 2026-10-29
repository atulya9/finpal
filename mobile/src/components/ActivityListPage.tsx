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
  type ScrollMemory,
} from '../scrollMemory'
import type { ManualTransaction } from '../types'
import { ActivityHero, HeroSpacer, useHeroCollapse, type ActivityHeroProps } from './ActivityHero'

/** If the list never grows tall enough for the saved offset, restore to what it has after this. */
const RESTORE_WAIT_MS = 400

type Props = {
  /** `activityListKey` of this list. Offsets are remembered under it. */
  listKey: string
  memory: ScrollMemory
  /** The screen's handle on the list. Only the page that is mounted holds it. */
  listRef: { current: FlatList<ManualTransaction> | null }
  /** False while the month's rows load, as the list is empty and the totals are hidden. */
  rowsReady: boolean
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
 * month was left at, and settles the hero at an end when a scroll stops.
 */
export function ActivityListPage({
  listKey,
  memory,
  listRef,
  rowsReady,
  hero,
  header,
  empty,
  data,
  renderItem,
  contentContainerStyle,
}: Props) {
  // Where this month was left, read once. The hero starts there too, so a page
  // that mounts scrolled does not first show the open hero.
  const [initialOffset] = useState(() => (rowsReady ? memory.read(listKey) : 0))
  // Draw the rows that reach the saved offset on the first pass, so it is not blank there.
  const initialRows = initialOffset > 0 ? previewRowLimit(initialOffset) : undefined
  const collapse = useHeroCollapse(initialOffset, hero.budget !== null)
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
  const restore = useRef({ done: false, rowsReady })
  restore.current.rowsReady = rowsReady

  // One scroll to the saved offset, once the rows are in and the list is tall
  // enough to reach it. The list only estimates the rows it has not drawn, so
  // the first sizes can be short; `force` (the timer) takes what it has.
  const attemptRestore = useCallback(
    (force: boolean) => {
      const state = restore.current
      if (state.done || !state.rowsReady) return
      const { content, viewport } = sizes.current
      if (content <= 0 || viewport <= 0) return
      const saved = memory.read(listKey)
      if (saved < SCROLL_TOP_EPSILON) {
        state.done = true
        return
      }
      if (!force && content - viewport < saved) return
      state.done = true
      const target = clampScrollOffset(saved, content, viewport)
      collapse.scrollY.value = target
      ownRef.current?.scrollToOffset({ offset: target, animated: false })
    },
    [collapse.scrollY, listKey, memory],
  )
  useEffect(() => {
    if (!rowsReady) return
    const timer = setTimeout(() => attemptRestore(true), RESTORE_WAIT_MS)
    return () => clearTimeout(timer)
  }, [attemptRestore, rowsReady])

  const cancelRestore = useCallback(() => {
    // A finger on the list beats a restore that has not landed yet.
    restore.current.done = true
  }, [])
  const remember = useCallback(
    (offset: number) => {
      memory.save(listKey, offset)
    },
    [listKey, memory],
  )
  const snapTo = useCallback(
    (target: number) => {
      // The animated scroll may not report an end on every platform.
      memory.save(listKey, target)
      ownRef.current?.scrollToOffset({ offset: target, animated: true })
    },
    [listKey, memory],
  )

  const settle = (offset: number, maxOffset: number) => {
    'worklet'
    const range = heroCollapseRange(collapse.expandedHeight.value, collapse.collapsedHeight.value)
    const target = decideHeroSnap(offset, range, maxOffset)
    if (target !== null) runOnJS(snapTo)(target)
  }
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      collapse.scrollY.value = event.contentOffset.y
    },
    onBeginDrag: () => {
      runOnJS(cancelRestore)()
    },
    onEndDrag: (event) => {
      runOnJS(remember)(event.contentOffset.y)
      // A fling keeps going; the momentum end settles it.
      if (dragEndSettlesNow(event.velocity?.y)) {
        settle(event.contentOffset.y, event.contentSize.height - event.layoutMeasurement.height)
      }
    },
    onMomentumEnd: (event) => {
      runOnJS(remember)(event.contentOffset.y)
      settle(event.contentOffset.y, event.contentSize.height - event.layoutMeasurement.height)
    },
  })

  return (
    <View style={styles.page}>
      <Animated.FlatList
        ref={setRefs}
        data={data}
        keyExtractor={keyOf}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={initialRows}
        contentOffset={initialOffset > 0 ? { x: 0, y: initialOffset } : undefined}
        onContentSizeChange={(_width: number, height: number) => {
          sizes.current.content = height
          attemptRestore(false)
        }}
        onLayout={(event: LayoutChangeEvent) => {
          sizes.current.viewport = event.nativeEvent.layout.height
          attemptRestore(false)
        }}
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
      <ActivityHero collapse={collapse} {...hero} />
    </View>
  )
}

function keyOf(item: ManualTransaction): string {
  return item.id
}

const styles = StyleSheet.create({
  page: { flex: 1 },
})
