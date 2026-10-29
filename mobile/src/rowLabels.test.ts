import { describe, expect, it } from 'vitest'
import { rowLabelChips, rowLabelsA11y, SHORT_TITLE_MAX, TWO_CHIP_LINE_MAX } from './rowLabels'

const short = 'Coffee'
const long = 'x'.repeat(SHORT_TITLE_MAX + 1)

describe('rowLabelChips', () => {
  it('shows nothing without labels', () => {
    expect(rowLabelChips([], short.length)).toEqual({ shown: [], hidden: 0 })
  })

  it('shows a single label for any title', () => {
    expect(rowLabelChips(['Trip'], short.length)).toEqual({ shown: ['Trip'], hidden: 0 })
    expect(rowLabelChips(['Trip'], long.length)).toEqual({ shown: ['Trip'], hidden: 0 })
  })

  it('shows two chips for a short title', () => {
    expect(rowLabelChips(['A', 'B'], short.length)).toEqual({ shown: ['A', 'B'], hidden: 0 })
  })

  it('folds the rest into +N for a short title', () => {
    expect(rowLabelChips(['A', 'B', 'C', 'D'], SHORT_TITLE_MAX)).toEqual({
      shown: ['A', 'B'],
      hidden: 2,
    })
  })

  it('shows two chips at exactly SHORT_TITLE_MAX when the labels fit', () => {
    expect(rowLabelChips(['A', 'B'], SHORT_TITLE_MAX)).toEqual({ shown: ['A', 'B'], hidden: 0 })
  })

  it('drops to one chip when long label names would overflow the line', () => {
    const half = 'y'.repeat(Math.ceil((TWO_CHIP_LINE_MAX - short.length) / 2) + 1)
    expect(rowLabelChips([half, half, 'C'], short.length)).toEqual({ shown: [half], hidden: 2 })
  })

  it('counts the +N chip against the line', () => {
    // 'Swiggy order' + 'trip' + 'reimbursable' fits two chips only without a +N.
    expect(rowLabelChips(['trip', 'reimbursable', 'work'], 12)).toEqual({
      shown: ['trip'],
      hidden: 2,
    })
  })

  it('shows one chip plus +N for a longer title', () => {
    expect(rowLabelChips(['A', 'B'], long.length)).toEqual({ shown: ['A'], hidden: 1 })
    expect(rowLabelChips(['A', 'B', 'C'], long.length)).toEqual({ shown: ['A'], hidden: 2 })
  })
})

describe('rowLabelsA11y', () => {
  it('is empty without labels', () => {
    expect(rowLabelsA11y([])).toBe('')
  })

  it('lists every label, including folded ones', () => {
    expect(rowLabelsA11y(['A', 'B', 'C'])).toBe(', labels A, B, C')
  })
})
