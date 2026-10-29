import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseAppSettings } from './appSettings'
import { shouldOfferActivityStart } from './startupPrompt'

describe('shouldOfferActivityStart', () => {
  it('asks only with SMS on, while the app opens on Add, and only once', () => {
    expect(shouldOfferActivityStart(DEFAULT_SETTINGS, true)).toBe(true)
    expect(shouldOfferActivityStart(DEFAULT_SETTINGS, false)).toBe(false)
    expect(shouldOfferActivityStart({ ...DEFAULT_SETTINGS, startupView: 'activity' }, true)).toBe(
      false,
    )
    expect(
      shouldOfferActivityStart({ ...DEFAULT_SETTINGS, activityStartOffered: true }, true),
    ).toBe(false)
  })

  it('treats a missing or invalid stored flag as not offered', () => {
    expect(shouldOfferActivityStart(parseAppSettings(null), true)).toBe(true)
    expect(shouldOfferActivityStart(parseAppSettings({}), true)).toBe(true)
    expect(shouldOfferActivityStart(parseAppSettings({ activityStartOffered: 'yes' }), true)).toBe(
      true,
    )
    expect(shouldOfferActivityStart(parseAppSettings({ activityStartOffered: true }), true)).toBe(
      false,
    )
    expect(shouldOfferActivityStart(parseAppSettings({ startupView: 'nope' }), true)).toBe(true)
    expect(shouldOfferActivityStart(parseAppSettings({ startupView: 'activity' }), true)).toBe(
      false,
    )
  })
})
