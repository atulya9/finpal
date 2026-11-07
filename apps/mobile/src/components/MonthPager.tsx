import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type WithTimingConfig,
} from 'react-native-reanimated'
import {
  MONTH_REVEAL_CAP_MS,
  MONTH_SLIDE_MS,
  MONTH_SWIPE_EDGE_PX,
  MONTH_SWIPE_RUBBER_BAND,
  decideMonthSwipe,
  dragTranslation,
  incomingTranslation,
  initialMonthPagerState,
  monthSwipeActivation,
  monthSwipeLeansSideways,
  outgoingTranslation,
  reduceMonthPager,
  type MonthPagerEffect,
  type MonthPagerEvent,
  type MonthPagerPhase,
  type MonthPagerState,
  type MonthShiftResult,
} from '../monthSwipe'

const OUT = Easing.out(Easing.cubic)
const SLIDE: WithTimingConfig = {
  duration: MONTH_SLIDE_MS,
  easing: OUT,
  reduceMotion: ReduceMotion.Never,
}
const FADE: WithTimingConfig = { duration: 180, easing: OUT, reduceMotion: ReduceMotion.Never }

export type MonthPagerHandle = { shift: (delta: number) => void }

type Props = {
  /** Swipes and chevrons. Off outside month mode and while selecting. */
  enabled: boolean
  /** No month later than this one may be shown (current month, or the latest with a transaction). */
  atForwardLimit: boolean
  /** `from` of the committed rows. The incoming month waits for this, or the cap. */
  rowsKey: number | null
  onShift: (delta: number) => MonthShiftResult
  onEntered?: () => void
  /**
   * Neighbour page revealed by a drag. `-1` is the previous month (left),
   * `1` is the next. Null keeps the rubber-band over empty space.
   * Ignored while `enabled` is false.
   */
  renderPreview?: (direction: -1 | 1) => ReactNode
  children: ReactNode
}

type EnterVisual = { generation: number; direction: -1 | 1; reduced: boolean }
type FinishKind = 'leave' | 'enter' | 'return'
type PagerView = { phase: MonthPagerPhase; net: number; leaveDir: -1 | 1 | 0 }
type FrozenPreviews = { previous: ReactNode; next: ReactNode }

function springBack(velocity: number) {
  'worklet'
  return {
    duration: 240,
    dampingRatio: 1,
    overshootClamping: true,
    velocity,
    reduceMotion: ReduceMotion.Never,
  }
}

