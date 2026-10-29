/** Commit past this fraction of the width, or at this fling speed (px/s). */
export const MONTH_SWIPE_DISTANCE_RATIO = 0.25
export const MONTH_SWIPE_FLING_VELOCITY = 800
/** How far a blocked swipe toward the future follows the finger. */
export const MONTH_SWIPE_RUBBER_BAND = 0.35
/** Ease-out slide, and how long to wait for the incoming month's rows. */
export const MONTH_SLIDE_MS = 260
export const MONTH_REVEAL_CAP_MS = 250
/** Left inset that must not start a swipe, so the iOS back gesture wins. */
export const MONTH_SWIPE_EDGE_PX = 32
export const MONTH_SWIPE_ACTIVE_OFFSET = 20
/** |dx| must beat |dy| by this much or the list keeps the gesture. */
export const MONTH_SWIPE_DIAGONAL_RATIO = 1.8

export type MonthSwipeDecision =
  { kind: 'commit'; delta: -1 | 1 } | { kind: 'rubber-band' } | { kind: 'snap-back' }

export type MonthSwipeActivation = 'pending' | 'activate' | 'fail'

/** Tiny moves stay pending. Past that, only a clearly horizontal drag activates. */
export function monthSwipeActivation(dx: number, dy: number): MonthSwipeActivation {
  'worklet'
  const adx = Math.abs(dx)
  const ady = Math.abs(dy)
  if (adx < MONTH_SWIPE_ACTIVE_OFFSET && ady < MONTH_SWIPE_ACTIVE_OFFSET) return 'pending'
  if (adx >= MONTH_SWIPE_ACTIVE_OFFSET && adx > MONTH_SWIPE_DIAGONAL_RATIO * ady) {
    return 'activate'
  }
  return 'fail'
}

/** Rightward is the previous month. A fling beats distance. The forward limit blocks later months. */
export function decideMonthSwipe(input: {
  dx: number
  velocityX: number
  width: number
  atForwardLimit: boolean
}): MonthSwipeDecision {
  'worklet'
  const distance =
    input.width > 0 ? input.width * MONTH_SWIPE_DISTANCE_RATIO : Number.POSITIVE_INFINITY
  const flung = Math.abs(input.velocityX) >= MONTH_SWIPE_FLING_VELOCITY
  const crossed = Math.abs(input.dx) >= distance
  let delta: -1 | 1 | 0 = 0
  if (flung) delta = input.velocityX < 0 ? 1 : input.velocityX > 0 ? -1 : 0
  else if (crossed) delta = input.dx < 0 ? 1 : input.dx > 0 ? -1 : 0
  if (delta === 0)
    return input.atForwardLimit && input.dx < 0 ? { kind: 'rubber-band' } : { kind: 'snap-back' }
  if (delta > 0 && input.atForwardLimit) return { kind: 'rubber-band' }
  return { kind: 'commit', delta }
}

export function dragTranslation(dx: number, atForwardLimit: boolean): number {
  'worklet'
  if (atForwardLimit && dx < 0) return dx * MONTH_SWIPE_RUBBER_BAND
  return dx
}

/** Next (`delta > 0`) leaves left. A drag already past the edge is not pulled back. */
export function outgoingTranslation(delta: number, width: number, current = 0): number {
  'worklet'
  const travel = width > 0 ? width : 0
  if (delta > 0) return Math.min(-travel, current)
  if (delta < 0) return Math.max(travel, current)
  return current
}

export function incomingTranslation(delta: number, width: number): number {
  'worklet'
  const travel = width > 0 ? width : 0
  if (delta > 0) return travel
  if (delta < 0) return -travel
  return 0
}

const cursorParts = (cursor: string | null | undefined): [number, number] | null => {
  const [year, month] = (cursor ?? '').split('-').map(Number)
  return year && month && month >= 1 && month <= 12 ? [year, month] : null
}

/**
 * The latest month navigation may reach, as `YYYY-MM`: the current month, or
 * `maxCursor` (the latest month with a transaction) when that is later.
 */
export function forwardLimitCursor(now = new Date(), maxCursor?: string | null): string {
  let year = now.getFullYear()
  let month = now.getMonth() + 1
  const max = cursorParts(maxCursor)
  if (max && max[0] * 12 + max[1] > year * 12 + month) [year, month] = max
  return `${year}-${String(month).padStart(2, '0')}`
}

/**
 * Largest forward step that does not pass the current month, or `maxCursor`
 * (`YYYY-MM`, the latest month with a transaction) when that is later.
 * Negative steps pass through.
 */
export function clampedMonthDelta(
  cursor: string,
  delta: number,
  now = new Date(),
  maxCursor?: string | null,
): number {
  const steps = Math.trunc(delta)
  if (steps <= 0) return steps
  const from = cursorParts(cursor)
  if (!from) return 0
  const [limitYear, limitMonth] = cursorParts(forwardLimitCursor(now, maxCursor))!
  const room = (limitYear - from[0]) * 12 + (limitMonth - from[1])
  if (room <= 0) return 0
  return Math.min(steps, room)
}

