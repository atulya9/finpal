/**
 * Fallback for the first frame, before chip widths are measured: a character
 * budget, not a promise. Once widths exist, `fitLabelChips` decides instead.
 */

/** Title length (characters) up to which a row has room for a second label chip. */
export const SHORT_TITLE_MAX = 14

/** Characters the title line holds for a short title plus two chips; past it, one chip. */
export const TWO_CHIP_LINE_MAX = 22

/** Characters a "+N" chip costs on the line. */
const MORE_CHIP_COST = 3

export type RowLabelChips = {
  /** Labels drawn as chips, in their given order. */
  shown: string[]
  /** Labels folded into the "+N" chip (0 when everything fits). */
  hidden: number
}

/**
 * Which labels get a chip on the title line, by character count. Two chips only when the title is
 * short and the title plus both labels fit the line; otherwise one, and the
 * rest fold into "+N". Chips also ellipsize, so this is a budget, not a promise.
 */
export function rowLabelChips(labels: readonly string[], titleLength: number): RowLabelChips {
  const pair = labels.length >= 2 ? labels[0].length + labels[1].length : 0
  const more = labels.length > 2 ? MORE_CHIP_COST : 0
  const two = titleLength <= SHORT_TITLE_MAX && titleLength + pair + more <= TWO_CHIP_LINE_MAX
  const shown = labels.slice(0, two ? 2 : 1)
  return { shown, hidden: labels.length - shown.length }
}

export type LabelChipFitInput = {
  /** Width of the title line. */
  available: number
  /** Narrowest the title may get before labels fold. */
  titleMin: number
  /**
   * Natural single-line width of the title. When it is shorter than `titleMin`,
   * only that much is reserved, so chips can use the free space beside it.
   */
  titleNatural?: number
  /** Space between items on the title line. */
  gap: number
  /** Full width of each measured label's chip, in label order. */
  chipWidths: readonly number[]
  /** Width of the "+N" chip. */
  moreWidth: number
  /** Labels after `chipWidths` that aren't measured yet. They count as hidden. */
  pending?: number
}

export type LabelChipFit = {
  /** How many leading labels get a chip. */
  shown: number
  /** Labels folded into the "+N" chip (0 when everything fits). */
  hidden: number
  /**
   * Set when the first chip has to ellipsize. Never narrower than `moreWidth`:
   * a smaller cap is dropped, and the row shows "+N" alone, or nothing.
   */
  firstMaxWidth?: number
}

/**
 * Chips keep their full width and the title gives way down to `titleMin`,
 * or to its natural width when that is shorter. When the labels no longer
 * fit beside it, trailing labels fold into "+N" one at a time. Only when one
 * label (plus "+N") still doesn't fit does the first chip truncate, and only
 * if the cap is at least as wide as "+N". Otherwise the row shows "+N" alone,
 * or nothing when "+N" itself doesn't fit. `pending` labels aren't measured
 * yet and count as hidden the whole time.
 */
export function fitLabelChips(input: LabelChipFitInput): LabelChipFit {
  const { available, titleMin, gap, chipWidths, moreWidth } = input
  const pending = input.pending ?? 0
  const count = chipWidths.length
  if (count === 0 && pending === 0) return { shown: 0, hidden: 0 }
  const titleHeld =
    input.titleNatural !== undefined && input.titleNatural > 0
      ? Math.min(input.titleNatural, titleMin)
      : titleMin
  const budget = available - titleHeld
  if (count === 0) {
    if (gap + moreWidth <= budget) return { shown: 0, hidden: pending }
    return { shown: 0, hidden: 0 }
  }
  let chipsCost = 0
  const costs: number[] = []
  for (let i = 0; i < count; i++) {
    chipsCost += gap + chipWidths[i]
    costs.push(chipsCost)
  }
  for (let shown = count; shown >= 1; shown--) {
    const folded = count - shown
    // Pending labels are hidden too, so "+N" is paid even when every measured chip fits.
    const cost = costs[shown - 1] + (folded + pending > 0 ? gap + moreWidth : 0)
    if (cost <= budget) return { shown, hidden: folded + pending }
  }
  const folded = count - 1
  const reserved = gap + (folded + pending > 0 ? gap + moreWidth : 0)
  const firstMaxWidth = Math.max(0, Math.floor(budget - reserved))
  // A sliver thinner than "+N" isn't a useful label.
  if (firstMaxWidth < moreWidth) {
    if (gap + moreWidth <= budget) return { shown: 0, hidden: count + pending }
    return { shown: 0, hidden: 0 }
  }
  return { shown: 1, hidden: folded + pending, firstMaxWidth }
}

/** Spoken suffix so every label is announced, however many chips are drawn. */
export function rowLabelsA11y(labels: readonly string[]): string {
  return labels.length > 0 ? `, labels ${labels.join(', ')}` : ''
}