/** Slides the month with the finger. Neighbour previews ride in the same translation. */
export const MonthPager = forwardRef<MonthPagerHandle, Props>(function MonthPager(
  { enabled, atForwardLimit, rowsKey, onShift, onEntered, renderPreview, children },
  ref,
) {
  const reducedMotion = useReducedMotion()
  const [view, setView] = useState<PagerView>({ phase: 'idle', net: 0, leaveDir: 0 })
  const [snapshot, setSnapshot] = useState<ReactNode>(null)
  const [frozenPreviews, setFrozenPreviews] = useState<FrozenPreviews | null>(null)
  const [settleId, setSettleId] = useState(0)
  const [holdingSwap, setHoldingSwap] = useState(false)
  const [armsPreview, setArmsPreview] = useState(false)
  const translateX = useSharedValue(0)
  const opacity = useSharedValue(1)
  const widthSV = useSharedValue(0)
  const enabledSV = useSharedValue(enabled)
  const atForwardSV = useSharedValue(atForwardLimit)
  const reducedSV = useSharedValue(reducedMotion === true)
  const busySV = useSharedValue(false)
  // True from the swap decision until the real page has laid out and the track is at 0.
  const swapPending = useSharedValue(false)
  const realReady = useSharedValue(false)
  const swapTicketSV = useSharedValue(0)
  const originX = useSharedValue(0)
  const originY = useSharedValue(0)
  const watching = useSharedValue(false)
  const activated = useSharedValue(false)
  const armedEarly = useSharedValue(false)

  const machineRef = useRef<MonthPagerState>(initialMonthPagerState(rowsKey))
  const childrenRef = useRef(children)
  const renderPreviewRef = useRef(renderPreview)
  const onShiftRef = useRef(onShift)
  const onEnteredRef = useRef(onEntered)
  const enabledRef = useRef(enabled)
  const reducedRef = useRef(reducedMotion === true)
  const widthRef = useRef(0)
  const pendingSnapshot = useRef<'keep' | 'freeze' | 'clear'>('keep')
  const wantSettle = useRef(false)
  const holdingRef = useRef(false)
  const gestureLive = useRef(false)
  const armsPreviewRef = useRef(false)
  const releaseTicket = useRef(0)
  const enterVisual = useRef<EnterVisual | null>(null)
  const playedEnter = useRef(0)
  const capTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dispatchRef = useRef<(event: MonthPagerEvent) => void>(() => {})
  const releaseSwapRef = useRef<(ticket: number) => void>(() => {})
  childrenRef.current = children
  renderPreviewRef.current = renderPreview
  onShiftRef.current = onShift
  onEnteredRef.current = onEntered

  const clearCap = useCallback(() => {
    if (capTimer.current) clearTimeout(capTimer.current)
    capTimer.current = null
  }, [])

  const finish = useCallback((kind: FinishKind, generation: number) => {
    const type =
      kind === 'leave' ? 'leave-finished' : kind === 'enter' ? 'enter-finished' : 'return-finished'
    dispatchRef.current({ type, generation })
  }, [])

  const pageWidth = () => widthRef.current || 360

  const runEffect = (effect: MonthPagerEffect) => {
    switch (effect.type) {
      case 'freeze':
        pendingSnapshot.current = 'freeze'
        break
      case 'clear-snapshot':
        pendingSnapshot.current = 'clear'
        break
      case 'clear-cap':
        clearCap()
        break
      case 'arm-cap': {
        clearCap()
        const generation = effect.generation
        capTimer.current = setTimeout(() => {
          capTimer.current = null
          dispatchRef.current({ type: 'cap', generation })
        }, MONTH_REVEAL_CAP_MS)
        break
      }
      case 'animate-leave': {
        const gen = effect.generation
        opacity.value = 1
        // Always continue, including when a later write cancels the timing.
        translateX.value = withTiming(
          outgoingTranslation(effect.direction, pageWidth(), translateX.value),
          SLIDE,
          () => runOnJS(finish)('leave', gen),
        )
        break
      }
      case 'animate-enter':
        enterVisual.current = {
          generation: effect.generation,
          direction: effect.direction,
          reduced: reducedRef.current,
        }
        break
      case 'animate-return': {
        const gen = effect.generation
        opacity.value = 1
        translateX.value = withTiming(0, SLIDE, () => runOnJS(finish)('return', gen))
        break
      }
      case 'snap-back':
        opacity.value = 1
        translateX.value = reducedRef.current ? 0 : withSpring(0, springBack(0))
        break
      case 'reset-visual':
        translateX.value = 0
        opacity.value = 1
        break
      case 'swap':
        // Park the track where the leave finished. The reaction zeroes it only
        // after the real page has laid out — see the comment on useAnimatedReaction.
        {
          const ticket = ++releaseTicket.current
          swapTicketSV.value = ticket
          realReady.value = false
          swapPending.value = true
          wantSettle.current = true
        }
        break
      default: {
        const _exhaustive: never = effect
        return _exhaustive
      }
    }
  }

  const dispatch = (event: MonthPagerEvent) => {
    const step = reduceMonthPager(machineRef.current, event)
    machineRef.current = step.state
    if (step.state.phase !== 'idle') busySV.value = true
    for (const effect of step.effects) runEffect(effect)
    const snap = pendingSnapshot.current
    pendingSnapshot.current = 'keep'
    if (snap === 'freeze') {
      const build = renderPreviewRef.current
      setSnapshot(childrenRef.current)
      setFrozenPreviews(
        reducedRef.current || !build ? null : { previous: build(-1), next: build(1) },
      )
    } else if (snap === 'clear') {
      setSnapshot(null)
      // A swap keeps the centred neighbour mounted until the track is at 0.
      // Dropping it in this commit is what flashes the next month's preview.
      if (wantSettle.current) {
        holdingRef.current = true
        setHoldingSwap(true)
      } else {
        setFrozenPreviews(null)
      }
    }
    if (wantSettle.current) {
      wantSettle.current = false
      setSettleId((id) => id + 1)
    }
    busySV.value = step.state.phase !== 'idle' || holdingRef.current
    const nextView = {
      phase: step.state.phase,
      net: step.state.net,
      leaveDir: step.state.leaveDir,
    }
    setView((prev) =>
      prev.phase === nextView.phase &&
      prev.net === nextView.net &&
      prev.leaveDir === nextView.leaveDir
        ? prev
        : nextView,
    )
  }
  dispatchRef.current = dispatch

  const requestShift = useCallback((delta: number) => {
    // A tap mid-drag needs no extra flag: dispatch sets busySV, which stops the
    // drag's onUpdate/onEnd/onFinalize from moving or committing the page.
    // The post-swap hold is only a layout, but a shift in that window would
    // fight the reaction that is about to zero the track.
    if (machineRef.current.phase === 'entering' || holdingRef.current) return
    const reduced = reducedRef.current
    if (!enabledRef.current) {
      dispatchRef.current({ type: 'shifted', applied: 0, rangeKey: 0, reduced })
      return
    }
    const result = onShiftRef.current(delta)
    dispatchRef.current({
      type: 'shifted',
      applied: result.applied,
      rangeKey: result.rangeKey,
      reduced,
      cached: result.cached === true,
    })
  }, [])

  useImperativeHandle(ref, () => ({ shift: (delta) => requestShift(delta) }), [requestShift])

  useLayoutEffect(() => {
    enabledSV.value = enabled
    atForwardSV.value = atForwardLimit
    reducedSV.value = reducedMotion === true
    enabledRef.current = enabled
    reducedRef.current = reducedMotion === true
  }, [atForwardLimit, atForwardSV, enabled, enabledSV, reducedMotion, reducedSV])

  useLayoutEffect(() => {
    dispatchRef.current({ type: 'rows', rangeKey: rowsKey })
  }, [rowsKey])
  useEffect(() => {
    if (!enabled) dispatchRef.current({ type: 'disabled' })
  }, [enabled])
  useEffect(() => () => clearCap(), [clearCap])

  const releaseSwap = (ticket: number) => {
    if (ticket !== releaseTicket.current) return
    releaseTicket.current += 1
    holdingRef.current = false
    swapPending.value = false
    realReady.value = false
    setHoldingSwap(false)
    setFrozenPreviews(null)
    setSnapshot(null)
    if (machineRef.current.phase === 'idle') busySV.value = false
    if (!gestureLive.current && armsPreviewRef.current) {
      armsPreviewRef.current = false
      setArmsPreview(false)
    }
  }
  releaseSwapRef.current = releaseSwap

  const releaseSwapFromUI = useCallback((ticket: number) => {
    releaseSwapRef.current(ticket)
  }, [])

  const markRealReady = useCallback(() => {
    if (!holdingRef.current) return
    realReady.value = true
  }, [realReady])

  // The swap commit mounts the real page while the track is still at ±width,
  // with the page covered and the frozen neighbour still centred. Resetting
  // translateX from a layout effect is not ordered with that commit on the UI
  // thread (one frame of the next month's preview, a blank, or the old
  // snapshot). This reaction waits until the new page has laid out, then
  // zeroes the track on the UI thread. runOnJS only then unmounts the neighbour.
  useAnimatedReaction(
    () => (swapPending.value ? realReady.value : false),
    (ready) => {
      if (!ready) return
      const ticket = swapTicketSV.value
      translateX.value = 0
      opacity.value = 1
      swapPending.value = false
      realReady.value = false
      runOnJS(releaseSwapFromUI)(ticket)
    },
    [releaseSwapFromUI],
  )

  useLayoutEffect(() => {
    if (settleId === 0) return
    // Scroll while the real page is still covered, so reveal is already at 0.
    onEnteredRef.current?.()
  }, [settleId])

  useEffect(() => {
    if (!holdingSwap) return
    const ticket = releaseTicket.current
    // onLayout normally wakes the reaction. If it never fires, or the reaction
    // reads a stale ticket and drops the JS release, reveal from here so the
    // pager cannot stay busy on the frozen neighbour.
    const fallback = setTimeout(() => {
      if (ticket !== releaseTicket.current) return
      translateX.value = 0
      opacity.value = 1
      swapPending.value = false
      realReady.value = false
      releaseSwapRef.current(ticket)
    }, 64)
    return () => clearTimeout(fallback)
  }, [holdingSwap, opacity, realReady, swapPending, translateX])

  const phase = view.phase
  useLayoutEffect(() => {
    if (phase !== 'entering') return
    const visual = enterVisual.current
    if (!visual || visual.generation !== machineRef.current.generation) return
    if (playedEnter.current === visual.generation) return
    playedEnter.current = visual.generation
    onEnteredRef.current?.()
    const gen = visual.generation
    if (visual.reduced) {
      translateX.value = 0
      opacity.value = 0
      opacity.value = withTiming(1, FADE, () => runOnJS(finish)('enter', gen))
      return
    }
    translateX.value = incomingTranslation(visual.direction, pageWidth())
    translateX.value = withTiming(0, SLIDE, () => runOnJS(finish)('enter', gen))
  }, [finish, opacity, phase, translateX])

  const armPreview = useCallback(() => {
    gestureLive.current = true
    if (reducedRef.current || !enabledRef.current) return
    if (armsPreviewRef.current) return
    armsPreviewRef.current = true
    setArmsPreview(true)
  }, [])

  const noteGestureEnd = useCallback(() => {
    gestureLive.current = false
    // Read the JS machine, not busySV (a JS read of it can be stale and would
    // unmount the live preview a frame before the leave freezes it).
    // A commit's requestShift was queued before this call, so the machine has
    // already left idle unless the shift applied 0; then disarm like a cancel.
    if (machineRef.current.phase !== 'idle' || holdingRef.current) return
    if (!armsPreviewRef.current) return
    armsPreviewRef.current = false
    setArmsPreview(false)
  }, [])

  useEffect(() => {
    if (phase !== 'idle' || holdingSwap || gestureLive.current) return
    if (!armsPreviewRef.current) return
    armsPreviewRef.current = false
    setArmsPreview(false)
  }, [holdingSwap, phase])

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .manualActivation(true)
        .onTouchesDown((event, manager) => {
          if (watching.value) return
          const touch = event.changedTouches[0] ?? event.allTouches[0]
          if (!enabledSV.value || busySV.value || !touch || touch.absoluteX < MONTH_SWIPE_EDGE_PX) {
            manager.fail()
            return
          }
          originX.value = touch.absoluteX
          originY.value = touch.absoluteY
          watching.value = true
          armedEarly.value = false
        })
        .onTouchesMove((event, manager) => {
          if (!watching.value || activated.value) return
          if (!enabledSV.value || busySV.value) {
            manager.fail()
            return
          }
          const touch = event.allTouches[0]
          if (!touch) return
          const dx = touch.absoluteX - originX.value
          const dy = touch.absoluteY - originY.value
          const decision = monthSwipeActivation(dx, dy)
          if (decision === 'pending') {
            // Mount the neighbours while the finger is still inside the
            // activation slop, so the first dragged frame isn't blank. Only
            // for clearly sideways moves: taps and scrolls never pay for it.
            if (!armedEarly.value && !reducedSV.value && monthSwipeLeansSideways(dx, dy)) {
              armedEarly.value = true
              runOnJS(armPreview)()
            }
            return
          }
          if (decision === 'fail') {
            manager.fail()
            return
          }
          activated.value = true
          manager.activate()
          if (!reducedSV.value) runOnJS(armPreview)()
        })
        .onUpdate((event) => {
          if (!enabledSV.value || busySV.value || reducedSV.value) return
          translateX.value = dragTranslation(event.translationX, atForwardSV.value)
        })
        .onEnd((event, success) => {
          if (!success || busySV.value) return
          if (!enabledSV.value) {
            if (!reducedSV.value) translateX.value = withSpring(0, springBack(0))
            return
          }
          const decision = decideMonthSwipe({
            dx: event.translationX,
            velocityX: event.velocityX,
            width: widthSV.value,
            atForwardLimit: atForwardSV.value,
          })
          if (decision.kind === 'commit') {
            busySV.value = true
            runOnJS(requestShift)(decision.delta)
            return
          }
          if (reducedSV.value) return
          const velocity =
            decision.kind === 'rubber-band'
              ? event.velocityX * MONTH_SWIPE_RUBBER_BAND
              : event.velocityX
          translateX.value = withSpring(0, springBack(velocity))
        })
        .onFinalize((_event, success) => {
          const wasActive = activated.value
          watching.value = false
          activated.value = false
          runOnJS(noteGestureEnd)()
          // A scroll that never activated must not spring over an in-flight slide.
          if (!wasActive || success || busySV.value || reducedSV.value) return
          translateX.value = withSpring(0, springBack(0))
        }),
    [armPreview, enabled, noteGestureEnd, requestShift],
  )

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
    opacity: opacity.value,
  }))
  const previousStyle = useAnimatedStyle(() => {
    const width = widthSV.value
    return {
      opacity: width > 0 ? 1 : 0,
      transform: [{ translateX: -width }],
    }
  })
  const nextStyle = useAnimatedStyle(() => {
    const width = widthSV.value
    return {
      opacity: width > 0 ? 1 : 0,
      transform: [{ translateX: width }],
    }
  })
  // Covered until the reaction parks the track at 0, so the real page cannot
  // appear at ±width (or the snapshot at 0) for a frame.
  const pageCover = useAnimatedStyle(() => ({
    opacity: swapPending.value && translateX.value !== 0 ? 0 : 1,
  }))

  const shown = phase === 'idle' || phase === 'entering' ? children : (snapshot ?? children)
  const motionOff = reducedMotion === true
  const previewAligned =
    view.leaveDir !== 0 &&
    Math.abs(view.net) <= 1 &&
    (view.net === 0 || Math.sign(view.net) === view.leaveDir)
  const showFrozen =
    !motionOff &&
    enabled &&
    frozenPreviews != null &&
    (holdingSwap ||
      (previewAligned && (phase === 'leaving' || phase === 'waiting' || phase === 'returning')))
  // Mounted only while a finger is dragging. Slides use the frozen copy.
  // Reduced motion never builds a preview.
  const showLive = !motionOff && enabled && phase === 'idle' && armsPreview && !holdingSwap
  let previousNode: ReactNode = null
  let nextNode: ReactNode = null
  if (showLive) {
    previousNode = renderPreview?.(-1) ?? null
    nextNode = renderPreview?.(1) ?? null
  } else if (showFrozen && frozenPreviews) {
    // The frozen pages are the ones on screen when the drag committed, and
    // only while `net` still faces the leave. A reversed net would centre the
    // wrong month; the enter slide brings the real one in from its own side.
    previousNode = frozenPreviews.previous
    nextNode = frozenPreviews.next
  }

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={styles.clip}
        collapsable={false}
        onLayout={(event: LayoutChangeEvent) => {
          const next = event.nativeEvent.layout.width
          if (next <= 0) return
          widthSV.value = next
          widthRef.current = next
        }}
      >
        {holdingSwap ? (
          <View
            collapsable={false}
            pointerEvents="none"
            onLayout={markRealReady}
            style={styles.swapProbe}
          />
        ) : null}
        <Animated.View style={[styles.track, animatedStyle]} collapsable={false}>
          {previousNode ? (
            <Animated.View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.side, previousStyle]}
            >
              {previousNode}
            </Animated.View>
          ) : null}
          {nextNode ? (
            <Animated.View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.side, nextStyle]}
            >
              {nextNode}
            </Animated.View>
          ) : null}
          <Animated.View
            pointerEvents={holdingSwap ? 'none' : 'auto'}
            style={[styles.page, pageCover]}
          >
            {shown}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  )
})

const styles = StyleSheet.create({
  clip: { flex: 1, overflow: 'hidden' },
  track: { flex: 1 },
  page: { flex: 1, zIndex: 1 },
  side: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 0 },
  swapProbe: { position: 'absolute', width: 1, height: 1 },
})