/**
 * `cursor` itself, or the forward limit when the limit shrank below it (the
 * only future row was deleted or re-dated while that month was open).
 */
export function cursorWithinLimit(
  cursor: string,
  now = new Date(),
  maxCursor?: string | null,
): string {
  const at = cursorParts(cursor)
  const limit = forwardLimitCursor(now, maxCursor)
  const [limitYear, limitMonth] = cursorParts(limit)!
  return at && at[0] * 12 + at[1] > limitYear * 12 + limitMonth ? limit : cursor
}

export type MonthShiftResult = {
  applied: number
  rangeKey: number
  /** The screen already committed rows for `rangeKey` from the neighbour cache. */
  cached?: boolean
}

export type MonthPagerPhase = 'idle' | 'leaving' | 'waiting' | 'returning' | 'entering'

/**
 * Steps accumulate until the new month is shown. A one-month slide swaps the
 * centred preview for the real page only when `net` still faces `leaveDir`
 * (the way the track actually slid). Reversing chevrons during that slide
 * enter from the net's side instead of swapping the wrong neighbour into
 * place. The cap is armed only after the leave settles.
 */
export type MonthPagerState = {
  phase: MonthPagerPhase
  net: number
  /** Direction `animate-leave` is sliding. `0` when no leave is in flight. */
  leaveDir: -1 | 1 | 0
  targetKey: number | null
  rowsKey: number | null
  capReached: boolean
  reduced: boolean
  generation: number
}

export type MonthPagerEvent =
  | { type: 'shifted'; applied: number; rangeKey: number; reduced: boolean; cached?: boolean }
  | { type: 'leave-finished'; generation: number }
  | { type: 'enter-finished'; generation: number }
  | { type: 'return-finished'; generation: number }
  | { type: 'rows'; rangeKey: number | null }
  | { type: 'cap'; generation: number }
  | { type: 'disabled' }

export type MonthPagerEffect =
  | { type: 'freeze' }
  | { type: 'clear-snapshot' }
  | { type: 'animate-leave'; direction: -1 | 1; generation: number }
  | { type: 'animate-enter'; direction: -1 | 1; generation: number }
  | { type: 'animate-return'; generation: number }
  | { type: 'arm-cap'; generation: number }
  | { type: 'clear-cap' }
  | { type: 'snap-back' }
  | { type: 'reset-visual' }
  /** Neighbour preview is already centered. Show the real page there; do not slide again. */
  | { type: 'swap' }

export type MonthPagerStep = { state: MonthPagerState; effects: MonthPagerEffect[] }

type Shifted = Extract<MonthPagerEvent, { type: 'shifted' }>

export function initialMonthPagerState(rowsKey: number | null = null): MonthPagerState {
  return {
    phase: 'idle',
    net: 0,
    leaveDir: 0,
    targetKey: null,
    rowsKey,
    capReached: false,
    reduced: false,
    generation: 0,
  }
}

const none = (state: MonthPagerState): MonthPagerStep => ({ state, effects: [] })
const dir = (net: number): -1 | 1 => (net < 0 ? -1 : 1)
const rowsMatch = (state: MonthPagerState) =>
  state.targetKey !== null && state.rowsKey === state.targetKey
const ready = (state: MonthPagerState) => state.capReached || rowsMatch(state)

function goIdle(state: MonthPagerState): MonthPagerStep {
  return {
    state: {
      phase: 'idle',
      net: 0,
      leaveDir: 0,
      targetKey: null,
      rowsKey: state.rowsKey,
      capReached: false,
      reduced: state.reduced,
      generation: state.generation,
    },
    effects: [{ type: 'clear-cap' }, { type: 'clear-snapshot' }, { type: 'reset-visual' }],
  }
}

/** One real month, after the slide. The preview already occupies the center. */
function swapIn(state: MonthPagerState): MonthPagerStep {
  return {
    state: {
      phase: 'idle',
      net: 0,
      leaveDir: 0,
      targetKey: null,
      rowsKey: state.rowsKey,
      capReached: false,
      reduced: state.reduced,
      generation: state.generation,
    },
    effects: [{ type: 'clear-cap' }, { type: 'clear-snapshot' }, { type: 'swap' }],
  }
}

function revealOrWait(state: MonthPagerState): MonthPagerStep {
  const generation = state.generation
  if (!ready(state)) {
    return { state: { ...state, phase: 'waiting' }, effects: [{ type: 'arm-cap', generation }] }
  }
  if (state.net === 0) return goIdle(state)
  // Reduced motion never parked a preview on screen, and a multi-month net
  // did not slide that far. A net that faces the other way from the leave
  // is sitting on the wrong neighbour. Those still play the enter.
  const slidTowardNet = state.leaveDir !== 0 && state.leaveDir === dir(state.net)
  if (!state.reduced && Math.abs(state.net) === 1 && slidTowardNet) return swapIn(state)
  return {
    state: { ...state, phase: 'entering' },
    effects: [
      { type: 'clear-cap' },
      { type: 'animate-enter', direction: dir(state.net), generation },
    ],
  }
}

