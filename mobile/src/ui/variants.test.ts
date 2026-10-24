import { describe, expect, it } from 'vitest'
import { control, lightColors, touchMin } from '../theme'
import { buttonColors, chipAccessibility, hitSlopFor } from './variants'

describe('buttonColors', () => {
  it('pairs each fill with its on-color', () => {
    expect(buttonColors('primary', lightColors)).toEqual({
      fill: lightColors.primary,
      text: lightColors.onPrimary,
      border: lightColors.primary,
    })
    expect(buttonColors('secondary', lightColors)).toEqual({
      fill: lightColors.surface,
      text: lightColors.primary,
      border: lightColors.primary,
    })
    expect(buttonColors('danger', lightColors)).toEqual({
      fill: lightColors.danger,
      text: lightColors.onDanger,
      border: lightColors.danger,
    })
  })

  it('draws a text button with primary ink and no chrome', () => {
    expect(buttonColors('text', lightColors)).toEqual({
      fill: 'transparent',
      text: lightColors.primary,
      border: 'transparent',
    })
  })
})

describe('hitSlopFor', () => {
  it('pads a short control out to the touch minimum', () => {
    const chip = (touchMin - control.chip) / 2
    expect(hitSlopFor(control.chip)).toEqual({ top: chip, bottom: chip })
    const back = (touchMin - control.back) / 2
    expect(hitSlopFor(control.back)).toEqual({ top: back, bottom: back })
  })

  it('returns undefined once the control is already tall enough', () => {
    expect(hitSlopFor(touchMin)).toBeUndefined()
    expect(hitSlopFor(control.button)).toBeUndefined()
  })
})

describe('chipAccessibility', () => {
  it('reports single-choice chips as selected buttons', () => {
    expect(chipAccessibility(true, false)).toEqual({
      accessibilityRole: 'button',
      accessibilityState: { selected: true },
    })
  })

  it('reports multi-choice chips as checkboxes', () => {
    expect(chipAccessibility(false, true)).toEqual({
      accessibilityRole: 'checkbox',
      accessibilityState: { checked: false },
    })
  })

  it('reports an action chip as a button with no state', () => {
    expect(chipAccessibility(undefined, false)).toEqual({
      accessibilityRole: 'button',
    })
    expect(chipAccessibility(undefined, true)).toEqual({
      accessibilityRole: 'button',
    })
  })
})
