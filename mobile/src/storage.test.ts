import { describe, expect, it } from 'vitest'
import { parseAppSettings } from './appSettings'

describe('parseAppSettings', () => {
  it('defaults to system appearance without AMOLED', () => {
    expect(parseAppSettings(null)).toEqual({
      startupView: 'entry',
      appearance: 'system',
      amoled: false,
    })
  })

  it('keeps a stored appearance and AMOLED flag', () => {
    expect(
      parseAppSettings({
        startupView: 'activity',
        appearance: 'dark',
        amoled: true,
      }),
    ).toEqual({
      startupView: 'activity',
      appearance: 'dark',
      amoled: true,
    })
  })

  it('ignores unknown appearance values', () => {
    expect(parseAppSettings({ appearance: 'sepia' }).appearance).toBe('system')
  })
})
