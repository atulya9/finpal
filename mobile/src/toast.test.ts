import { describe, expect, it } from 'vitest'
import {
  ACTION_DURATION_MS,
  DEFAULT_DURATION_MS,
  emptyToastState,
  hasAction,
  toastDuration,
  toastReducer,
} from './toast'

describe('toastDuration', () => {
  it('defaults to 5000 ms for a plain message', () => {
    expect(toastDuration({ message: 'Saved' })).toBe(DEFAULT_DURATION_MS)
  })

  it('gives 6000 ms when the toast has an action', () => {
    expect(toastDuration({ message: 'Deleted', actionLabel: 'Undo' })).toBe(ACTION_DURATION_MS)
    expect(toastDuration({ message: 'Deleted', onAction: () => {} })).toBe(ACTION_DURATION_MS)
  })

  it('honours an explicit durationMs over the defaults', () => {
    expect(toastDuration({ message: 'Saved', actionLabel: 'Undo', durationMs: 1200 })).toBe(1200)
  })
})

describe('hasAction', () => {
  it('counts a label or a callback as an action', () => {
    expect(hasAction({ message: 'Saved' })).toBe(false)
    expect(hasAction({ message: 'Deleted', actionLabel: 'Undo' })).toBe(true)
    expect(hasAction({ message: 'Deleted', onAction: () => {} })).toBe(true)
  })
})

describe('toastReducer', () => {
  it('starts empty', () => {
    expect(emptyToastState.toast).toBeNull()
  })

  it('shows a toast with a resolved duration and a fresh id', () => {
    const next = toastReducer(emptyToastState, {
      type: 'show',
      spec: { message: 'Saved' },
    })
    expect(next.toast).toMatchObject({
      id: 1,
      message: 'Saved',
      durationMs: DEFAULT_DURATION_MS,
    })
    expect(next.nextId).toBe(1)
  })

  it('keeps a lift for toasts that clear a footer, and none by default', () => {
    expect(
      toastReducer(emptyToastState, { type: 'show', spec: { message: 'Saved' } }).toast?.lift,
    ).toBe(0)
    expect(
      toastReducer(emptyToastState, { type: 'show', spec: { message: 'Added', lift: 72 } }).toast
        ?.lift,
    ).toBe(72)
  })

  it('replaces the current toast when a new one shows', () => {
    let state = toastReducer(emptyToastState, {
      type: 'show',
      spec: { message: 'First' },
    })
    state = toastReducer(state, {
      type: 'show',
      spec: { message: 'Second', actionLabel: 'Undo' },
    })
    expect(state.toast?.message).toBe('Second')
    expect(state.toast?.id).toBe(2)
    expect(state.toast?.durationMs).toBe(ACTION_DURATION_MS)
  })

  it('clears on dismiss and treats dismissing nothing as a no-op', () => {
    let state = toastReducer(emptyToastState, {
      type: 'show',
      spec: { message: 'Saved' },
    })
    state = toastReducer(state, { type: 'dismiss' })
    expect(state.toast).toBeNull()
    expect(state.nextId).toBe(1)
    expect(toastReducer(state, { type: 'dismiss' })).toBe(state)
  })
})
