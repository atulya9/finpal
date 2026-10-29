import { describe, expect, it } from 'vitest'
import {
  MONTH_SWIPE_DIAGONAL_RATIO,
  MONTH_SWIPE_DISTANCE_RATIO,
  MONTH_SWIPE_FLING_VELOCITY,
  MONTH_SWIPE_RUBBER_BAND,
  clampedMonthDelta,
  cursorWithinLimit,
  decideMonthSwipe,
  dragTranslation,
  forwardLimitCursor,
  incomingTranslation,
  initialMonthPagerState,
  monthSwipeActivation,
  monthSwipeLeansSideways,
  outgoingTranslation,
  reduceMonthPager,
  type MonthPagerEffect,
  type MonthPagerState,
  type MonthShiftResult,
} from './monthSwipe'

const width = 400
const now = new Date(2026, 7, 15)

function swipe(dx: number, velocityX: number, atForwardLimit: boolean, pageWidth = width) {
  return decideMonthSwipe({ dx, velocityX, width: pageWidth, atForwardLimit })
}

describe('decideMonthSwipe commit threshold', () => {
  it('commits the next month at 25% of the width to the left', () => {
    const dx = -width * MONTH_SWIPE_DISTANCE_RATIO
    expect(swipe(dx, 0, false)).toEqual({ kind: 'commit', delta: 1 })
  })

  it('commits the previous month at 25% of the width to the right', () => {
    const dx = width * MONTH_SWIPE_DISTANCE_RATIO
    expect(swipe(dx, 0, false)).toEqual({ kind: 'commit', delta: -1 })
  })

  it('snaps back just short of the distance when the finger is slow', () => {
    const dx = -(width * MONTH_SWIPE_DISTANCE_RATIO) + 0.1
    expect(swipe(dx, -(MONTH_SWIPE_FLING_VELOCITY - 1), false)).toEqual({
      kind: 'snap-back',
    })
    expect(swipe(width * MONTH_SWIPE_DISTANCE_RATIO - 0.1, 0, false)).toEqual({
      kind: 'snap-back',
    })
  })

  it('does not treat a huge drag as a commit when width is unknown', () => {
    expect(swipe(-800, 0, false, 0)).toEqual({ kind: 'snap-back' })
  })
})

describe('decideMonthSwipe fling', () => {
  it('commits on a fling below the distance threshold', () => {
    expect(swipe(-12, -MONTH_SWIPE_FLING_VELOCITY, false)).toEqual({
      kind: 'commit',
      delta: 1,
    })
    expect(swipe(12, MONTH_SWIPE_FLING_VELOCITY, false)).toEqual({
      kind: 'commit',
      delta: -1,
    })
  })

  it('does not fling just under the velocity threshold', () => {
    expect(swipe(-12, -(MONTH_SWIPE_FLING_VELOCITY - 1), false)).toEqual({
      kind: 'snap-back',
    })
  })

  it('follows the fling when it opposes the drag', () => {
    expect(swipe(-width, MONTH_SWIPE_FLING_VELOCITY, false)).toEqual({
      kind: 'commit',
      delta: -1,
    })
    expect(swipe(width, -MONTH_SWIPE_FLING_VELOCITY, false)).toEqual({
      kind: 'commit',
      delta: 1,
    })
  })
})

describe('decideMonthSwipe rubber-band at the current month', () => {
  it('refuses a swipe or fling into the future', () => {
    expect(swipe(-width, 0, true)).toEqual({ kind: 'rubber-band' })
    expect(swipe(-8, -MONTH_SWIPE_FLING_VELOCITY, true)).toEqual({
      kind: 'rubber-band',
    })
    expect(swipe(width, -MONTH_SWIPE_FLING_VELOCITY, true)).toEqual({
      kind: 'rubber-band',
    })
  })

  it('still commits a swipe back to the previous month', () => {
    expect(swipe(width, 0, true)).toEqual({ kind: 'commit', delta: -1 })
    expect(swipe(-width, MONTH_SWIPE_FLING_VELOCITY, true)).toEqual({
      kind: 'commit',
      delta: -1,
    })
  })

  it('rubber-bands a short future-ward drag and snaps back a short past-ward one', () => {
    expect(swipe(-4, 0, true)).toEqual({ kind: 'rubber-band' })
    expect(swipe(4, 0, true)).toEqual({ kind: 'snap-back' })
  })

  it('resists the finger only when dragging toward the future', () => {
    expect(dragTranslation(-100, true)).toBe(-100 * MONTH_SWIPE_RUBBER_BAND)
    expect(dragTranslation(100, true)).toBe(100)
    expect(dragTranslation(-100, false)).toBe(-100)
    expect(MONTH_SWIPE_RUBBER_BAND).toBeLessThan(1)
  })
})

