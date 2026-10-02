import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native'
import type { TabParamList } from './navigation'
import {
  TOURS,
  currentPlaceKey,
  stepAfter,
  tourIndexForRoute,
  tourPlaceKey,
  type TourId,
  type TourStep,
} from './tour'

export type TourRect = {
  x: number
  y: number
  width: number
  height: number
}

type AnchoredRect = TourRect & { id: string }

type ActiveTour = {
  id: TourId
  index: number
}

type TourContextValue = {
  step: TourStep | null
  title: string
  index: number
  count: number
  anchorRect: TourRect | null
  onPlace: boolean
  start: (id: TourId) => void
  next: () => void
  back: () => void
  /** Close the tour. `home` returns to the tutorial list. */
  finish: (home: boolean) => void
  reportAnchor: (id: string, rect: TourRect) => void
  clearAnchor: (id: string) => void
}

const TourContext = createContext<TourContextValue | null>(null)

function sameRect(a: TourRect, b: TourRect): boolean {
  return (
    Math.abs(a.x - b.x) < 1 &&
    Math.abs(a.y - b.y) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1
  )
}

export function TourProvider({
  navigationRef,
  children,
}: {
  navigationRef: NavigationContainerRefWithCurrent<TabParamList>
  children: ReactNode
}) {
  const [active, setActive] = useState<ActiveTour | null>(null)
  const [rect, setRect] = useState<AnchoredRect | null>(null)
  const [routeKey, setRouteKey] = useState<string | null>(null)
  const activeRef = useRef<ActiveTour | null>(null)
  activeRef.current = active
  // Next and Back set this while navigation is still on the previous screen.
  // Following the route in that window would jump forward and undo Back.
  const suppressFollow = useRef(false)
  const routeKeyRef = useRef<string | null>(null)
  routeKeyRef.current = routeKey

  const step = active ? (TOURS[active.id].steps[active.index] ?? null) : null
  const placeRef = useRef(step?.place)
  placeRef.current = step?.place
  const anchorIdRef = useRef(step?.anchor)
  anchorIdRef.current = step?.anchor
  const placeKey = step ? tourPlaceKey(step.place) : ''

  useEffect(() => {
    const sync = () => {
      if (!navigationRef.isReady()) return
      setRouteKey(currentPlaceKey(navigationRef.getRootState()))
    }
    sync()
    return navigationRef.addListener('state', sync)
  }, [navigationRef])

  useEffect(() => {
    const place = placeRef.current
    if (!place || !placeKey || !navigationRef.isReady()) return
    // Already on this screen: navigating again would remount a create form.
    if (currentPlaceKey(navigationRef.getRootState()) === placeKey) return
    if (place.tab === 'Add') {
      navigationRef.navigate('Add')
      return
    }
    if (place.tab === 'Activity') {
      navigationRef.navigate('Activity', { screen: 'ActivityHome' })
      return
    }
    if (place.screen === 'AccountEditor') {
      navigationRef.navigate('Settings', {
        screen: 'AccountEditor',
        params: { kind: 'create' },
      })
      return
    }
    if (place.screen === 'BudgetEditor') {
      navigationRef.navigate('Settings', {
        screen: 'BudgetEditor',
        params: { kind: 'create' },
      })
      return
    }
    navigationRef.navigate('Settings', { screen: place.screen })
  }, [placeKey, navigationRef])

  useLayoutEffect(() => {
    if (!routeKey) return
    if (suppressFollow.current) {
      if (routeKey === placeKey) suppressFollow.current = false
      return
    }
    const cur = activeRef.current
    if (!cur) return
    const jump = tourIndexForRoute(TOURS[cur.id].steps, cur.index, routeKey)
    if (jump == null) return
    setRect(null)
    setActive({ id: cur.id, index: jump })
  }, [routeKey, placeKey])

  const finish = useCallback(
    (home: boolean) => {
      suppressFollow.current = false
      setRect(null)
      setActive(null)
      if (home && navigationRef.isReady()) {
        navigationRef.navigate('Settings', { screen: 'Tutorial' })
      }
    },
    [navigationRef],
  )

  const start = useCallback((id: TourId) => {
    suppressFollow.current = false
    setRect(null)
    setActive({ id, index: 0 })
  }, [])

  const holdFollow = useCallback((id: TourId, index: number) => {
    const dest = TOURS[id].steps[index]
    const destKey = dest ? tourPlaceKey(dest.place) : ''
    suppressFollow.current = destKey !== (routeKeyRef.current ?? '')
  }, [])

  const next = useCallback(() => {
    const cur = activeRef.current
    if (!cur) return
    const moved = stepAfter(cur.index, TOURS[cur.id].steps.length, 'next')
    setRect(null)
    if (!('index' in moved)) {
      suppressFollow.current = false
      setActive(null)
      return
    }
    holdFollow(cur.id, moved.index)
    setActive({ id: cur.id, index: moved.index })
  }, [holdFollow])

  const back = useCallback(() => {
    const cur = activeRef.current
    if (!cur) return
    const moved = stepAfter(cur.index, TOURS[cur.id].steps.length, 'back')
    setRect(null)
    if (!('index' in moved)) {
      suppressFollow.current = false
      setActive(null)
      if (navigationRef.isReady()) {
        navigationRef.navigate('Settings', { screen: 'Tutorial' })
      }
      return
    }
    holdFollow(cur.id, moved.index)
    setActive({ id: cur.id, index: moved.index })
  }, [holdFollow, navigationRef])

  const reportAnchor = useCallback((id: string, nextRect: TourRect) => {
    if (anchorIdRef.current !== id) return
    setRect((prev) => {
      if (prev && prev.id === id && sameRect(prev, nextRect)) return prev
      return { ...nextRect, id }
    })
  }, [])

  const clearAnchor = useCallback((id: string) => {
    setRect((prev) => (prev?.id === id ? null : prev))
  }, [])

  const value = useMemo<TourContextValue>(
    () => ({
      step,
      title: active ? TOURS[active.id].title : '',
      index: active?.index ?? 0,
      count: active ? TOURS[active.id].steps.length : 0,
      anchorRect: rect,
      onPlace: routeKey === placeKey && placeKey !== '',
      start,
      next,
      back,
      finish,
      reportAnchor,
      clearAnchor,
    }),
    [
      step,
      active,
      rect,
      routeKey,
      placeKey,
      start,
      next,
      back,
      finish,
      reportAnchor,
      clearAnchor,
    ],
  )

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext)
  if (!ctx) throw new Error('useTour must be used within TourProvider')
  return ctx
}
