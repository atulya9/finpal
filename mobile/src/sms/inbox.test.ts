import { beforeEach, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({
  pending: [] as { id: string; sender: string; body: string; receivedAt: number }[],
  applied: [] as string[], fail: false,
}))
vi.mock('expo', () => ({ requireOptionalNativeModule: () => ({
  peekPending: async () => state.pending.slice(0, 100),
  ack: async (ids: string[]) => { state.pending = state.pending.filter(item => !ids.includes(item.id)) },
  clearPending: async () => { state.pending = [] },
}) }))
vi.mock('./permissions', () => ({ readSmsAccess: async () => ({ receive: true }) }))
vi.mock('./reloadLedger', () => ({ smsReloadInProgress: () => false }))
vi.mock('./applySms', () => ({ applyIncomingSms: async (message: { id: string }) => {
  if (state.fail && message.id === 'message:3') throw new Error('storage unavailable')
  state.applied.push(message.id)
  return true
} }))
import { drainIfAllowed } from './inbox'

beforeEach(() => {
  state.applied = []
  state.fail = false
  state.pending = Array.from({ length: 155 }, (_, index) => ({ id: `message:${index}`, sender: 'VM-HDFCBK-S', body: 'Bank text', receivedAt: index + 1 }))
})

it('drains more than one native page without losing unacknowledged texts', async () => {
  const refresh = vi.fn()
  await drainIfAllowed(refresh)
  expect(state.pending).toHaveLength(0)
  expect(state.applied).toHaveLength(155)
  expect(new Set(state.applied).size).toBe(155)
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('stops at a storage failure and retries the same pending head later', async () => {
  await (async () => { state.fail = true; await drainIfAllowed(() => {}) })()
  expect(state.pending[0]!.id).toBe('message:3')
  expect(state.applied).toHaveLength(3)
  state.fail = false
  await drainIfAllowed(() => {})
  expect(state.pending).toHaveLength(0)
  expect(state.applied).toHaveLength(155)
})
