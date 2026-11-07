import { describe, expect, it } from 'vitest'
import {
  fitLabelChips,
  rowLabelChips,
  rowLabelsA11y,
  SHORT_TITLE_MAX,
  TWO_CHIP_LINE_MAX,
} from './rowLabels'

const short = 'Coffee'
const long = 'x'.repeat(SHORT_TITLE_MAX + 1)

describe('rowLabelChips (first-frame fallback)', () => {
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

describe('fitLabelChips', () => {
  // A 300pt line: the title keeps 72, so chips and gaps get 228.
  const base = { available: 300, titleMin: 72, gap: 4, moreWidth: 24 }

  it('shows nothing without labels', () => {
    expect(fitLabelChips({ ...base, chipWidths: [] })).toEqual({ shown: 0, hidden: 0 })
  })

  it('shows every label at full width when they fit', () => {
    expect(fitLabelChips({ ...base, chipWidths: [40, 50, 60] })).toEqual({ shown: 3, hidden: 0 })
  })

  it('fits exactly at the budget', () => {
    // 4+100 + 4+120 = 228
    expect(fitLabelChips({ ...base, chipWidths: [100, 120] })).toEqual({ shown: 2, hidden: 0 })
  })

  it('folds the last label into +N when it is one pixel over', () => {
    // 4+100 + 4+121 = 229 > 228; one chip plus +N: 104 + 4 + 24 = 132.
    expect(fitLabelChips({ ...base, chipWidths: [100, 121] })).toEqual({ shown: 1, hidden: 1 })
  })

  it('folds trailing labels one by one as space runs out', () => {
    // Each chip costs 54 with its gap; +N costs 28.
    const chipWidths = [50, 50, 50, 50]
    const at = (chips: number, more: boolean) => ({
      ...base,
      chipWidths,
      available: 72 + chips * 54 + (more ? 28 : 0),
    })
    expect(fitLabelChips(at(4, false))).toEqual({ shown: 4, hidden: 0 })
    expect(fitLabelChips(at(3, true))).toEqual({ shown: 3, hidden: 1 })
    expect(fitLabelChips(at(2, true))).toEqual({ shown: 2, hidden: 2 })
    expect(fitLabelChips(at(1, true))).toEqual({ shown: 1, hidden: 3 })
  })

  it('folds several at once when only one chip fits', () => {
    const input = { ...base, available: 72 + 100, chipWidths: [60, 60, 60, 60, 60] }
    expect(fitLabelChips(input)).toEqual({ shown: 1, hidden: 4 })
  })

  it('does not draw +N when nothing is folded', () => {
    // Fits only because there is no +N chip to pay for.
    expect(fitLabelChips({ ...base, available: 72 + 108, chipWidths: [50, 50] })).toEqual({
      shown: 2,
      hidden: 0,
    })
  })

  it('truncates the first label when it cannot fit even alone', () => {
    // Budget 228, label 400 wide, no +N: capped at 228 - 4.
    expect(fitLabelChips({ ...base, chipWidths: [400] })).toEqual({
      shown: 1,
      hidden: 0,
      firstMaxWidth: 224,
    })
  })

  it('reserves room for +N when the first label truncates', () => {
    // 228 - gap 4 - (gap 4 + more 24) = 196.
    expect(fitLabelChips({ ...base, chipWidths: [400, 30, 30] })).toEqual({
      shown: 1,
      hidden: 2,
      firstMaxWidth: 196,
    })
  })

  it('leaves the first label whole when it just fits with +N', () => {
    // 4+196 + 4+24 = 228
    expect(fitLabelChips({ ...base, chipWidths: [196, 30] })).toEqual({ shown: 1, hidden: 1 })
    expect(fitLabelChips({ ...base, chipWidths: [197, 30] })).toEqual({
      shown: 1,
      hidden: 1,
      firstMaxWidth: 196,
    })
  })

  it('floors a fractional cap', () => {
    expect(fitLabelChips({ ...base, available: 300.7, chipWidths: [400] }).firstMaxWidth).toBe(224)
  })

  it('drops a cap narrower than +N and shows only +N', () => {
    // Budget 55. Truncating beside +N leaves 55 - 4 - 28 = 23, under the 24pt +N,
    // so the chip is omitted and every label counts as hidden.
    expect(fitLabelChips({ ...base, available: 72 + 55, chipWidths: [400, 30] })).toEqual({
      shown: 0,
      hidden: 2,
    })
  })

  it('still truncates when the cap is exactly as wide as +N', () => {
    // Budget 56. 56 - 4 - 28 = 24, the +N width, so the first chip stays.
    expect(fitLabelChips({ ...base, available: 72 + 56, chipWidths: [400, 30] })).toEqual({
      shown: 1,
      hidden: 1,
      firstMaxWidth: 24,
    })
  })

  it('shows nothing when +N itself does not fit', () => {
    // Budget 20 is under the 28pt +N. A line shorter than the title reserve too.
    expect(fitLabelChips({ ...base, available: 72 + 20, chipWidths: [400, 30] })).toEqual({
      shown: 0,
      hidden: 0,
    })
    expect(fitLabelChips({ ...base, available: 40, chipWidths: [60, 60] })).toEqual({
      shown: 0,
      hidden: 0,
    })
    expect(fitLabelChips({ ...base, available: 0, chipWidths: [60] })).toEqual({
      shown: 0,
      hidden: 0,
    })
  })

  it('reserves a short title at its natural width', () => {
    // 4+100 + 4+121 = 229. Reserving 72 leaves 228, so the second chip folds.
    // A title naturally 40 wide leaves 260, so both chips fit.
    expect(fitLabelChips({ ...base, chipWidths: [100, 121] })).toEqual({ shown: 1, hidden: 1 })
    expect(fitLabelChips({ ...base, chipWidths: [100, 121], titleNatural: 40 })).toEqual({
      shown: 2,
      hidden: 0,
    })
  })

  it('never reserves more than titleMin', () => {
    expect(fitLabelChips({ ...base, chipWidths: [100, 121], titleNatural: 200 })).toEqual({
      shown: 1,
      hidden: 1,
    })
    expect(fitLabelChips({ ...base, chipWidths: [100, 121], titleNatural: 0 })).toEqual({
      shown: 1,
      hidden: 1,
    })
  })

  it('counts unmeasured labels as hidden and pays for +N', () => {
    // 4+100 + 4+120 = 228 exactly, with nothing left for +N.
    // One pending label means +N has to be paid, so the second chip folds too.
    expect(fitLabelChips({ ...base, chipWidths: [100, 120], pending: 1 })).toEqual({
      shown: 1,
      hidden: 2,
    })
  })

  it('shows only +N when no chip width is known yet', () => {
    expect(fitLabelChips({ ...base, chipWidths: [], pending: 3 })).toEqual({
      shown: 0,
      hidden: 3,
    })
    expect(fitLabelChips({ ...base, available: 72 + 20, chipWidths: [], pending: 3 })).toEqual({
      shown: 0,
      hidden: 0,
    })
  })

  it('keeps a short label whole beside a long name', () => {
    // A 28pt "tax" chip on a 200pt line: the title shrinks, the label stays whole.
    expect(fitLabelChips({ ...base, available: 200, chipWidths: [28] })).toEqual({
      shown: 1,
      hidden: 0,
    })
  })
})
