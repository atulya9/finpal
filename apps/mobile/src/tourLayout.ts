import type { TourRect } from './TourContext'
import { space } from './theme'

const HOLE_PAD = 6
const CARD_GAP = 12
/** Below this, the card takes whichever side of the hole has more room. */
const CARD_ROOM = 160

/**
 * Pad around the anchor, then keep the hole a few points inside the safe area
 * so the ring never sits under the status bar or the gesture bar.
 * `windowW` / `windowH` and `insets` are in the overlay root's coordinates.
 */
export function clampHole(
  rect: TourRect,
  windowW: number,
  windowH: number,
  insets: { top: number; bottom: number; left?: number; right?: number },
): TourRect {
  const leftInset = insets.left ?? 0
  const rightInset = insets.right ?? 0
  const x = Math.max(leftInset + space.xs, rect.x - HOLE_PAD)
  const y = Math.max(insets.top + space.xs, rect.y - HOLE_PAD)
  const right = Math.min(windowW - rightInset - space.xs, rect.x + rect.width + HOLE_PAD)
  const bottom = Math.min(windowH - insets.bottom - space.xs, rect.y + rect.height + HOLE_PAD)
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.max(0, bottom - y),
  }
}

export type CardPosition = {
  top?: number
  bottom?: number
  left: number
  right: number
}

/**
 * Keeps the card within [topInset + space.sm, windowH - bottomInset].
 * `cardHeight` is the measured card; until the first layout a stand-in is used.
 * When neither side of the hole fits, sit below and overlap the hole instead
 * of covering the status bar.
 */
export function placeCard(
  hole: TourRect | null,
  windowH: number,
  bottomInset: number,
  topInset: number,
  cardHeight = 0,
): CardPosition {
  const side = { left: space.lg, right: space.lg }
  if (!hole) return { ...side, bottom: bottomInset + space.lg }

  const minTop = topInset + space.sm
  const maxBottom = windowH - bottomInset
  const height = cardHeight > 0 ? cardHeight : CARD_ROOM
  const belowTop = hole.y + hole.height + CARD_GAP
  const spaceBelow = maxBottom - belowTop
  const aboveTop = hole.y - CARD_GAP - height
  const belowFits = belowTop + height <= maxBottom
  const aboveFits = aboveTop >= minTop && aboveTop + height <= maxBottom
  // Below when it has a full card of room, or at least as much as there is above the hole.
  const spaceAbove = hole.y - CARD_GAP - minTop
  const biasBelow = spaceBelow >= CARD_ROOM || spaceBelow >= spaceAbove

  // Above only when that side was chosen and the card fits there. Otherwise stay
  // below; the clamp overlaps the hole rather than letting a tall card reach up.
  let top = belowTop
  if (aboveFits && (!belowFits || !biasBelow)) top = aboveTop
  return { ...side, top: clampCardTop(top, height, minTop, maxBottom) }
}

/** Pulls `top` into the band where a card of `height` stays on screen. */
function clampCardTop(top: number, height: number, minTop: number, maxBottom: number): number {
  const lowest = maxBottom - height
  // Taller than the band: hang from just under the status bar.
  if (lowest <= minTop) return minTop
  return Math.min(Math.max(top, minTop), lowest)
}
