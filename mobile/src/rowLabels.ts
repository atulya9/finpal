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
  /** Space between items on the title line. */
  gap: number
  /** Full width of every label's chip, in label order. */
  chipWidths: readonly number[]
  /** Width of the "+N" chip. */
  moreWidth: number
}

export type LabelChipFit = {
  /** How many leading labels get a chip. */
  shown: number
  /** Labels folded into the "+N" chip (0 when everything fits). */
  hidden: number
  /** Set when even one label is too wide: the first chip is capped here and ellipsizes. */
  firstMaxWidth?: number
}

/**
 * Chips keep their full width and the title gives way down to `titleMin`.
 * When the labels no longer fit beside it, trailing labels fold into "+N" one
 * at a time. Only when one label (plus "+N") still doesn't fit does the first
 * chip get a `firstMaxWidth` and truncate.
 */
export function fitLabelChips(input: LabelChipFitInput): LabelChipFit {
  const { available, titleMin, gap, chipWidths, moreWidth } = input
  const count = chipWidths.length
  if (count === 0) return { shown: 0, hidden: 0 }
  const budget = available - titleMin
  let chipsCost = 0
  const costs: number[] = []
  for (let i = 0; i < count; i++) {
    chipsCost += gap + chipWidths[i]
    costs.push(chipsCost)
  }
  for (let shown = count; shown >= 1; shown--) {
    const hidden = count - shown
    const cost = costs[shown - 1] + (hidden > 0 ? gap + moreWidth : 0)
    if (cost <= budget) return { shown, hidden }
  }
  const hidden = count - 1
  const reserved = gap + (hidden > 0 ? gap + moreWidth : 0)
  return { shown: 1, hidden, firstMaxWidth: Math.max(0, Math.floor(budget - reserved)) }
}

/** Spoken suffix so every label is announced, however many chips are drawn. */
export function rowLabelsA11y(labels: readonly string[]): string {
  return labels.length > 0 ? `, labels ${labels.join(', ')}` : ''
}
