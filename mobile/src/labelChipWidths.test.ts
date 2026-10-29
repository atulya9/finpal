import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chipWidthsSnapshot,
  chipWidthsVersion,
  getChipWidth,
  measuredChipPrefix,
  MORE_CHIP_PROBE,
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

  it('does not emit when a cached width is measured again', () => {
    const listener = vi.fn()
    subscribeChipWidths(listener)
    requestChipWidths(['tax'], 1)
    setChipWidth('tax', 1, 28)
    const version = chipWidthsVersion()
    setChipWidth('tax', 1, 28)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(chipWidthsVersion()).toBe(version)
    expect(getChipWidth('tax', 1)).toBe(28)
    setChipWidth('tax', 1, 30)
    expect(listener).toHaveBeenCalledTimes(3)
    expect(getChipWidth('tax', 1)).toBe(30)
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

  it('reads a measured prefix and leaves the unmeasured tail pending', () => {
    setChipWidth('a', 1, 20)
    setChipWidth(MORE_CHIP_PROBE, 1, 24)
    expect(measuredChipPrefix(['a', 'b', MORE_CHIP_PROBE], 1)).toEqual({
      chipWidths: [20],
      moreWidth: 24,
      pending: 1,
    })
    setChipWidth('b', 1, 25)
    expect(measuredChipPrefix(['a', 'b', MORE_CHIP_PROBE], 1)).toEqual({
      chipWidths: [20, 25],
      moreWidth: 24,
      pending: 0,
    })
  })

  it('returns null until a label and the +N probe are both cached', () => {
    expect(measuredChipPrefix(['a', MORE_CHIP_PROBE], 1)).toBeNull()
    setChipWidth('a', 1, 20)
    expect(measuredChipPrefix(['a', MORE_CHIP_PROBE], 1)).toBeNull()
    resetChipWidths()
    setChipWidth(MORE_CHIP_PROBE, 1, 24)
    expect(measuredChipPrefix(['a', MORE_CHIP_PROBE], 1)).toBeNull()
  })

  it('reports an empty prefix when the first label is the one still missing', () => {
    setChipWidth('b', 1, 30)
    setChipWidth(MORE_CHIP_PROBE, 1, 24)
    expect(measuredChipPrefix(['a', 'b', MORE_CHIP_PROBE], 1)).toEqual({
      chipWidths: [],
      moreWidth: 24,
      pending: 2,
    })
  })
})
