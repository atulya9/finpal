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
import {
  StackActions,
  type NavigationContainerRefWithCurrent,
  type NavigationState,
} from '@react-navigation/native'
import type { TabParamList } from './navigation'
import { updateSettings } from './storage'
import {
  TOURS,
  currentPlaceKey,
  indexAfterEvent,
  stepAfter,
  tourIndexForRoute,
  tourPlaceKey,
  type TourEvent,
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
  /** Started from Customize → Tours, so closing goes back there. */
  fromList: boolean
}

type TourContextValue = {
  step: TourStep | null
  tourId: TourId | null
  title: string
  index: number
  count: number
  anchorRect: TourRect | null
  onPlace: boolean
  fromList: boolean
  /** `index` starts part way, when the user already did what a first step asks. */
  start: (id: TourId, options?: { fromList?: boolean; index?: number }) => void
  next: () => void
  back: () => void
  /** Close the tour. `home` returns to the tours list. */
  finish: (home: boolean) => void
  /** Close with X or back on the first step. */
  skip: () => void
  /** The last tour the user skipped, for follow-ups that should not run then. */
  skipped: TourId | null
  /** The user did something a waiting step listens for. */
  notify: (event: TourEvent) => void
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
      if (!popToExisting(navigationRef, 'Activity', 'ActivityHome')) {
        navigationRef.navigate('Activity', { screen: 'ActivityHome' })
      }
      return
    }
    if (place.screen === 'AccountEditor') {
      navigationRef.navigate('Settings', {
        screen: 'AccountEditor',
        params: { kind: 'create' },
      })
      return
    }
    if (place.screen === 'RecurringEditor') {
      navigationRef.navigate('Settings', {
        screen: 'RecurringEditor',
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
    // Categories and Backup take no params. The screen name is enough.
    if (!popToExisting(navigationRef, 'Settings', place.screen)) {
      navigationRef.navigate('Settings', { screen: place.screen })
    }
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
    setActive({ ...cur, index: jump })
  }, [routeKey, placeKey])

  const finish = useCallback(
    (home: boolean) => {
      const cur = activeRef.current
      suppressFollow.current = false
      setRect(null)
      setActive(null)
      if (home && cur?.fromList && navigationRef.isReady()) {
        navigationRef.navigate('Settings', { screen: 'Tours' })
      }
    },
    [navigationRef],
  )

  const start = useCallback((id: TourId, options?: { fromList?: boolean; index?: number }) => {
    const index = options?.index ?? 0
    // A chained tour can start on a screen one of its later steps uses (Add).
    // Following the route there would skip the first steps.
    const first = TOURS[id].steps[index]
    suppressFollow.current =
      first != null && tourPlaceKey(first.place) !== (routeKeyRef.current ?? '')
    setRect(null)
    setActive({ id, index, fromList: options?.fromList ?? false })
    // The list compares this version with the registry to show New or Updated.
    void updateSettings({ toursSeen: { [id]: TOURS[id].version } }).catch(() => {})
  }, [])

  const [skipped, setSkipped] = useState<TourId | null>(null)
  const skip = useCallback(() => {
    const cur = activeRef.current
    if (cur) setSkipped(cur.id)
    finish(true)
  }, [finish])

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
    setActive({ ...cur, index: moved.index })
  }, [holdFollow])

  const back = useCallback(() => {
    const cur = activeRef.current
    if (!cur) return
    const moved = stepAfter(cur.index, TOURS[cur.id].steps.length, 'back')
    setRect(null)
    if (!('index' in moved)) {
      suppressFollow.current = false
      setActive(null)
      if (cur.fromList && navigationRef.isReady()) {
        navigationRef.navigate('Settings', { screen: 'Tours' })
      }
      return
    }
    holdFollow(cur.id, moved.index)
    setActive({ ...cur, index: moved.index })
  }, [holdFollow, navigationRef])

  const notify = useCallback(
    (event: TourEvent) => {
      const cur = activeRef.current
      if (!cur) return
      const moved = indexAfterEvent(TOURS[cur.id].steps, cur.index, event)
      if (!moved) return
      setRect(null)
      if (!('index' in moved)) {
        suppressFollow.current = false
        setActive(null)
        return
      }
      holdFollow(cur.id, moved.index)
      setActive({ ...cur, index: moved.index })
    },
    [holdFollow],
  )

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
      tourId: active?.id ?? null,
      title: active ? TOURS[active.id].title : '',
      index: active?.index ?? 0,
      count: active ? TOURS[active.id].steps.length : 0,
      anchorRect: rect,
      onPlace: routeKey === placeKey && placeKey !== '',
      fromList: active?.fromList ?? false,
      start,
      next,
      back,
      finish,
      skip,
      skipped,
      notify,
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
      skip,
      skipped,
      notify,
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

/**
 * Go back to `screen` when it is already in the tab's stack. Navigating would
 * push a second copy, and both copies would report the same anchors.
 */
function popToExisting(
  navigationRef: NavigationContainerRefWithCurrent<TabParamList>,
  tab: 'Activity' | 'Settings',
  screen: string,
): boolean {
  const root = navigationRef.getRootState()
  const nested = root?.routes.find((route) => route.name === tab)?.state as
    NavigationState | undefined
  if (!nested || nested.type !== 'stack') return false
  if (!nested.routes.some((route) => route.name === screen)) return false
  navigationRef.dispatch({ ...StackActions.popTo(screen), target: nested.key })
  navigationRef.navigate(tab)
  return true
}
