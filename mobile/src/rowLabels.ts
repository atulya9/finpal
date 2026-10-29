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
 * Which labels get a chip on the title line. Two chips only when the title is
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

/** Spoken suffix so every label is announced, however many chips are drawn. */
export function rowLabelsA11y(labels: readonly string[]): string {
  return labels.length > 0 ? `, labels ${labels.join(', ')}` : ''
}
