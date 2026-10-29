import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chipWidthsSnapshot,
  chipWidthsVersion,
  getChipWidth,
  pendingChipTexts,
  requestChipWidths,
  resetChipWidths,
  setChipWidth,
  subscribeChipWidths,
} from './labelChipWidths'

beforeEach(() => resetChipWidths())

describe('label chip widths', () => {
  it('queues unknown texts once and notifies', () => {
    const listener = vi.fn()
    subscribeChipWidths(listener)
    requestChipWidths(['tax', 'trip', 'tax'], 1)
    expect(pendingChipTexts().map((p) => p.text)).toEqual(['tax', 'trip'])
    expect(listener).toHaveBeenCalledTimes(1)
    requestChipWidths(['tax'], 1)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('caches a measured width and stops asking for it', () => {
    requestChipWidths(['tax'], 1)
    setChipWidth('tax', 1, 28)
    expect(getChipWidth('tax', 1)).toBe(28)
    expect(pendingChipTexts()).toEqual([])
    requestChipWidths(['tax'], 1)
    expect(pendingChipTexts()).toEqual([])
  })

  it('keys by font scale', () => {
    setChipWidth('tax', 1, 28)
    expect(getChipWidth('tax', 1.3)).toBeUndefined()
    requestChipWidths(['tax'], 1.3)
    expect(pendingChipTexts()).toEqual([{ text: 'tax', scale: 1.3 }])
  })

  it('ignores an empty measurement', () => {
    requestChipWidths(['tax'], 1)
    setChipWidth('tax', 1, 0)
    expect(getChipWidth('tax', 1)).toBeUndefined()
    expect(pendingChipTexts()).toHaveLength(1)
  })

  it('snapshots known widths so rows re-render only for their own labels', () => {
    expect(chipWidthsSnapshot(['a', 'b'], 1)).toBe(',')
    setChipWidth('a', 1, 20)
    const before = chipWidthsSnapshot(['a', 'b'], 1)
    expect(before).toBe('20,')
    setChipWidth('c', 1, 30)
    expect(chipWidthsSnapshot(['a', 'b'], 1)).toBe(before)
    setChipWidth('b', 1, 25)
    expect(chipWidthsSnapshot(['a', 'b'], 1)).toBe('20,25')
  })

  it('bumps the version on each change', () => {
    const start = chipWidthsVersion()
    requestChipWidths(['a'], 1)
    setChipWidth('a', 1, 10)
    expect(chipWidthsVersion()).toBe(start + 2)
  })
})
