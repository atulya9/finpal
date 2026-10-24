import { beforeEach, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({
  pending: [] as {
    id: string
    sender: string
    body: string
    receivedAt: number
    source?: string
  }[],
  applied: [] as string[],
  seen: [] as { id: string; sender: string; source?: string }[],
  fail: false,
  access: { platform: 'android' as string, receive: true },
}))
vi.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    peekPending: async () => state.pending.slice(0, 100),
    ack: async (ids: string[]) => {
      state.pending = state.pending.filter((item) => !ids.includes(item.id))
    },
    clearPending: async () => {
      state.pending = []
    },
  }),
}))
vi.mock('./permissions', () => ({ readSmsAccess: async () => state.access }))
vi.mock('../db/client', () => ({ trackDbWork: <T>(fn: () => Promise<T>) => fn() }))
vi.mock('./reloadLedger', () => ({ smsReloadInProgress: () => false }))
vi.mock('./applySms', () => ({
  applyIncomingSms: async (message: { id: string; sender: string; source?: string }) => {
    if (state.fail && message.id === 'message:3') throw new Error('storage unavailable')
    state.applied.push(message.id)
    state.seen.push({ id: message.id, sender: message.sender, source: message.source })
    return true
  },
}))
import { drainIfAllowed } from './inbox'

beforeEach(() => {
  state.applied = []
  state.seen = []
  state.fail = false
  state.access = { platform: 'android', receive: true }
  state.pending = Array.from({ length: 155 }, (_, index) => ({
    id: `message:${index}`,
    sender: 'VM-HDFCBK-S',
    body: 'Bank text',
    receivedAt: index + 1,
  }))
})

it('drains more than one native page without losing unacknowledged texts', async () => {
  const refresh = vi.fn()
  await drainIfAllowed(refresh)
  expect(state.pending).toHaveLength(0)
  expect(state.applied).toHaveLength(155)
  expect(new Set(state.applied).size).toBe(155)
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('drops queued texts when Android SMS access is off', async () => {
  state.access = { platform: 'android', receive: false }
  state.pending = [{ id: 'message:1', sender: 'VM-HDFCBK-S', body: 'Bank text', receivedAt: 1 }]
  await drainIfAllowed(() => {})
  expect(state.pending).toHaveLength(0)
  expect(state.applied).toHaveLength(0)
})

it('drains a shortcut text on iPhone without SMS access and keeps a phone-number sender', async () => {
  state.access = { platform: 'ios', receive: false }
  state.pending = [
    {
      id: 'sms:from-shortcut',
      sender: '+91 98765 43210',
      body: 'Rs.10 debited',
      receivedAt: 5,
      source: 'shortcut',
    },
  ]
  await drainIfAllowed(() => {})
  expect(state.pending).toHaveLength(0)
  expect(state.seen).toEqual([
    { id: 'sms:from-shortcut', sender: '+91 98765 43210', source: 'shortcut' },
  ])
})

it('stops at a storage failure and retries the same pending head later', async () => {
  await (async () => {
    state.fail = true
    await drainIfAllowed(() => {})
  })()
  expect(state.pending[0]!.id).toBe('message:3')
  expect(state.applied).toHaveLength(3)
  state.fail = false
  await drainIfAllowed(() => {})
  expect(state.pending).toHaveLength(0)
  expect(state.applied).toHaveLength(155)
})
