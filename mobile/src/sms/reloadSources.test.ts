import { beforeEach, expect, it, vi } from 'vitest'
import type { IncomingSms } from './capture'

const state = vi.hoisted(() => ({
  access: { platform: 'android', read: true, receive: true, blocked: false },
  saved: [] as { message_id: string; sender: string; body: string; received_at: number }[],
  inbox: [] as {
    id: string
    sender: string
    body: string
    receivedAt: number
    cursorDate: number
    cursorId: string
  }[],
  reloading: false,
  failRead: false,
}))
const native = vi.hoisted(() => ({
  countInbox: vi.fn(async () => state.inbox.length),
  readInboxPage: vi.fn(),
  readInboxAfter: vi.fn(async (date: number, id: string, limit: number) => {
    if (state.failRead) throw new Error('Inbox unavailable')
    return state.inbox
      .filter(
        (row) =>
          row.cursorDate > date || (row.cursorDate === date && Number(row.cursorId) > Number(id)),
      )
      .slice(0, limit)
  }),
}))
vi.mock('expo', () => ({ requireOptionalNativeModule: () => native }))
vi.mock('./permissions', () => ({
  readSmsAccess: async () => state.access,
  requestSmsAccess: async () => state.access,
}))
vi.mock('../db/client', () => ({ getDb: async () => ({ getAllAsync: async () => state.saved }) }))
vi.mock('./reloadLedger', () => ({
  smsReloadInProgress: () => state.reloading,
  markSmsReload: (active: boolean) => {
    state.reloading = active
  },
  replaceSmsLedger: vi.fn(async (_messages: readonly IncomingSms[], _onProgress: unknown) => 0),
  countSmsLedger: async (messages: number) => ({ messages }),
  describeReloadTiming: () => '',
}))
import { mergeSmsSources, reloadSmsInbox } from './reloadInbox'
import { replaceSmsLedger } from './reloadLedger'

beforeEach(() => {
  vi.clearAllMocks()
  state.access.read = true
  state.reloading = false
  state.failRead = false
  state.saved = [
    { message_id: 'archived', sender: 'VM-HDFCBK-S', body: 'Bank text', received_at: 1 },
  ]
  state.inbox = Array.from({ length: 450 }, (_, index) => ({
    id: `inbox:${index}`,
    sender: 'VM-HDFCBK-S',
    body: `Bank text ${index}`,
    receivedAt: index + 100,
    cursorDate: Math.floor(index / 3) + 100,
    cursorId: String(index + 1),
  }))
})

it('deduplicates an exact SMS across sources and keeps separate later payments', () => {
  const message: IncomingSms = {
    id: 'live:1',
    sender: 'VM-HDFCBK-S',
    body: 'Bank text',
    receivedAt: 1,
    source: 'saved',
  }
  expect(
    mergeSmsSources(
      [message],
      [
        {
          ...message,
          id: 'inbox:1',
          sender: ' vm-hdfcbk-s ',
          body: ' Bank text ',
          source: 'inbox',
        },
        { ...message, id: 'inbox:2', receivedAt: 2, source: 'inbox' },
      ],
    ).map((row) => row.id),
  ).toEqual(['live:1', 'inbox:2'])
})

it('uses stable keyset cursors across pages and retains archived source texts', async () => {
  await reloadSmsInbox(() => {})
  expect(native.readInboxPage).not.toHaveBeenCalled()
  expect(native.readInboxAfter.mock.calls).toEqual([
    [0, '0', 200],
    [166, '200', 200],
    [233, '400', 200],
  ])
  const messages = vi.mocked(replaceSmsLedger).mock.calls[0]![0]
  expect(messages).toHaveLength(451)
  expect(messages[0]!.id).toBe('archived')
  expect(state.reloading).toBe(false)
})

it('counts inbox rows the native reader skipped toward reading progress', async () => {
  // Native leaves unbookable senders behind and reports how many rows each page passed.
  native.readInboxAfter
    .mockImplementationOnce(async () => [
      { ...state.inbox[0]!, scanned: 150 },
      { ...state.inbox[1]!, scanned: 400 },
    ])
    .mockImplementationOnce(async () => [])
  const reading: number[] = []
  await reloadSmsInbox((progress) => {
    if (progress.phase === 'reading') reading.push(progress.done)
  })
  expect(reading).toEqual([0, 400, 450])
  expect(vi.mocked(replaceSmsLedger).mock.calls[0]![0]).toHaveLength(3)
})

it('counts texts the native reader skipped as read, so the summary does not say the inbox was empty', async () => {
  native.readInboxAfter
    .mockImplementationOnce(async () => [{ ...state.inbox[0]!, scanned: 120 }])
    .mockImplementationOnce(async () => [])
  const result = await reloadSmsInbox(() => {})
  // All 450 inbox rows were passed (449 left behind natively) plus the one saved text.
  expect(result.counts.messages).toBe(451)
})

it('reports an inbox with no bookable sender as read, not empty', async () => {
  native.readInboxAfter.mockImplementationOnce(async () => [])
  const result = await reloadSmsInbox(() => {})
  expect(result.counts.messages).toBe(451)
})

it('retains saved texts after the phone inbox is emptied', async () => {
  state.inbox = []
  const result = await reloadSmsInbox(() => {})
  expect(result.source).toBe('combined')
  expect(vi.mocked(replaceSmsLedger).mock.calls[0]![0].map((row) => row.id)).toEqual(['archived'])
})

it('replays saved texts when inbox permission is denied', async () => {
  state.access.read = false
  const result = await reloadSmsInbox(() => {})
  expect(result.source).toBe('saved')
  expect(native.countInbox).not.toHaveBeenCalled()
  expect(vi.mocked(replaceSmsLedger).mock.calls[0]![0]).toHaveLength(1)
})

it('leaves the existing projection intact when reading the inbox fails', async () => {
  state.failRead = true
  await expect(reloadSmsInbox(() => {})).rejects.toThrow('Inbox unavailable')
  expect(replaceSmsLedger).not.toHaveBeenCalled()
  expect(state.reloading).toBe(false)
})
