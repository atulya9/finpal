import { describe, expect, it } from 'vitest'
import {
  amoledColors,
  darkColors,
  displayAccent,
  lightColors,
  resolveTheme,
  showAmoledOption,
} from './theme'

describe('resolveTheme', () => {
  it('uses light when the preference is light', () => {
    const next = resolveTheme('light', true, 'dark')
    expect(next.scheme).toBe('light')
    expect(next.amoledActive).toBe(false)
    expect(next.colors).toBe(lightColors)
  })

  it('uses dark when the preference is dark', () => {
    const next = resolveTheme('dark', false, 'light')
    expect(next.scheme).toBe('dark')
    expect(next.colors).toBe(darkColors)
  })

  it('applies AMOLED only when the resolved scheme is dark', () => {
    expect(resolveTheme('dark', true, 'light').colors.background).toBe(
      amoledColors.background,
    )
    expect(resolveTheme('dark', true, 'light').amoledActive).toBe(true)
    expect(resolveTheme('light', true, 'dark').amoledActive).toBe(false)
  })

  it('follows the system scheme', () => {
    expect(resolveTheme('system', false, 'dark').scheme).toBe('dark')
    expect(resolveTheme('system', false, 'light').scheme).toBe('light')
    expect(resolveTheme('system', false, null).scheme).toBe('light')
  })

  it('shows AMOLED only when the resolved look is dark', () => {
    expect(showAmoledOption('dark', 'light')).toBe(true)
    expect(showAmoledOption('system', 'dark')).toBe(true)
    expect(showAmoledOption('system', 'light')).toBe(false)
    expect(showAmoledOption('light', 'dark')).toBe(false)
  })

  it('uses true black for AMOLED background', () => {
    expect(resolveTheme('dark', true, 'dark').colors.background).toBe('#000000')
    expect(resolveTheme('dark', false, 'dark').colors.background).not.toBe(
      '#000000',
    )
  })

  it('lifts month and year step buttons off AMOLED black', () => {
    expect(amoledColors.stepFill).not.toBe(amoledColors.background)
    expect(amoledColors.stepBorder).not.toBe(amoledColors.background)
    expect(amoledColors.stepBorder.toLowerCase() > '#3a3a3a').toBe(true)
    expect(lightColors.stepFill).toBe(lightColors.surface)
    expect(darkColors.stepFill).toBe(darkColors.surface)
  })

  it('uses ink on bright fills so primary and danger stay readable', () => {
    expect(darkColors.onPrimary).toBe('#121815')
    expect(darkColors.onDanger).toBe('#121815')
    expect(lightColors.onPrimary).toBe('#F7F4EC')
    expect(lightColors.onDanger).toBe('#F7F4EC')
  })

  it('lifts the selected segment above the track in every scheme', () => {
    expect(lightColors.segmentFill).not.toBe(lightColors.segmentTrack)
    expect(darkColors.segmentFill).not.toBe(darkColors.segmentTrack)
    expect(amoledColors.segmentFill).not.toBe(amoledColors.segmentTrack)
    expect(amoledColors.knob).not.toBe(amoledColors.surface)
  })

  it('keeps expense and income chrome softer than the amount ink in dark', () => {
    expect(darkColors.onDebitMuted).not.toBe(darkColors.debit)
    expect(darkColors.onCreditMuted).not.toBe(darkColors.credit)
    expect(darkColors.debitMuted).not.toBe('#450a0a')
    expect(darkColors.creditMuted).not.toBe('#052e16')
    expect(lightColors.onDebitMuted).toBe(lightColors.debit)
    expect(lightColors.onCreditMuted).toBe(lightColors.credit)
  })
})

describe('displayAccent', () => {
  it('keeps the stored hex in light mode', () => {
    expect(displayAccent('#0369A1', 'light')).toBe('#0369a1')
  })

  it('swaps a known budget swatch for a brighter dark twin', () => {
    expect(displayAccent('#0369a1', 'dark')).toBe('#38bdf8')
  })

  it('keeps the red accent in light mode and uses its bright twin in dark mode', () => {
    expect(displayAccent('#dc2626', 'light')).toBe('#dc2626')
    expect(displayAccent('#dc2626', 'dark')).toBe('#f87171')
  })

  it('lifts an unknown hex toward white in dark mode', () => {
    const next = displayAccent('#123456', 'dark')
    expect(next).not.toBe('#123456')
    expect(next.startsWith('#')).toBe(true)
  })

  it('uses a lighter slate for the unknown-slice swatch in dark mode', () => {
    expect(displayAccent('#94a3b8', 'dark')).toBe('#cbd5e1')
  })
})
