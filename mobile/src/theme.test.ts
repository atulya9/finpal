import { describe, expect, it } from 'vitest'
import {
  ACCENTS,
  DARK_PALETTES,
  LIGHT_PALETTES,
  accentAfterPalette,
  accentTokensFor,
  amoledColors,
  darkColors,
  displayAccent,
  lightColors,
  resolveTheme,
  type AccentId,
  type DarkPaletteId,
  type LightPaletteId,
} from './theme'

/** WCAG relative luminance for a #rrggbb color. */
function relativeLuminance(hex: string): number {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  const channel = (value: number) => {
    const s = value / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const r = channel((n >> 16) & 255)
  const g = channel((n >> 8) & 255)
  const b = channel(n & 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: string, b: string): number {
  const lighter = Math.max(relativeLuminance(a), relativeLuminance(b))
  const darker = Math.min(relativeLuminance(a), relativeLuminance(b))
  return (lighter + 0.05) / (darker + 0.05)
}

const paper = { palette: 'paper' as const, accent: 'teal' as const }
const forest = { palette: 'forest' as const, accent: 'teal' as const }

describe('resolveTheme', () => {
  it('uses light when the preference is light', () => {
    const next = resolveTheme('light', 'dark')
    expect(next.scheme).toBe('light')
    expect(next.colors).toBe(lightColors)
    expect(next.palette).toBe('paper')
    expect(next.accent).toBe('teal')
  })

  it('uses dark when the preference is dark', () => {
    const next = resolveTheme('dark', 'light')
    expect(next.scheme).toBe('dark')
    expect(next.colors).toBe(darkColors)
    expect(next.palette).toBe('forest')
  })

  it('follows the system scheme', () => {
    expect(resolveTheme('system', 'dark').scheme).toBe('dark')
    expect(resolveTheme('system', 'light').scheme).toBe('light')
    expect(resolveTheme('system', null).scheme).toBe('light')
    expect(resolveTheme('system', 'unspecified').scheme).toBe('light')
  })

  it('keeps teal on paper, forest, and black identical to the historical palettes', () => {
    expect(
      resolveTheme('light', 'dark', paper, { palette: 'midnight', accent: 'rose' }).colors,
    ).toBe(lightColors)
    expect(resolveTheme('dark', 'light', { palette: 'snow', accent: 'rose' }, forest).colors).toBe(
      darkColors,
    )
    expect(
      resolveTheme(
        'dark',
        'light',
        { palette: 'mist', accent: 'rose' },
        {
          palette: 'black',
          accent: 'teal',
        },
      ).colors,
    ).toBe(amoledColors)
  })

  it('uses true black only for the black palette', () => {
    expect(
      resolveTheme('dark', 'dark', paper, { palette: 'black', accent: 'teal' }).colors.background,
    ).toBe('#000000')
    expect(resolveTheme('dark', 'dark').colors.background).not.toBe('#000000')
  })

  it('lifts month and year step buttons off true black', () => {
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
    for (const palette of [...LIGHT_PALETTES, ...DARK_PALETTES]) {
      expect(palette.colors.segmentFill).not.toBe(palette.colors.segmentTrack)
      if (palette.colors.surface === palette.colors.background) {
        expect(palette.colors.stepFill).not.toBe(palette.colors.background)
        expect(palette.colors.knob).not.toBe(palette.colors.surface)
      }
    }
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

describe('palettes', () => {
  it('lists a light and a dark set with historical defaults first', () => {
    expect(LIGHT_PALETTES.map((palette) => palette.id)).toEqual(['paper', 'snow', 'mist'])
    expect(DARK_PALETTES.map((palette) => palette.id)).toEqual([
      'forest',
      'graphite',
      'midnight',
      'black',
    ])
    expect(LIGHT_PALETTES.map((palette) => palette.suggestedAccent)).toEqual([
      'teal',
      'slate',
      'indigo',
    ])
    expect(DARK_PALETTES.map((palette) => palette.suggestedAccent)).toEqual([
      'teal',
      'slate',
      'indigo',
      'teal',
    ])
    expect(LIGHT_PALETTES[0]!.colors).toBe(lightColors)
    expect(DARK_PALETTES[0]!.colors).toBe(darkColors)
    expect(DARK_PALETTES.find((palette) => palette.id === 'black')!.colors).toBe(amoledColors)
  })

  it('uses the example neutrals for the new palettes', () => {
    const byId = Object.fromEntries(
      [...LIGHT_PALETTES, ...DARK_PALETTES].map((palette) => [palette.id, palette.colors]),
    )
    expect(byId.snow).toMatchObject({ background: '#F2F2F0', surface: '#FFFFFF' })
    expect(byId.mist).toMatchObject({ background: '#E3E8EE', surface: '#F4F7FA' })
    expect(byId.graphite).toMatchObject({ background: '#1A1A1B', surface: '#252628' })
    expect(byId.midnight).toMatchObject({ background: '#0F1522', surface: '#182033' })
  })

  it('keeps Graphite visibly apart from Forest', () => {
    const byId = Object.fromEntries(DARK_PALETTES.map((palette) => [palette.id, palette.colors]))
    // Neutral grey (no green cast) and a step lighter than Forest.
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    const [r, g, b] = rgb(byId.graphite.surface)
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(4)
    expect(contrastRatio(byId.graphite.background, '#000000')).toBeGreaterThan(
      contrastRatio(byId.forest.background, '#000000'),
    )
  })

  it('adopts the suggested accent only when the user has not chosen one', () => {
    expect(accentAfterPalette(false, 'rose', 'snow')).toBe('slate')
    expect(accentAfterPalette(false, 'teal', 'midnight')).toBe('indigo')
    expect(accentAfterPalette(true, 'rose', 'snow')).toBe('rose')
    expect(accentAfterPalette(true, 'teal', 'black')).toBe('teal')
    expect(accentAfterPalette(false, 'indigo', 'paper')).toBe('teal')
  })
})

describe('accents', () => {
  it('defines light, dark, and black tokens for every accent', () => {
    expect(ACCENTS.map((accent) => accent.id)).toEqual([
      'teal',
      'indigo',
      'plum',
      'rose',
      'amber',
      'slate',
    ])
    for (const accent of ACCENTS) {
      for (const scheme of ['light', 'dark', 'amoled'] as const) {
        const tokens = accent[scheme]
        expect(tokens.primary).toMatch(/^#[0-9A-Fa-f]{6}$/)
        expect(tokens.primaryMuted).toMatch(/^#[0-9A-Fa-f]{6}$/)
        expect(tokens.onPrimary).toMatch(/^#[0-9A-Fa-f]{6}$/)
        expect(contrastRatio(tokens.primary, tokens.onPrimary)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('picks the accent variant for the palette', () => {
    const indigo = ACCENTS.find((accent) => accent.id === 'indigo')!
    const rose = ACCENTS.find((accent) => accent.id === 'rose')!
    expect(
      resolveTheme('light', 'dark', { palette: 'mist', accent: 'indigo' }, forest).colors.primary,
    ).toBe(indigo.light.primary)
    expect(
      resolveTheme('dark', 'light', paper, { palette: 'graphite', accent: 'rose' }).colors.primary,
    ).toBe(rose.dark.primary)
    expect(
      resolveTheme('dark', 'light', paper, { palette: 'midnight', accent: 'rose' }).colors
        .primaryMuted,
    ).toBe(rose.dark.primaryMuted)
    const black = resolveTheme('dark', 'light', paper, { palette: 'black', accent: 'rose' }).colors
    expect(black.primary).toBe(rose.amoled.primary)
    expect(black.primaryMuted).toBe(rose.amoled.primaryMuted)
    expect(black.onPrimary).toBe(rose.amoled.onPrimary)
    expect(black.background).toBe(amoledColors.background)
    expect(accentTokensFor('black', 'rose')).toBe(rose.amoled)
    expect(accentTokensFor('forest', 'rose')).toBe(rose.dark)
    expect(accentTokensFor('snow', 'rose')).toBe(rose.light)
    expect(
      resolveTheme(
        'system',
        'dark',
        { palette: 'snow', accent: 'indigo' },
        {
          palette: 'midnight',
          accent: 'rose',
        },
      ).colors.primary,
    ).toBe(rose.dark.primary)
    expect(
      resolveTheme(
        'system',
        null,
        { palette: 'mist', accent: 'indigo' },
        {
          palette: 'black',
          accent: 'rose',
        },
      ).colors.primary,
    ).toBe(indigo.light.primary)

    const themed = resolveTheme(
      'light',
      'light',
      { palette: 'paper', accent: 'rose' },
      forest,
    ).colors
    expect(themed.primary).toBe(rose.light.primary)
    expect(themed.debit).toBe(lightColors.debit)
    expect(themed.credit).toBe(lightColors.credit)
    expect(themed.danger).toBe(lightColors.danger)
    expect(themed.background).toBe(lightColors.background)
    expect(themed).not.toBe(lightColors)
  })

  it('keeps text and accent ink readable on every palette', () => {
    const lightChoice = (palette: LightPaletteId, accent: AccentId) =>
      resolveTheme('light', 'light', { palette, accent }, forest).colors
    const darkChoice = (palette: DarkPaletteId, accent: AccentId) =>
      resolveTheme('dark', 'dark', paper, { palette, accent }).colors
    for (const palette of LIGHT_PALETTES) {
      for (const accent of ACCENTS) {
        assertReadable(lightChoice(palette.id, accent.id))
      }
    }
    for (const palette of DARK_PALETTES) {
      for (const accent of ACCENTS) {
        assertReadable(darkChoice(palette.id, accent.id))
      }
    }
  })

  it('falls back to teal and the scheme default for an unknown id', () => {
    const colors = resolveTheme('light', 'light', {
      palette: 'nope' as never,
      accent: 'nope' as never,
    }).colors
    expect(colors).toBe(lightColors)
    expect(
      resolveTheme('dark', 'light', paper, { palette: 'void' as never, accent: 'teal' }).colors,
    ).toBe(darkColors)
  })
})

function assertReadable(colors: {
  background: string
  surface: string
  surfaceMuted: string
  text: string
  textMuted: string
  primary: string
  primaryMuted: string
  onPrimary: string
  debit: string
  credit: string
  debitMuted: string
  onDebitMuted: string
  creditMuted: string
  onCreditMuted: string
}) {
  for (const bg of [colors.background, colors.surface, colors.surfaceMuted]) {
    expect(contrastRatio(colors.text, bg)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(colors.textMuted, bg)).toBeGreaterThanOrEqual(4.5)
  }
  for (const bg of [colors.background, colors.surface, colors.primaryMuted]) {
    expect(contrastRatio(colors.primary, bg)).toBeGreaterThanOrEqual(4.5)
  }
  expect(contrastRatio(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(colors.debit, colors.surface)).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(colors.credit, colors.surface)).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(colors.onDebitMuted, colors.debitMuted)).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(colors.onCreditMuted, colors.creditMuted)).toBeGreaterThanOrEqual(4.5)
}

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
