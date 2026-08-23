import { describe, expect, it } from 'vitest'
import { MIN_BAR_PX, visibleBarPx, visibleBarValue } from './chartScale'

describe('visibleBarValue', () => {
  it('leaves zero at zero', () => {
    expect(visibleBarValue(0, 100_000, 132)).toBe(0)
  })

  it('lifts a tiny value to a few pixels of the chart height', () => {
    expect(visibleBarValue(500, 100_000, 132)).toBeCloseTo(
      100_000 * (MIN_BAR_PX / 132),
    )
  })

  it('keeps large values unchanged', () => {
    expect(visibleBarValue(100_000, 100_000, 132)).toBe(100_000)
  })
})

describe('visibleBarPx', () => {
  it('is at least a few pixels for any non-zero amount', () => {
    expect(visibleBarPx(200, 100_000, 120)).toBe(MIN_BAR_PX)
    expect(visibleBarPx(50_000, 100_000, 120)).toBe(60)
  })
})