describe('month slide direction', () => {
  it('slides the next month in from the right', () => {
    expect(outgoingTranslation(1, width)).toBe(-width)
    expect(incomingTranslation(1, width)).toBe(width)
  })

  it('slides the previous month in from the left', () => {
    expect(outgoingTranslation(-1, width)).toBe(width)
    expect(incomingTranslation(-1, width)).toBe(-width)
  })

  it('does not pull a drag that is already offscreen back into view', () => {
    expect(outgoingTranslation(1, width, -650)).toBe(-650)
    expect(outgoingTranslation(1, width, -40)).toBe(-width)
    expect(outgoingTranslation(-1, width, 650)).toBe(650)
    expect(outgoingTranslation(-1, width, 40)).toBe(width)
  })
})

describe('clampedMonthDelta', () => {
  it('stops at the current month when stepping forward', () => {
    expect(clampedMonthDelta('2026-08', 1, now)).toBe(0)
    expect(clampedMonthDelta('2026-08', 4, now)).toBe(0)
    expect(clampedMonthDelta('2026-06', 5, now)).toBe(2)
    expect(clampedMonthDelta('2026-06', 1, now)).toBe(1)
  })

  it('leaves backward steps alone', () => {
    expect(clampedMonthDelta('2026-08', -1, now)).toBe(-1)
    expect(clampedMonthDelta('2026-08', -14, now)).toBe(-14)
    expect(clampedMonthDelta('2026-09', -1, now)).toBe(-1)
  })

  it('counts across a year boundary', () => {
    expect(clampedMonthDelta('2025-11', 5, new Date(2026, 0, 10))).toBe(2)
  })

  it('goes up to the latest transaction month when it is after now', () => {
    expect(clampedMonthDelta('2026-08', 1, now, '2026-09')).toBe(1)
    expect(clampedMonthDelta('2026-08', 5, now, '2026-10')).toBe(2)
    expect(clampedMonthDelta('2026-09', 1, now, '2026-09')).toBe(0)
    expect(clampedMonthDelta('2026-06', 9, now, '2027-01')).toBe(7)
  })

  it('ignores a latest month that is not after now, or is malformed', () => {
    expect(clampedMonthDelta('2026-08', 1, now, '2026-08')).toBe(0)
    expect(clampedMonthDelta('2026-06', 5, now, '2026-03')).toBe(2)
    expect(clampedMonthDelta('2026-08', 1, now, null)).toBe(0)
    expect(clampedMonthDelta('2026-08', 1, now, 'nope')).toBe(0)
  })
})

describe('forwardLimitCursor', () => {
  it('is the current month unless a later month has a transaction', () => {
    expect(forwardLimitCursor(now)).toBe('2026-08')
    expect(forwardLimitCursor(now, null)).toBe('2026-08')
    expect(forwardLimitCursor(now, '2026-03')).toBe('2026-08')
    expect(forwardLimitCursor(now, 'junk')).toBe('2026-08')
    expect(forwardLimitCursor(now, '2027-02')).toBe('2027-02')
  })
})

describe('cursorWithinLimit', () => {
  it('moves a month past the limit back to it', () => {
    expect(cursorWithinLimit('2026-10', now, '2026-09')).toBe('2026-09')
    expect(cursorWithinLimit('2026-10', now, null)).toBe('2026-08')
    expect(cursorWithinLimit('2027-01', now, '2026-03')).toBe('2026-08')
  })

  it('keeps a month at or before the limit', () => {
    expect(cursorWithinLimit('2026-09', now, '2026-09')).toBe('2026-09')
    expect(cursorWithinLimit('2026-08', now, null)).toBe('2026-08')
    expect(cursorWithinLimit('2025-12', now, null)).toBe('2025-12')
  })
})

