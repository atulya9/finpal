import { describe, expect, it } from 'vitest'
import {
  HERO_BUDGET_HEIGHT,
  HERO_ACTIONS_SHIFT,
  HERO_MAX_FONT_SCALE,
  HERO_MONTH_SCALE,
  HERO_END_EPSILON,
  HERO_FADE,
  HERO_FLING_VELOCITY,
  HERO_LINE2_HEIGHT,
  HERO_LINE2_TOP,
  HERO_NET_SCALE,
  HERO_PAST,
  HERO_PINNED,
  compactTotals,
  compactTotalsLabel,
  decideHeroSnap,
  dragEndSettlesNow,
  heroCollapseRange,
  heroBar,
  heroCollapsedHeight,
  heroFontScale,
  heroFadeStops,
  heroFlags,
  heroInputRange,
  heroNetShift,
} from './heroCollapse'

describe('collapse range', () => {
  it('is the height the hero gives up, never negative', () => {
    expect(heroCollapseRange(160, 68)).toBe(92)
    expect(heroCollapseRange(60, 68)).toBe(0)
  })

  it('reads as at least one point for interpolation', () => {
    expect(heroInputRange(0)).toBe(1)
    expect(heroInputRange(92)).toBe(92)
  })

  it('collapses further to make room for a single budget bar', () => {
    const plain = heroCollapsedHeight(false)
    expect(plain).toBe(HERO_LINE2_TOP + HERO_LINE2_HEIGHT + 8)
    expect(heroCollapsedHeight(true)).toBe(
      HERO_LINE2_TOP + HERO_LINE2_HEIGHT + 4 + HERO_BUDGET_HEIGHT + 8,
    )
    expect(heroCollapsedHeight(true)).toBeGreaterThan(plain)
  })
})

describe('bar geometry for large text', () => {
  it('matches the fixed constants at normal text size', () => {
    const bar = heroBar(1, true)
    expect(bar.line2Height).toBe(HERO_LINE2_HEIGHT)
    expect(bar.budgetHeight).toBe(HERO_BUDGET_HEIGHT)
    expect(bar.budgetTop).toBe(HERO_LINE2_TOP + HERO_LINE2_HEIGHT + 4)
  })

  it('grows line 2 and the budget row with the font size, and the bar with them', () => {
    const normal = heroBar(1, true)
    const large = heroBar(1.4, true)
    expect(large.line2Height).toBeGreaterThan(normal.line2Height)
    expect(large.budgetHeight).toBeGreaterThan(normal.budgetHeight)
    expect(large.budgetTop).toBe(HERO_LINE2_TOP + large.line2Height + 4)
    expect(large.height).toBeGreaterThan(normal.height)
    expect(heroCollapsedHeight(false, 1.4)).toBe(heroBar(1.4, false).height)
  })

  it('caps the scale, and ignores a smaller or broken one', () => {
    expect(heroFontScale(3)).toBe(HERO_MAX_FONT_SCALE)
    expect(heroBar(3, true)).toEqual(heroBar(HERO_MAX_FONT_SCALE, true))
    expect(heroFontScale(0.8)).toBe(1)
    expect(heroFontScale(Number.NaN)).toBe(1)
  })

  it('centres the scaled net on the taller line 2', () => {
    const line2 = heroBar(1.5, false).line2Height
    const shift = heroNetShift(70, 48, line2)
    const mid = 70 + shift + (48 * HERO_NET_SCALE) / 2
    expect(mid).toBeCloseTo(HERO_LINE2_TOP + line2 / 2, 5)
  })
})

describe('month row actions', () => {
  it('move up to the scaled row centre without scaling', () => {
    expect(HERO_ACTIONS_SHIFT).toBeCloseTo(6 + (36 * HERO_MONTH_SCALE) / 2 - 34, 5)
    expect(HERO_ACTIONS_SHIFT).toBeLessThan(0)
  })
})

describe('fade stops', () => {
  it('scale with the range and stay ordered', () => {
    for (const name of Object.keys(HERO_FADE) as (keyof typeof HERO_FADE)[]) {
      const [from, to] = heroFadeStops(100, name)
      expect(to).toBeGreaterThan(from)
      expect(from).toBeGreaterThanOrEqual(0)
      expect(to).toBeLessThanOrEqual(100)
    }
    const [from, to] = heroFadeStops(200, 'compact')
    expect(from).toBeCloseTo(110, 5)
    expect(to).toBe(200)
  })

  it('stay increasing when there is no range', () => {
    const [from, to] = heroFadeStops(0, 'history')
    expect(to).toBeGreaterThan(from)
  })

  it('bring the compact figures in only after the words are gone', () => {
    expect(heroFadeStops(100, 'sub')[1]).toBeLessThan(heroFadeStops(100, 'compact')[0])
    expect(heroFadeStops(100, 'history')[1]).toBeLessThan(heroFadeStops(100, 'compact')[0])
  })
})

