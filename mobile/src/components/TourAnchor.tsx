import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'
import { NavigationContext } from '@react-navigation/native'
import { useTour, type TourRect } from '../TourContext'

type Props = {
  id: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
  /** `box-none` lets a drag that starts between the children pass to the view behind. */
  pointerEvents?: ViewProps['pointerEvents']
}

/** Measure an existing view while a tour step points at `id`. */
export function useReportTourAnchor(id: string, ref: RefObject<View | null>, watch?: unknown) {
  const { step, reportAnchor, clearAnchor } = useTour()
  // A screen under another in its stack keeps its anchors mounted. Only the
  // focused copy reports, or two rects take turns. Outside a screen: always on.
  const navigation = useContext(NavigationContext)
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true)
  useEffect(() => {
    if (!navigation) return
    setFocused(navigation.isFocused())
    const onFocus = navigation.addListener('focus', () => setFocused(true))
    const onBlur = navigation.addListener('blur', () => setFocused(false))
    return () => {
      onFocus()
      onBlur()
    }
  }, [navigation])
  const active = step?.anchor === id && focused

  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      // Gone (a banner closed): drop the hole rather than leave it behind.
      if (width < 1 || height < 1) {
        clearAnchor(id)
        return
      }
      reportAnchor(id, { x, y, width, height })
    })
  }, [clearAnchor, id, ref, reportAnchor])

  // Following reads can land mid-frame and come back a row off for one tick.
  // Move the hole only once two reads in a row agree.
  const lastRead = useRef<TourRect | null>(null)
  const follow = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      const read = { x, y, width, height }
      const prev = lastRead.current
      lastRead.current = read
      if (!prev || !sameRead(prev, read)) return
      if (width < 1 || height < 1) clearAnchor(id)
      else reportAnchor(id, read)
    })
  }, [clearAnchor, id, ref, reportAnchor])

  useEffect(() => {
    if (!active) return
    lastRead.current = null
    measure()
    const timers = [50, 300, 700].map((ms) => setTimeout(measure, ms))
    // Lists load, banners come and go, and scroll views move after the first
    // measure. Keep following while the step shows; equal rects are ignored.
    const timer = setInterval(follow, 250)
    return () => {
      timers.forEach(clearTimeout)
      clearInterval(timer)
    }
  }, [active, follow, measure, watch])

  useEffect(() => {
    if (!active) return
    return () => clearAnchor(id)
  }, [active, clearAnchor, id])

  return measure
}

function sameRead(a: TourRect, b: TourRect): boolean {
  return (
    Math.abs(a.x - b.x) < 1 &&
    Math.abs(a.y - b.y) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1
  )
}

/** Reports this view’s window frame while a tour step points at `id`. */
export function TourAnchor({ id, children, style, pointerEvents }: Props) {
  const ref = useRef<View>(null)
  const measure = useReportTourAnchor(id, ref)
  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={measure}
      style={style}
      pointerEvents={pointerEvents}
    >
      {children}
    </View>
  )
}