describe('monthSwipeActivation', () => {
  it('activates only when horizontal travel beats vertical by ~1.8', () => {
    expect(MONTH_SWIPE_DIAGONAL_RATIO).toBeCloseTo(1.8)
    expect(monthSwipeActivation(40, 10)).toBe('activate')
    expect(monthSwipeActivation(-40, 10)).toBe('activate')
    expect(monthSwipeActivation(37, 20)).toBe('activate')
  })

  it('stays pending until the finger has actually moved', () => {
    expect(monthSwipeActivation(0, 0)).toBe('pending')
    expect(monthSwipeActivation(19, 4)).toBe('pending')
    expect(monthSwipeActivation(8, 12)).toBe('pending')
  })

  it('fails a diagonal or vertical drag so the list can scroll', () => {
    expect(monthSwipeActivation(20, 20)).toBe('fail')
    expect(monthSwipeActivation(36, 20)).toBe('fail')
    expect(monthSwipeActivation(30, 28)).toBe('fail')
    expect(monthSwipeActivation(8, 24)).toBe('fail')
    expect(monthSwipeActivation(0, 40)).toBe('fail')
  })
})

const august = new Date(2026, 7, 15)

function addMonths(cursor: string, delta: number): string {
  const [year, month] = cursor.split('-').map(Number)
  const date = new Date(year!, (month ?? 1) - 1 + delta, 1)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

/** Distinct per calendar month. The screen uses the range `from` timestamp. */
function keyOf(cursor: string): number {
  const [year, month] = cursor.split('-').map(Number)
  return year! * 12 + (month ?? 1)
}

function effectTypes(effects: MonthPagerEffect[]): string[] {
  return effects.map((effect) => effect.type)
}

/** Screen clamp, then one `shifted`. Entering drops the tap before `onShift`. */
function press(
  state: MonthPagerState,
  delta: number,
  shift: (delta: number) => MonthShiftResult,
  reduced = false,
) {
  if (state.phase === 'entering') return { state, effects: [] as MonthPagerEffect[] }
  const result = shift(delta)
  return reduceMonthPager(state, {
    type: 'shifted',
    applied: result.applied,
    rangeKey: result.rangeKey,
    reduced,
  })
}

function stepMonth(cursor: string, delta: number) {
  const applied = clampedMonthDelta(cursor, delta, august)
  const landed = applied === 0 ? cursor : addMonths(cursor, applied)
  const result: MonthShiftResult = { applied, rangeKey: keyOf(landed) }
  return { ...result, landed }
}

describe('month pager cap and reveal', () => {
  function leaveJune() {
    let cursor = '2026-06'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const started = press(initialMonthPagerState(keyOf('2026-06')), 1, shift)
    return { started, shift, cursor: () => cursor }
  }

  it('arms the cap only after the leave has settled', () => {
    const june = keyOf('2026-06')
    const { started } = leaveJune()
    expect(effectTypes(started.effects)).not.toContain('arm-cap')
    expect(started.state.phase).toBe('leaving')
    expect(started.state.capReached).toBe(false)

    const duringLeave = reduceMonthPager(started.state, { type: 'rows', rangeKey: june })
    expect(effectTypes(duringLeave.effects)).not.toContain('arm-cap')
    expect(duringLeave.state.phase).toBe('leaving')

    const earlyCap = reduceMonthPager(duringLeave.state, {
      type: 'cap',
      generation: duringLeave.state.generation,
    })
    expect(earlyCap.state).toBe(duringLeave.state)
    expect(earlyCap.state.capReached).toBe(false)

    const left = reduceMonthPager(duringLeave.state, {
      type: 'leave-finished',
      generation: duringLeave.state.generation,
    })
    expect(effectTypes(left.effects)).toEqual(['arm-cap'])
    expect(left.state.phase).toBe('waiting')
    expect(left.state.capReached).toBe(false)
    expect(left.state.phase).not.toBe('entering')
  })

  it('reveals when the committed range key matches and ignores a stale one', () => {
    const june = keyOf('2026-06')
    const july = keyOf('2026-07')
    const { started } = leaveJune()
    const left = reduceMonthPager(started.state, {
      type: 'leave-finished',
      generation: started.state.generation,
    })
    expect(left.state.targetKey).toBe(july)
    expect(left.state.phase).toBe('waiting')

    const stale = reduceMonthPager(left.state, { type: 'rows', rangeKey: june })
    expect(stale.state.phase).toBe('waiting')
    expect(effectTypes(stale.effects)).not.toContain('animate-enter')

    const other = reduceMonthPager(stale.state, { type: 'rows', rangeKey: keyOf('2026-05') })
    expect(other.state.phase).toBe('waiting')
    expect(effectTypes(other.effects)).not.toContain('animate-enter')

    const ready = reduceMonthPager(other.state, { type: 'rows', rangeKey: july })
    // The neighbour preview is already at rest, so the real page replaces it.
    expect(ready.state.phase).toBe('idle')
    expect(effectTypes(ready.effects)).toContain('swap')
    expect(effectTypes(ready.effects)).toContain('clear-cap')
    expect(effectTypes(ready.effects)).not.toContain('animate-enter')
    expect(effectTypes(ready.effects)).not.toContain('arm-cap')
  })

  it('does not arm the cap when the matching rows are already in', () => {
    const july = keyOf('2026-07')
    const { started } = leaveJune()
    const prefetched = reduceMonthPager(started.state, { type: 'rows', rangeKey: july })
    expect(prefetched.state.phase).toBe('leaving')
    const left = reduceMonthPager(prefetched.state, {
      type: 'leave-finished',
      generation: prefetched.state.generation,
    })
    expect(effectTypes(left.effects)).not.toContain('arm-cap')
    expect(left.state.phase).toBe('idle')
    expect(effectTypes(left.effects)).toContain('swap')
    expect(effectTypes(left.effects)).not.toContain('animate-enter')
  })

  it('arms the cap in the reduced-motion branch only once the leave is skipped', () => {
    let cursor = '2026-06'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const started = press(initialMonthPagerState(keyOf('2026-06')), 1, shift, true)
    expect(effectTypes(started.effects)).not.toContain('animate-leave')
    expect(effectTypes(started.effects)).toContain('arm-cap')
    expect(started.state.phase).toBe('waiting')
    expect(started.state.capReached).toBe(false)
  })

  it('lets the cap reveal after the leave settled, even if the key never matches', () => {
    const { started } = leaveJune()
    const left = reduceMonthPager(started.state, {
      type: 'leave-finished',
      generation: started.state.generation,
    })
    const capped = reduceMonthPager(left.state, {
      type: 'cap',
      generation: left.state.generation,
    })
    // One month: the preview is already centered, so the cap swaps instead of sliding.
    expect(left.state.phase).toBe('waiting')
    expect(capped.state.phase).toBe('idle')
    expect(effectTypes(capped.effects)).toEqual(['clear-cap', 'clear-snapshot', 'swap'])
    expect(capped.state.rowsKey).toBe(keyOf('2026-06'))
    expect(capped.state.rowsKey).not.toBe(keyOf('2026-07'))
  })
})

describe('month pager cancelled animations', () => {
  it('reaches idle from a cancelled leave without a second slide when the neighbour is ready', () => {
    const july = keyOf('2026-07')
    let cursor = '2026-06'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const started = press(initialMonthPagerState(keyOf('2026-06')), 1, shift)
    // A cancelled withTiming still delivers its callback. Treat that the same
    // as a finished one so the phase cannot stick on `leaving`.
    const left = reduceMonthPager(started.state, {
      type: 'leave-finished',
      generation: started.state.generation,
    })
    expect(left.state.phase).not.toBe('leaving')
    const ready = reduceMonthPager(left.state, { type: 'rows', rangeKey: july })
    expect(ready.state.phase).toBe('idle')
    expect(effectTypes(ready.effects)).toContain('swap')
    const late = reduceMonthPager(ready.state, {
      type: 'enter-finished',
      generation: ready.state.generation,
    })
    expect(late.state).toBe(ready.state)
    expect(late.state.net).toBe(0)
    expect(cursor).toBe('2026-07')
  })

  it('ignores a cancelled callback from an older generation', () => {
    let cursor = '2026-06'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const started = press(initialMonthPagerState(keyOf('2026-06')), 1, shift)
    const stopped = reduceMonthPager(started.state, { type: 'disabled' })
    expect(stopped.state.phase).toBe('idle')
    const late = reduceMonthPager(stopped.state, {
      type: 'leave-finished',
      generation: started.state.generation,
    })
    expect(late.state).toBe(stopped.state)
    expect(late.state.phase).toBe('idle')
    expect(late.effects).toEqual([])
  })

  it('ignores a shift during enter', () => {
    let cursor = '2026-06'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    // Reduced motion still enters (a fade). A one-month slide would have swapped.
    const started = press(initialMonthPagerState(keyOf('2026-06')), 1, shift, true)
    expect(started.state.phase).toBe('waiting')
    const entering = reduceMonthPager(started.state, {
      type: 'rows',
      rangeKey: keyOf('2026-07'),
    })
    expect(entering.state.phase).toBe('entering')
    const ignored = press(entering.state, 1, shift)
    expect(ignored.state).toBe(entering.state)
    expect(cursor).toBe('2026-07')
    // Even a shifted event that raced past the screen guard does not move.
    const raced = reduceMonthPager(entering.state, {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-08'),
      reduced: false,
    })
    expect(raced.state).toBe(entering.state)
  })

  it('ignores a return callback once a newer leave has started', () => {
    const started = reduceMonthPager(initialMonthPagerState(keyOf('2026-07')), {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-08'),
      reduced: false,
    })
    const reversed = reduceMonthPager(started.state, {
      type: 'shifted',
      applied: -1,
      rangeKey: keyOf('2026-07'),
      reduced: false,
    })
    const returning = reduceMonthPager(reversed.state, {
      type: 'leave-finished',
      generation: reversed.state.generation,
    })
    expect(returning.state.phase).toBe('returning')
    const again = reduceMonthPager(returning.state, {
      type: 'shifted',
      applied: -1,
      rangeKey: keyOf('2026-06'),
      reduced: false,
    })
    expect(again.state.phase).toBe('leaving')
    expect(again.state.net).toBe(-1)
    const late = reduceMonthPager(again.state, {
      type: 'return-finished',
      generation: returning.state.generation,
    })
    expect(late.state).toBe(again.state)
    expect(late.state.phase).toBe('leaving')
  })
})

describe('month pager rapid steps', () => {
  it('applies +1,+1,-1 from M-1 in order and returns when the net is 0', () => {
    // August is current, so July is M-1. The second +1 clamps to 0; summing
    // the taps first would land on August and slide the wrong way.
    let cursor = '2026-07'
    const appliedSteps: number[] = []
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      appliedSteps.push(step.applied)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const first = press(initialMonthPagerState(keyOf('2026-07')), 1, shift)
    const second = press(first.state, 1, shift)
    const third = press(second.state, -1, shift)
    expect(second.state).toBe(first.state)
    expect(appliedSteps).toEqual([1, 0, -1])
    expect(cursor).toBe('2026-07')
    expect(third.state.phase).toBe('leaving')
    expect(third.state.net).toBe(0)
    expect(third.state.targetKey).toBe(keyOf('2026-07'))

    const left = reduceMonthPager(third.state, {
      type: 'leave-finished',
      generation: third.state.generation,
    })
    expect(left.state.phase).toBe('returning')
    expect(effectTypes(left.effects)).toContain('animate-return')
    expect(effectTypes(left.effects)).not.toContain('animate-enter')
    const leave = first.effects.find((effect) => effect.type === 'animate-leave')
    expect(leave).toEqual({
      type: 'animate-leave',
      direction: 1,
      generation: first.state.generation,
    })

    const done = reduceMonthPager(left.state, {
      type: 'return-finished',
      generation: left.state.generation,
    })
    expect(done.state.phase).toBe('idle')
    expect(cursor).toBe('2026-07')
  })

  it('folds a second forward step into the same leave and enters on the net', () => {
    let cursor = '2026-05'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const first = press(initialMonthPagerState(keyOf('2026-05')), 1, shift)
    const second = press(first.state, 1, shift)
    expect(effectTypes(second.effects)).not.toContain('animate-leave')
    expect(second.state.phase).toBe('leaving')
    expect(second.state.net).toBe(2)
    expect(second.state.targetKey).toBe(keyOf('2026-07'))
    expect(cursor).toBe('2026-07')

    const left = reduceMonthPager(second.state, {
      type: 'leave-finished',
      generation: second.state.generation,
    })
    expect(left.state.phase).toBe('waiting')
    const ready = reduceMonthPager(left.state, { type: 'rows', rangeKey: keyOf('2026-07') })
    expect(ready.state.phase).toBe('entering')
    expect(ready.effects).toContainEqual({
      type: 'animate-enter',
      direction: 1,
      generation: second.state.generation,
    })
    expect(effectTypes(ready.effects)).not.toContain('swap')
    const done = reduceMonthPager(ready.state, {
      type: 'enter-finished',
      generation: ready.state.generation,
    })
    expect(done.state.phase).toBe('idle')
    expect(done.state.net).toBe(0)
  })

  it('snaps back when a gesture commit applies nothing', () => {
    const start = initialMonthPagerState(keyOf('2026-08'))
    const rejected = reduceMonthPager(start, {
      type: 'shifted',
      applied: 0,
      rangeKey: keyOf('2026-08'),
      reduced: false,
    })
    expect(rejected.state).toBe(start)
    expect(rejected.state.phase).toBe('idle')
    expect(rejected.effects).toEqual([{ type: 'snap-back' }])
  })
})

describe('month pager after a net-zero return', () => {
  it('slides out again when a step lands while waiting at rest', () => {
    let cursor = '2026-06'
    const shift = (delta: number): MonthShiftResult => {
      const step = stepMonth(cursor, delta)
      if (step.applied !== 0) cursor = step.landed
      return step
    }
    const back = press(initialMonthPagerState(keyOf('2026-06')), -1, shift)
    const forward = press(back.state, 1, shift)
    // May's rows land mid-flight, so June's key no longer matches.
    const stale = reduceMonthPager(forward.state, { type: 'rows', rangeKey: keyOf('2026-05') })
    const left = reduceMonthPager(stale.state, {
      type: 'leave-finished',
      generation: stale.state.generation,
    })
    expect(left.state.phase).toBe('returning')
    const rest = reduceMonthPager(left.state, {
      type: 'return-finished',
      generation: left.state.generation,
    })
    expect(rest.state.phase).toBe('waiting')
    expect(rest.state.net).toBe(0)

    const again = press(rest.state, -1, shift)
    expect(again.state.phase).toBe('leaving')
    expect(effectTypes(again.effects)).toContain('animate-leave')
    // Still showing the month we left; do not refreeze.
    expect(effectTypes(again.effects)).not.toContain('freeze')
  })
})

describe('month pager cached neighbour', () => {
  it('swaps a cached month into place without waiting or entering', () => {
    const june = keyOf('2026-06')
    const july = keyOf('2026-07')
    const started = reduceMonthPager(initialMonthPagerState(june), {
      type: 'shifted',
      applied: 1,
      rangeKey: july,
      reduced: false,
      cached: true,
    })
    expect(started.state.phase).toBe('leaving')
    expect(started.state.rowsKey).toBe(july)
    expect(effectTypes(started.effects)).toContain('animate-leave')
    expect(effectTypes(started.effects)).not.toContain('arm-cap')

    const left = reduceMonthPager(started.state, {
      type: 'leave-finished',
      generation: started.state.generation,
    })
    expect(left.state.phase).toBe('idle')
    expect(left.state.net).toBe(0)
    expect(effectTypes(left.effects)).toEqual(['clear-cap', 'clear-snapshot', 'swap'])
    expect(effectTypes(left.effects)).not.toContain('animate-enter')

    const again = reduceMonthPager(left.state, {
      type: 'shifted',
      applied: -1,
      rangeKey: june,
      reduced: false,
      cached: true,
    })
    expect(again.state.phase).toBe('leaving')
    expect(again.state.rowsKey).toBe(june)
  })

  it('fades a cached neighbour in reduced motion without waiting', () => {
    const started = reduceMonthPager(initialMonthPagerState(keyOf('2026-06')), {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-07'),
      reduced: true,
      cached: true,
    })
    expect(started.state.phase).toBe('entering')
    expect(started.state.rowsKey).toBe(keyOf('2026-07'))
    expect(effectTypes(started.effects)).toContain('animate-enter')
    expect(effectTypes(started.effects)).not.toContain('swap')
    expect(effectTypes(started.effects)).not.toContain('arm-cap')
    expect(effectTypes(started.effects)).not.toContain('animate-leave')
  })

  it('does not treat a cached first step as ready after a later uncached step', () => {
    const first = reduceMonthPager(initialMonthPagerState(keyOf('2026-05')), {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-06'),
      reduced: false,
      cached: true,
    })
    expect(first.state.rowsKey).toBe(keyOf('2026-06'))
    const second = reduceMonthPager(first.state, {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-07'),
      reduced: false,
    })
    expect(second.state.phase).toBe('leaving')
    expect(second.state.net).toBe(2)
    expect(second.state.rowsKey).toBe(keyOf('2026-06'))
    expect(second.state.targetKey).toBe(keyOf('2026-07'))
    const left = reduceMonthPager(second.state, {
      type: 'leave-finished',
      generation: second.state.generation,
    })
    expect(left.state.phase).toBe('waiting')
    expect(effectTypes(left.effects)).toEqual(['arm-cap'])
    expect(effectTypes(left.effects)).not.toContain('swap')
  })

  it('enters instead of swapping when chevrons reverse the leave (+1, -1, -1)', () => {
    // Next, then prev, then prev, while the first leave is still sliding.
    // The track is parked on month+1's preview (leaveDir +1). |net| is 1 but
    // it faces the other way, so month-1 must slide in — not swap into place.
    const june = keyOf('2026-06')
    const first = reduceMonthPager(initialMonthPagerState(june), {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-07'),
      reduced: false,
      cached: true,
    })
    expect(first.state.leaveDir).toBe(1)
    expect(first.state.phase).toBe('leaving')
    const second = reduceMonthPager(first.state, {
      type: 'shifted',
      applied: -1,
      rangeKey: june,
      reduced: false,
      cached: true,
    })
    expect(second.state.phase).toBe('leaving')
    expect(second.state.net).toBe(0)
    expect(second.state.leaveDir).toBe(1)
    const third = reduceMonthPager(second.state, {
      type: 'shifted',
      applied: -1,
      rangeKey: keyOf('2026-05'),
      reduced: false,
      cached: true,
    })
    expect(third.state.phase).toBe('leaving')
    expect(third.state.net).toBe(-1)
    expect(third.state.leaveDir).toBe(1)
    expect(third.state.rowsKey).toBe(keyOf('2026-05'))
    const left = reduceMonthPager(third.state, {
      type: 'leave-finished',
      generation: third.state.generation,
    })
    expect(left.state.phase).toBe('entering')
    expect(left.effects).toContainEqual({
      type: 'animate-enter',
      direction: -1,
      generation: third.state.generation,
    })
    expect(effectTypes(left.effects)).not.toContain('swap')
  })

  it('enters rather than swaps when the cached net is more than one month', () => {
    const first = reduceMonthPager(initialMonthPagerState(keyOf('2026-05')), {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-06'),
      reduced: false,
      cached: true,
    })
    const second = reduceMonthPager(first.state, {
      type: 'shifted',
      applied: 1,
      rangeKey: keyOf('2026-07'),
      reduced: false,
      cached: true,
    })
    expect(second.state.rowsKey).toBe(keyOf('2026-07'))
    expect(second.state.net).toBe(2)
    const left = reduceMonthPager(second.state, {
      type: 'leave-finished',
      generation: second.state.generation,
    })
    expect(left.state.phase).toBe('entering')
    expect(effectTypes(left.effects)).toContain('animate-enter')
    expect(effectTypes(left.effects)).not.toContain('swap')
    expect(effectTypes(left.effects)).not.toContain('arm-cap')
  })
})

describe('monthSwipeLeansSideways', () => {
  it('fires on a small sideways move only', () => {
    expect(monthSwipeLeansSideways(8, 2)).toBe(true)
    expect(monthSwipeLeansSideways(-8, 1)).toBe(true)
    expect(monthSwipeLeansSideways(4, 0)).toBe(false)
    expect(monthSwipeLeansSideways(8, 6)).toBe(false)
    expect(monthSwipeLeansSideways(0, 12)).toBe(false)
  })
})
