import { useRef, useState, type MutableRefObject } from 'react'
import type {
  GestureResponderEvent,
  LayoutChangeEvent,
  PanResponderGestureState,
  ScrollView,
  View,
} from 'react-native'
import { moveRow, targetIndex } from './reorder'
import { space, touchMin } from './theme'

type DragSession = {
  id: string
  grabOffsetY: number
  startOrder: string
}

/**
 * Drag-to-reorder for a ScrollView of rows: a floating copy follows the finger,
 * rows swap as it passes their midpoints, and the list scrolls near its edges.
 * `commit` updates the rows live; `persist` saves once the drag ends.
 */
export function useDragReorder<T extends { id: string }>({
  itemsRef,
  commit,
  persist,
  disabled,
}: {
  itemsRef: MutableRefObject<T[]>
  commit: (next: T[]) => void
  persist: (next: T[]) => void
  disabled: boolean
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [floatTop, setFloatTop] = useState(0)
  const layouts = useRef(new Map<string, { y: number; height: number }>())
  const dragRef = useRef<DragSession | null>(null)
  const scrollRef = useRef<ScrollView>(null)
  const listWrapRef = useRef<View>(null)
  const rootRef = useRef<View>(null)
  const scrollY = useRef(0)
  const contentHeight = useRef(0)
  const listPageY = useRef(0)
  const listHeight = useRef(0)
  const rootPageY = useRef(0)

  function measureList() {
    listWrapRef.current?.measureInWindow((_x, y, _w, h) => {
      listPageY.current = y
      listHeight.current = h
    })
  }

  function measureRoot() {
    rootRef.current?.measureInWindow((_x, y) => {
      rootPageY.current = y
    })
  }

  const order = () => itemsRef.current.map((row) => row.id).join()

  function startDrag(item: T, e: GestureResponderEvent, row: View | null) {
    if (disabled) return
    const pageY = e.nativeEvent.pageY
    const session = { id: item.id, grabOffsetY: 28, startOrder: order() }
    dragRef.current = session
    setDraggingId(item.id)
    setFloatTop(pageY - session.grabOffsetY)
    measureRoot()
    measureList()
    row?.measureInWindow((_x, y) => {
      if (dragRef.current !== session) return
      session.grabOffsetY = pageY - y
      setFloatTop(y)
    })
  }

  function moveDrag(e: GestureResponderEvent, g: PanResponderGestureState) {
    const session = dragRef.current
    if (!session) return
    const pageY = g.moveY || e.nativeEvent.pageY
    setFloatTop(pageY - session.grabOffsetY)

    const contentY = pageY - listPageY.current + scrollY.current
    const items = itemsRef.current
    const from = items.findIndex((item) => item.id === session.id)
    if (from < 0) return
    const to = targetIndex(contentY, items, from, layouts.current, space.sm, touchMin + space.sm)
    const next = moveRow(items, from, to)
    if (next !== items) commit(next)

    const yInList = pageY - listPageY.current
    const edge = 52
    let nextY = scrollY.current
    if (yInList < edge) nextY -= 18
    else if (yInList > listHeight.current - edge) nextY += 18
    else return
    scrollY.current = Math.max(0, Math.min(nextY, contentHeight.current - listHeight.current))
    scrollRef.current?.scrollTo({ y: scrollY.current, animated: false })
  }

  function endDrag() {
    const session = dragRef.current
    dragRef.current = null
    setDraggingId(null)
    // A tap on the grip is a zero-length drag: nothing to save.
    if (session && session.startOrder !== order()) persist(itemsRef.current)
  }

  /** Screen-reader move up / down. */
  function move(id: string, offset: number) {
    if (disabled || dragRef.current) return
    const items = itemsRef.current
    const from = items.findIndex((item) => item.id === id)
    const next = moveRow(items, from, from + offset)
    if (next === items) return
    commit(next)
    persist(next)
  }

  return {
    draggingId,
    isDragging: () => dragRef.current !== null,
    /** Top of the floating row, relative to the element holding `rootRef`. */
    floatTop: floatTop - rootPageY.current,
    rootRef,
    listWrapRef,
    scrollRef,
    measureRoot,
    measureList,
    scrollProps: {
      scrollEnabled: draggingId === null,
      onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        scrollY.current = e.nativeEvent.contentOffset.y
      },
      onContentSizeChange: (_w: number, h: number) => {
        contentHeight.current = h
      },
      scrollEventThrottle: 16,
    },
    rowLayout: (id: string) => (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout
      layouts.current.set(id, { y, height })
    },
    startDrag,
    moveDrag,
    endDrag,
    move,
  }
}
