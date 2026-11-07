import type { ActivityTotals } from './activityTotals'
import { formatPaiseCompact, groupIndian } from './format'
import { control, font, space } from './theme'

/**
 * Activity's hero shrinks into a two-line bar as the list scrolls. Everything
 * here is arithmetic on the scroll offset, so the worklets in `ActivityHero`
 * only pick values; none of it runs through React state.
 *
 * The collapse range is `expanded height − collapsed height` in scroll
 * points. At offset 0 the hero is whole; at the range it is the bar.
 */

/** The month row: its top inset plus the 36pt step controls. Fixed, so the list spacer can match. */
export const HERO_MONTH_ROW_HEIGHT = space.lg + control.back

/** The month row scales to this much of its size. History fades instead. */
export const HERO_MONTH_SCALE = 0.75
/** Top of the month row's controls inside the bar (the row starts at `space.lg` when expanded). */
export const HERO_BAR_TOP = space.sm - space.xxs
export const HERO_MONTH_SHIFT = HERO_BAR_TOP - space.lg

/** The net amount ends at this size, drawn by scaling the hero-sized text. */
export const HERO_NET_SIZE = font.title
export const HERO_NET_SCALE = HERO_NET_SIZE / font.hero

/**
 * The month row's controls drift from their open spot to the bar's, but never
 * scale, so Cancel (which stays) sits on the trailing edge at the same height
 * as the scaled arrows' centre.
 */
export const HERO_ACTIONS_SHIFT =
  HERO_BAR_TOP + (control.back * HERO_MONTH_SCALE) / 2 - (space.lg + control.back / 2)

/**
 * Second line of the bar, just under the scaled month row: net on the left,
 * compact income, spend and moved on the right.
 */
export const HERO_LINE2_TOP = Math.round(HERO_BAR_TOP + control.back * HERO_MONTH_SCALE + space.xxs)
export const HERO_LINE2_HEIGHT = 28
const HERO_BAR_PAD_BOTTOM = space.sm

/** The one-budget progress row under line 2, with its gap. */
export const HERO_BUDGET_GAP = space.xs
export const HERO_BUDGET_HEIGHT = 30

/** The bar's text follows the system font size; past this it would crowd the rows. */
export const HERO_MAX_FONT_SCALE = 1.6

/** How far the fading pieces drift while they go (points). */
export const HERO_FADE_SHIFT = 10

/**
 * Inside this many points of an end counts as being at it. Android rounds
 * offsets to whole pixels, which is a full point at density 1.
 */
export const HERO_END_EPSILON = 1

/**
 * Where each piece fades, as fractions of the range. The words go first, the
 * compact figures arrive in the second half, so the two never share the line.
 */
export const HERO_FADE = {
  caption: [0, 0.3],
  sub: [0, 0.4],
  history: [0, 0.45],
  compact: [0.55, 1],
  filter: [0.55, 1],
  budget: [0.7, 1],
} as const

export type HeroFadeName = keyof typeof HERO_FADE

/** Geometry of the pinned bar for the system font size. All in points. */
export type HeroBar = {
  line2Top: number
  line2Height: number
  budgetTop: number
  budgetHeight: number
  /** Whole bar: line 2 (and the progress row when `withBudget`) plus the bottom pad. */
  height: number
}

/** The font scale the bar follows: at least 1, at most {@link HERO_MAX_FONT_SCALE}. */
export function heroFontScale(fontScale: number): number {
  'worklet'
  if (!Number.isFinite(fontScale)) return 1
  return Math.min(HERO_MAX_FONT_SCALE, Math.max(1, fontScale))
}

/**
 * Line 2 and the budget row hold text that scales with the system font, so
 * they grow with it. Line 1 is the 36pt controls, which do not.
 */
export function heroBar(fontScale: number, withBudget: boolean): HeroBar {
  'worklet'
  const scale = heroFontScale(fontScale)
  const line2Height = Math.ceil(HERO_LINE2_HEIGHT * scale)
  const budgetHeight = Math.ceil(HERO_BUDGET_HEIGHT * scale)
  const budgetTop = HERO_LINE2_TOP + line2Height + HERO_BUDGET_GAP
  const bottom = withBudget ? budgetTop + budgetHeight : HERO_LINE2_TOP + line2Height
  return {
    line2Top: HERO_LINE2_TOP,
    line2Height,
    budgetTop,
    budgetHeight,
    height: bottom + HERO_BAR_PAD_BOTTOM,
  }
}

/** Height of the pinned bar. A single-budget filter adds a progress row. */
export function heroCollapsedHeight(withBudget: boolean, fontScale = 1): number {
  'worklet'
  return heroBar(fontScale, withBudget).height
}

