import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listeners: [] as ((state: string) => void)[],
  remove: vi.fn(),
  restoring: false,
  tracked: 0,
}))

vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, fn: (state: string) => void) => {
      mocks.listeners.push(fn)
      return { remove: mocks.remove }
    },
  },
}))
vi.mock('../db/client', () => ({
  isMigrating: () => false,
  isRestoring: () => mocks.restoring,
  trackDbWork: <T>(fn: () => Promise<T>) => {
    mocks.tracked += 1
    return fn()
  },
}))
vi.mock('../db/taxMappings', () => ({ rolloverTaxMappings: vi.fn() }))

const { startTaxRolloverOnForeground } = await import('./rolloverOnForeground')

function emit(state: string) {
  for (const fn of mocks.listeners) fn(state)
}

beforeEach(() => {
  mocks.listeners = []
  mocks.remove.mockClear()
  mocks.restoring = false
  mocks.tracked = 0
})

describe('startTaxRolloverOnForeground', () => {
  it('runs on each return to the foreground, not on background or inactive', async () => {
    const run = vi.fn(async () => null)
    const stop = startTaxRolloverOnForeground(vi.fn(), run)
    emit('background')
    emit('inactive')
    expect(run).not.toHaveBeenCalled()
    emit('active')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    expect(mocks.tracked).toBe(1) // inside trackDbWork, so a restore waits for it
    await new Promise((resolve) => setTimeout(resolve, 0)) // let the first run settle
    emit('active')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    stop()
    expect(mocks.remove).toHaveBeenCalled()
  })

  it('does not overlap runs, skips during a restore, and reports errors', async () => {
    let finish!: () => void
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const onError = vi.fn()
    startTaxRolloverOnForeground(onError, run)
    emit('active')
    emit('active')
    expect(run).toHaveBeenCalledTimes(1)
    finish()
    await vi.waitFor(() => {
      emit('active')
      expect(run).toHaveBeenCalledTimes(2)
    })
    finish()

    mocks.restoring = true
    emit('active')
    expect(run).toHaveBeenCalledTimes(2)
    mocks.restoring = false

    const boom = new Error('locked')
    const failing = vi.fn(async () => {
      throw boom
    })
    mocks.listeners = []
    startTaxRolloverOnForeground(onError, failing)
    emit('active')
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(boom))
  })
})
