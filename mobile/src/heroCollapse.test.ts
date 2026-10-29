import { describe, expect, it } from 'vitest'
import {
  HERO_BUDGET_HEIGHT,
  HERO_BUDGET_TOP,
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
  heroCollapsedHeight,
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
    expect(heroCollapsedHeight(true)).toBe(HERO_BUDGET_TOP + HERO_BUDGET_HEIGHT + 8)
    expect(heroCollapsedHeight(true)).toBeGreaterThan(plain)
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
    expect(heroFlags(99, 100)).toBe(HERO_PAST)
    expect(heroFlags(100 - HERO_END_EPSILON, 100)).toBe(HERO_PAST | HERO_PINNED)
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
  })
})

describe('compact totals', () => {
  const totals = { income: 8_500_000, spend: 3_690_000 }

  it('is signed amounts without words', () => {
    expect(compactTotals(totals)).toEqual({ income: '+85.0k', spend: '−36.9k' })
    expect(compactTotals({ income: 0, spend: 12_345_600 })).toEqual({
      income: '+0',
      spend: '−1.23L',
    })
  })

  it('reads in full for a screen reader', () => {
    expect(compactTotalsLabel(totals)).toBe('85,000 income, 36,900 spend')
    expect(compactTotalsLabel({ income: 0, spend: 12_345_600 })).toBe('0 income, 1,23,456 spend')
  })
})