/** Scroll points over which the hero collapses. Zero while the hero is not taller than the bar. */
export function heroCollapseRange(expandedHeight: number, collapsedHeight: number): number {
  'worklet'
  return Math.max(0, expandedHeight - collapsedHeight)
}

/** An interpolation input range must increase, so a zero range reads as one point. */
export function heroInputRange(range: number): number {
  'worklet'
  return Math.max(1, range)
}

/** Offsets, in scroll points, over which a piece fades. */
export function heroFadeStops(range: number, name: HeroFadeName): [number, number] {
  'worklet'
  const span = heroInputRange(range)
  const [from, to] = HERO_FADE[name]
  return [span * from, span * to]
}

/**
 * How far the net text travels (negative is up) to centre on line 2 once it is
 * scaled. `top` and `height` are its box in the expanded hero.
 */
export function heroNetShift(top: number, height: number, line2Height = HERO_LINE2_HEIGHT): number {
  'worklet'
  return HERO_LINE2_TOP + line2Height / 2 - (height * HERO_NET_SCALE) / 2 - top
}

/** Bit set by {@link heroFlags}: past halfway, so History is gone and the compact figures read. */
export const HERO_PAST = 1
/** Bit set by {@link heroFlags}: fully collapsed, so rows scroll under the bar and it must catch taps. */
export const HERO_PINNED = 2

/** Coarse state for the few things that cannot be animated (touch handling, screen reader order). */
export function heroFlags(offset: number, range: number): number {
  'worklet'
  if (range <= 0) return 0
  let flags = 0
  if (offset >= range / 2) flags |= HERO_PAST
  if (offset >= range - HERO_END_EPSILON) flags |= HERO_PINNED
  return flags
}

/**
 * Where to settle once a drag or fling ends. `null` outside the collapse range
 * (already at an end, or overscrolled). Inside it, the nearer end wins, except
 * when the list is too short to ever reach the collapsed end: then the hero
 * would be left half-way, so it opens.
 */
export function decideHeroSnap(offset: number, range: number, maxOffset: number): number | null {
  'worklet'
  if (range <= 0) return null
  if (offset <= HERO_END_EPSILON || offset >= range - HERO_END_EPSILON) return null
  if (maxOffset < range - HERO_END_EPSILON) return 0
  return offset >= range / 2 ? range : 0
}

/** A drag that lifts slower than this (points/ms) is not followed by a fling, so it settles at once. */
export const HERO_FLING_VELOCITY = 0.15

/**
 * Whether a drag that just ended should settle the hero now rather than wait
 * for a fling to finish. A slow release has no fling. Neither has a drag that
 * ends at the top or the bottom of the list: the list has nowhere to coast to,
 * so no momentum end is coming.
 */
export function dragEndSettlesNow(
  velocityY: number | undefined,
  offset?: number,
  maxOffset?: number,
): boolean {
  'worklet'
  if (offset !== undefined && offset <= HERO_END_EPSILON) return true
  if (offset !== undefined && maxOffset !== undefined && offset >= maxOffset - HERO_END_EPSILON) {
    return true
  }
  return Math.abs(velocityY ?? 0) < HERO_FLING_VELOCITY
}

type CompactSource = Pick<ActivityTotals, 'income' | 'spend' | 'transferred'>

/**
 * `+85.0k`, `−36.9k` and `12.0k` moved: signs and colour carry the meaning, so
 * no words. A side with nothing in it is left out (null) rather than shown as 0.
 */
export function compactTotals(totals: CompactSource): {
  income: string | null
  spend: string | null
  moved: string | null
} {
  return {
    income: totals.income > 0 ? `+${formatPaiseCompact(totals.income)}` : null,
    spend: totals.spend > 0 ? `−${formatPaiseCompact(totals.spend)}` : null,
    moved: totals.transferred > 0 ? formatPaiseCompact(totals.transferred) : null,
  }
}

function wholeRupees(paise: number): string {
  return groupIndian(String(Math.round(Math.abs(paise) / 100)))
}

/** What a screen reader says for the compact figures, e.g. `85,000 income, 36,900 spend, 12,000 moved`. */
export function compactTotalsLabel(totals: CompactSource): string {
  const parts = [
    totals.income > 0 ? `${wholeRupees(totals.income)} income` : null,
    totals.spend > 0 ? `${wholeRupees(totals.spend)} spend` : null,
    totals.transferred > 0 ? `${wholeRupees(totals.transferred)} moved` : null,
  ].filter((part) => part !== null)
  return parts.length > 0 ? parts.join(', ') : 'No income or spend'
}
