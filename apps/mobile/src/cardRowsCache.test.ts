import { describe, expect, it, vi } from 'vitest'
import { createRowsCache, type CacheWindow } from './cardRowsCache'

const oct = { from: 1, to: 2 }
const nov = { from: 2, to: 3 }

function loader() {
  const calls: CacheWindow[] = []
  const load = vi.fn(async (window: CacheWindow) => {
    calls.push(window)
    return [`${window.from}-${calls.length}`]
  })
  return { load, calls }
}

describe('card rows cache', () => {
  it('shares one read per window and refresh key', async () => {
    const { load } = loader()
    const cache = createRowsCache(load, 4)
    const a = cache.read(oct, 0)
    const b = cache.read(oct, 0)
    expect(a).toBe(b)
    expect(cache.peek(oct, 0)).toBeNull()
    await a.pending
    expect(cache.peek(oct, 0)).toEqual(['1-1'])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('reads again when the refresh key changes', async () => {
    const { load } = loader()
    const cache = createRowsCache(load, 4)
    await cache.read(oct, 0).pending
    const next = cache.read(oct, 1)
    await next.pending
    expect(load).toHaveBeenCalledTimes(2)
    expect(next.rows).toEqual(['1-2'])
    expect(cache.peek(oct, 0)).toBeNull()
    expect(cache.size()).toBe(1)
  })

  it('drops the least recently read window past the limit', async () => {
    const { load } = loader()
    const cache = createRowsCache(load, 2)
    const third = { from: 3, to: 4 }
    await cache.read(oct, 0).pending
    await cache.read(nov, 0).pending
    cache.read(oct, 0) // October is now the most recent
    await cache.read(third, 0).pending
    expect(cache.size()).toBe(2)
    expect(cache.peek(nov, 0)).toBeNull()
    expect(cache.peek(oct, 0)).toEqual(['1-1'])
  })

  it('forgets a failed read so the next one tries again', async () => {
    const load = vi
      .fn<(window: CacheWindow) => Promise<string[]>>()
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValueOnce(['ok'])
    const cache = createRowsCache(load, 4)
    const failed = cache.read(oct, 0)
    await failed.pending
    expect(failed.rows).toBeNull()
    expect(cache.size()).toBe(0)
    const retry = cache.read(oct, 0)
    await retry.pending
    expect(retry.rows).toEqual(['ok'])
  })

  it('keeps a newer entry when an older read for the window fails late', async () => {
    let fail: (error: Error) => void = () => {}
    const load = vi
      .fn<(window: CacheWindow) => Promise<string[]>>()
      .mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)))
      .mockResolvedValueOnce(['fresh'])
    const cache = createRowsCache(load, 4)
    const old = cache.read(oct, 0)
    const fresh = cache.read(oct, 1)
    await fresh.pending
    fail(new Error('late'))
    await old.pending
    expect(cache.peek(oct, 1)).toEqual(['fresh'])
  })
})