function startReturn(state: MonthPagerState): MonthPagerStep {
  const next = { ...state, capReached: false }
  if (!next.reduced) {
    return {
      state: { ...next, phase: 'returning' },
      effects: [{ type: 'clear-cap' }, { type: 'animate-return', generation: next.generation }],
    }
  }
  if (ready(next)) {
    const idle = goIdle(next)
    return { state: idle.state, effects: [{ type: 'reset-visual' }, ...idle.effects] }
  }
  return {
    state: { ...next, phase: 'waiting' },
    effects: [{ type: 'reset-visual' }, { type: 'arm-cap', generation: next.generation }],
  }
}

function beginLeave(state: MonthPagerState, event: Shifted): MonthPagerStep {
  const next: MonthPagerState = {
    ...state,
    phase: 'leaving',
    net: event.applied,
    leaveDir: dir(event.applied),
    targetKey: event.rangeKey,
    // Cached rows are already this month, so the cap does not have to wait.
    rowsKey: event.cached ? event.rangeKey : state.rowsKey,
    capReached: false,
    reduced: event.reduced,
    generation: state.generation + 1,
  }
  // Returning is still showing the month we left; freezing again would grab
  // the month this step just moved to.
  const effects: MonthPagerEffect[] = [{ type: 'clear-cap' }]
  const showingLeftMonth =
    state.phase === 'returning' || (state.phase === 'waiting' && state.net === 0)
  if (!showingLeftMonth) effects.push({ type: 'freeze' })
  if (event.reduced) {
    const settled = next.net === 0 ? startReturn(next) : revealOrWait(next)
    return { state: settled.state, effects: [...effects, ...settled.effects] }
  }
  effects.push({
    type: 'animate-leave',
    direction: dir(event.applied),
    generation: next.generation,
  })
  return { state: next, effects }
}

function onShifted(state: MonthPagerState, event: Shifted): MonthPagerStep {
  if (state.phase === 'entering') return none(state)
  if (event.applied === 0) {
    return state.phase === 'idle' ? { state, effects: [{ type: 'snap-back' }] } : none(state)
  }
  // After a net-zero return the page sits at 0 waiting on rows; a new step must slide out again.
  const settledInPlace = state.phase === 'waiting' && state.net === 0
  if (state.phase === 'idle' || state.phase === 'returning' || settledInPlace)
    return beginLeave(state, event)
  const next: MonthPagerState = {
    ...state,
    net: state.net + event.applied,
    targetKey: event.rangeKey,
    capReached: false,
    rowsKey: event.cached ? event.rangeKey : state.rowsKey,
  }
  if (next.phase === 'leaving') return { state: next, effects: [] }
  return next.net === 0 ? startReturn(next) : revealOrWait(next)
}

const samePhase = (state: MonthPagerState, generation: number, phase: MonthPagerPhase) =>
  generation === state.generation && state.phase === phase

export function reduceMonthPager(state: MonthPagerState, event: MonthPagerEvent): MonthPagerStep {
  switch (event.type) {
    case 'shifted':
      return onShifted(state, event)
    case 'leave-finished':
      // Cancelled timings report too. Only this generation may advance.
      if (!samePhase(state, event.generation, 'leaving')) return none(state)
      return state.net === 0 ? startReturn(state) : revealOrWait(state)
    case 'enter-finished':
      return samePhase(state, event.generation, 'entering') ? goIdle(state) : none(state)
    case 'return-finished':
      if (!samePhase(state, event.generation, 'returning')) return none(state)
      if (ready(state)) return goIdle(state)
      return {
        state: { ...state, phase: 'waiting' },
        effects: [{ type: 'arm-cap', generation: state.generation }],
      }
    case 'rows': {
      const next = state.rowsKey === event.rangeKey ? state : { ...state, rowsKey: event.rangeKey }
      if (next.phase !== 'waiting' || !ready(next)) {
        return next === state ? none(state) : { state: next, effects: [] }
      }
      return revealOrWait(next)
    }
    case 'cap':
      if (event.generation !== state.generation || state.capReached) return none(state)
      if (state.phase === 'returning') return { state: { ...state, capReached: true }, effects: [] }
      if (state.phase !== 'waiting') return none(state)
      return revealOrWait({ ...state, capReached: true })
    case 'disabled': {
      if (state.phase === 'idle') return none(state)
      const idle = goIdle(state)
      return { state: { ...idle.state, generation: state.generation + 1 }, effects: idle.effects }
    }
    default: {
      const _exhaustive: never = event
      return _exhaustive
    }
  }
}

/** Early sign of a month swipe, before activation: a few px, mostly sideways. */
export function monthSwipeLeansSideways(dx: number, dy: number): boolean {
  'worklet'
  return Math.abs(dx) >= 6 && Math.abs(dx) > 1.8 * Math.abs(dy)
}
