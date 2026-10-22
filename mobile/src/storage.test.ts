import { describe, expect, it } from 'vitest'
import { parseAppSettings } from './appSettings'

describe('parseAppSettings', () => {
  it('defaults to system appearance without AMOLED', () => {
    expect(parseAppSettings(null)).toEqual({
      startupView: 'entry',
      appearance: 'system',
      amoled: false,
      startSheetSeen: false,
      hasSavedTransaction: false,
      activityHintPending: false,
      exploreTutorialOffered: false,
      exploreTutorialDismissed: false,
      tutorialSeen: false,
      tutorialPromptDismissed: false,
      debugLog: false,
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
      startSheetSeen: false,
      hasSavedTransaction: false,
      activityHintPending: false,
      exploreTutorialOffered: false,
      exploreTutorialDismissed: false,
      tutorialSeen: false,
      tutorialPromptDismissed: false,
      debugLog: false,
    })
  })

  it('ignores unknown appearance values', () => {
    expect(parseAppSettings({ appearance: 'sepia' }).appearance).toBe('system')
  })

  it('keeps onboarding flags only when they are true', () => {
    expect(parseAppSettings({ tutorialSeen: true }).tutorialSeen).toBe(true)
    expect(parseAppSettings({ tutorialSeen: 'yes' }).tutorialSeen).toBe(false)
    expect(
      parseAppSettings({ tutorialPromptDismissed: true })
        .tutorialPromptDismissed,
    ).toBe(true)
  })

  it('turns the debug log on only for a boolean true', () => {
    expect(parseAppSettings({ debugLog: true }).debugLog).toBe(true)
    expect(parseAppSettings({ debugLog: 'yes' }).debugLog).toBe(false)
    expect(parseAppSettings({}).debugLog).toBe(false)
  })
})
