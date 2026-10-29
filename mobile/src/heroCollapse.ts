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
export const HERO_MONTH_SCALE = 0.85
/** Top of the month row's controls inside the bar (the row starts at `space.lg` when expanded). */
export const HERO_BAR_TOP = space.sm - space.xxs
export const HERO_MONTH_SHIFT = HERO_BAR_TOP - space.lg

/** The net amount ends at this size, drawn by scaling the hero-sized text. */
export const HERO_NET_SIZE = 17
export const HERO_NET_SCALE = HERO_NET_SIZE / font.hero

/** Second line of the bar: net on the left, compact income and spend on the right. */
export const HERO_LINE2_TOP = 38
export const HERO_LINE2_HEIGHT = 22
const HERO_BAR_PAD_BOTTOM = space.sm

/** The one-budget progress row under line 2, with its gap. */
export const HERO_BUDGET_TOP = HERO_LINE2_TOP + HERO_LINE2_HEIGHT + space.xs
export const HERO_BUDGET_HEIGHT = 30

/** How far the fading pieces drift while they go (points). */
export const HERO_FADE_SHIFT = 10

/** Inside this many points of an end counts as being at it. */
export const HERO_END_EPSILON = 0.5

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

/** Height of the pinned bar. A single-budget filter adds a progress row. */
export function heroCollapsedHeight(withBudget: boolean): number {
  'worklet'
  const base = HERO_LINE2_TOP + HERO_LINE2_HEIGHT + HERO_BAR_PAD_BOTTOM
  return withBudget ? HERO_BUDGET_TOP + HERO_BUDGET_HEIGHT + HERO_BAR_PAD_BOTTOM : base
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
export function heroNetShift(top: number, height: number): number {
  'worklet'
  return HERO_LINE2_TOP + HERO_LINE2_HEIGHT / 2 - (height * HERO_NET_SCALE) / 2 - top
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

export function dragEndSettlesNow(velocityY: number | undefined): boolean {
  'worklet'
  return Math.abs(velocityY ?? 0) < HERO_FLING_VELOCITY
}

/** `+85.0k` and `−36.9k`: signs and colour carry the meaning, so no words. */
export function compactTotals(totals: Pick<ActivityTotals, 'income' | 'spend'>): {
  income: string
  spend: string
} {
  return {
    income: `+${formatPaiseCompact(totals.income)}`,
    spend: `−${formatPaiseCompact(totals.spend)}`,
  }
}

function wholeRupees(paise: number): string {
  return groupIndian(String(Math.round(Math.abs(paise) / 100)))
}

/** What a screen reader says for the compact figures, e.g. `85,000 income, 36,900 spend`. */
export function compactTotalsLabel(totals: Pick<ActivityTotals, 'income' | 'spend'>): string {
  return `${wholeRupees(totals.income)} income, ${wholeRupees(totals.spend)} spend`
}
