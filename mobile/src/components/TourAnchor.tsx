import {
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { useTour } from '../TourContext'

type Props = {
  id: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/** Measure an existing view while a tour step points at `id`. */
export function useReportTourAnchor(
  id: string,
  ref: RefObject<View | null>,
  watch?: unknown,
) {
  const { step, reportAnchor, clearAnchor } = useTour()
  const active = step?.anchor === id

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

  useEffect(() => {
    if (!active) return
    measure()
    const timers = [50, 300, 700].map((ms) => setTimeout(measure, ms))
    // Lists load, banners come and go, and scroll views move after the first
    // measure. Keep following while the step shows; equal rects are ignored.
    const follow = setInterval(measure, 500)
    return () => {
      timers.forEach(clearTimeout)
      clearInterval(follow)
    }
  }, [active, measure, watch])

  useEffect(() => {
    if (!active) return
    return () => clearAnchor(id)
  }, [active, clearAnchor, id])

  return measure
}

/** Reports this view’s window frame while a tour step points at `id`. */
export function TourAnchor({ id, children, style }: Props) {
  const ref = useRef<View>(null)
  const measure = useReportTourAnchor(id, ref)
  return (
    <View ref={ref} collapsable={false} onLayout={measure} style={style}>
      {children}
    </View>
  )
}