describe('heroNetShift', () => {
  it('moves the scaled net onto the middle of line 2', () => {
    const top = 70
    const height = 48
    const shift = heroNetShift(top, height)
    const scaledTop = top + shift
    const scaledMid = scaledTop + (height * HERO_NET_SCALE) / 2
    expect(scaledMid).toBeCloseTo(HERO_LINE2_TOP + HERO_LINE2_HEIGHT / 2, 5)
    expect(shift).toBeLessThan(0)
  })
})

describe('heroFlags', () => {
  it('flags past halfway and fully collapsed', () => {
    expect(heroFlags(0, 100)).toBe(0)
    expect(heroFlags(49, 100)).toBe(0)
    expect(heroFlags(50, 100)).toBe(HERO_PAST)
    expect(heroFlags(98, 100)).toBe(HERO_PAST)
    expect(heroFlags(100 - HERO_END_EPSILON, 100)).toBe(HERO_PAST | HERO_PINNED)
    // A pixel of rounding at density 1 must not unpin a settled bar.
    expect(heroFlags(99.5, 100)).toBe(HERO_PAST | HERO_PINNED)
    expect(heroFlags(300, 100)).toBe(HERO_PAST | HERO_PINNED)
  })

  it('never pins a hero that has no range', () => {
    expect(heroFlags(0, 0)).toBe(0)
    expect(heroFlags(40, 0)).toBe(0)
  })
})

describe('decideHeroSnap', () => {
  it('does nothing at either end or when overscrolled', () => {
    expect(decideHeroSnap(-30, 100, 900)).toBeNull()
    expect(decideHeroSnap(0, 100, 900)).toBeNull()
    expect(decideHeroSnap(0.9, 100, 900)).toBeNull()
    expect(decideHeroSnap(99.1, 100, 900)).toBeNull()
    expect(decideHeroSnap(100, 100, 900)).toBeNull()
    expect(decideHeroSnap(480, 100, 900)).toBeNull()
  })

  it('goes to the nearer end inside the range', () => {
    expect(decideHeroSnap(10, 100, 900)).toBe(0)
    expect(decideHeroSnap(49, 100, 900)).toBe(0)
    expect(decideHeroSnap(50, 100, 900)).toBe(100)
    expect(decideHeroSnap(90, 100, 900)).toBe(100)
  })

  it('opens when the list is too short to collapse fully', () => {
    expect(decideHeroSnap(60, 100, 70)).toBe(0)
    expect(decideHeroSnap(60, 100, 100)).toBe(100)
  })

  it('does nothing without a range', () => {
    expect(decideHeroSnap(5, 0, 900)).toBeNull()
  })
})

describe('dragEndSettlesNow', () => {
  it('waits for the fling to end, and settles a slow release at once', () => {
    expect(dragEndSettlesNow(0)).toBe(true)
    expect(dragEndSettlesNow(undefined)).toBe(true)
    expect(dragEndSettlesNow(HERO_FLING_VELOCITY / 2)).toBe(true)
    expect(dragEndSettlesNow(-HERO_FLING_VELOCITY * 2)).toBe(false)
    expect(dragEndSettlesNow(1.4)).toBe(false)
    expect(dragEndSettlesNow(1.4, 300, 900)).toBe(false)
  })

  it('settles at once at the top or bottom, where no fling can follow', () => {
    expect(dragEndSettlesNow(1.4, 0, 900)).toBe(true)
    expect(dragEndSettlesNow(1.4, -20, 900)).toBe(true)
    expect(dragEndSettlesNow(1.4, 900, 900)).toBe(true)
    expect(dragEndSettlesNow(1.4, 40, 40)).toBe(true)
  })
})

describe('compact totals', () => {
  const totals = { income: 8_500_000, spend: 3_690_000, transferred: 1_200_000 }

  it('is signed amounts without words, with moved unsigned', () => {
    expect(compactTotals(totals)).toEqual({ income: '+85.0k', spend: '−36.9k', moved: '12.0k' })
  })

  it('leaves out empty sides', () => {
    expect(compactTotals({ income: 0, spend: 12_345_600, transferred: 0 })).toEqual({
      income: null,
      spend: '−1.23L',
      moved: null,
    })
  })

  it('reads in full for a screen reader', () => {
    expect(compactTotalsLabel(totals)).toBe('85,000 income, 36,900 spend, 12,000 moved')
    expect(compactTotalsLabel({ income: 0, spend: 12_345_600, transferred: 0 })).toBe(
      '1,23,456 spend',
    )
    expect(compactTotalsLabel({ income: 0, spend: 0, transferred: 0 })).toBe('No income or spend')
  })
})
