import { describe, expect, it } from 'vitest'
import { space } from './theme'
import { clampHole, placeCard, type CardPosition } from './tourLayout'

const windowW = 400
const windowH = 800

function cardEdges(pos: CardPosition, height: number): { top: number; bottom: number } {
  if (pos.top != null) return { top: pos.top, bottom: pos.top + height }
  const bottom = windowH - (pos.bottom ?? 0)
  return { top: bottom - height, bottom }
}

describe('clampHole', () => {
  it('pushes a hole at the very top below the top inset', () => {
    const top = 48
    // Anchor sits just under the status bar; the pad would pull the ring up into it.
    const hole = clampHole({ x: 16, y: 50, width: 120, height: 36 }, windowW, windowH, {
      top,
      bottom: 24,
    })
    expect(hole.y).toBe(top + space.xs)
    expect(hole.height).toBeGreaterThan(0)
    expect(hole.y + hole.height).toBeLessThanOrEqual(windowH - 24 - space.xs)
  })

  it('clips a hole near the bottom above the bottom inset', () => {
    const bottom = 34
    const hole = clampHole({ x: 16, y: 750, width: 120, height: 48 }, windowW, windowH, {
      top: 48,
      bottom,
    })
    expect(hole.y + hole.height).toBe(windowH - bottom - space.xs)
    expect(hole.height).toBeGreaterThan(0)
    expect(hole.y).toBeGreaterThanOrEqual(48 + space.xs)
  })

  it('keeps a hole inside side insets', () => {
    const hole = clampHole({ x: 4, y: 100, width: 80, height: 40 }, windowW, windowH, {
      top: 0,
      bottom: 0,
      left: 40,
      right: 20,
    })
    expect(hole.x).toBe(40 + space.xs)
    expect(hole.x + hole.width).toBeLessThanOrEqual(windowW - 20 - space.xs)
  })
})

describe('placeCard', () => {
  it('keeps a card above a low hole below the top inset', () => {
    const topInset = 48
    const bottomInset = 24
    const cardHeight = 400
    const hole = { x: 8, y: 400, width: 160, height: 220 }
    const pos = placeCard(hole, windowH, bottomInset, topInset, cardHeight)
    const card = cardEdges(pos, cardHeight)
    // Anchoring this card just above the hole would put its top in the status bar.
    expect(hole.y - cardHeight).toBeLessThan(topInset)
    expect(card.top).toBeGreaterThanOrEqual(topInset + space.sm)
    expect(card.bottom).toBeLessThanOrEqual(windowH - bottomInset)
    // Neither side fits, so the card sits on the bottom of the safe area and overlaps the hole.
    expect(card.bottom).toBe(windowH - bottomInset)
    expect(card.top).toBeGreaterThan(topInset + space.sm)
  })

  it('places a card with no hole above the bottom inset', () => {
    const bottomInset = 24
    expect(placeCard(null, windowH, bottomInset, 48)).toEqual({
      left: space.lg,
      right: space.lg,
      bottom: bottomInset + space.lg,
    })
  })
})
