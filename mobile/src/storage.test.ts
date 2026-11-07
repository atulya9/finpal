import { describe, expect, it } from 'vitest'
import { applySettingsPatch, parseAppSettings } from './appSettings'

describe('parseAppSettings', () => {
  it('defaults to system appearance with paper and forest', () => {
    expect(parseAppSettings(null)).toEqual({
      startupView: 'entry',
      activityStartOffered: false,
      appearance: 'system',
      themeLight: { palette: 'paper', accent: 'teal', accentChosen: false },
      themeDark: { palette: 'forest', accent: 'teal', accentChosen: false },
      startSheetSeen: false,
      hasSavedTransaction: false,
      activityHintPending: false,
      exploreToursOffered: false,
      exploreToursDismissed: false,
      tourSeen: false,
      toursSeen: {},
      hintsSeen: {},
      tourPromptDismissed: false,
      gettingStartedPending: null,
      debugLog: false,
      biometricLock: false,
    })
  })

  it('maps a stored appearance and AMOLED flag onto the black palette', () => {
    expect(
      parseAppSettings({
        startupView: 'activity',
        appearance: 'dark',
        amoled: true,
      }),
    ).toMatchObject({
      startupView: 'activity',
      appearance: 'dark',
      themeLight: { palette: 'paper', accent: 'teal', accentChosen: false },
      themeDark: { palette: 'black', accent: 'teal', accentChosen: false },
    })
    expect(parseAppSettings({ amoled: false }).themeDark.palette).toBe('forest')
    expect(parseAppSettings({ amoled: 'yes' }).themeDark.palette).toBe('forest')
  })

  it('ignores unknown appearance values', () => {
    expect(parseAppSettings({ appearance: 'sepia' }).appearance).toBe('system')
  })

  it('keeps old accents and marks a non-teal accent as chosen', () => {
    expect(
      parseAppSettings({ accentLight: 'indigo', accentDark: 'rose', amoled: true }),
    ).toMatchObject({
      themeLight: { palette: 'paper', accent: 'indigo', accentChosen: true },
      themeDark: { palette: 'black', accent: 'rose', accentChosen: true },
    })
    expect(parseAppSettings({ accentLight: 'plum' }).themeDark).toEqual({
      palette: 'forest',
      accent: 'teal',
      accentChosen: false,
    })
    expect(parseAppSettings({ accentLight: 'teal', accentDark: 'teal' })).toMatchObject({
      themeLight: { accent: 'teal', accentChosen: false },
      themeDark: { accent: 'teal', accentChosen: false },
    })
  })

  it('falls back when an old accent id is missing or unknown', () => {
    expect(parseAppSettings({}).themeLight.accent).toBe('teal')
    expect(parseAppSettings({}).themeDark.accent).toBe('teal')
    expect(parseAppSettings({ accentLight: 'neon', accentDark: 3 })).toMatchObject({
      themeLight: { palette: 'paper', accent: 'teal', accentChosen: false },
      themeDark: { palette: 'forest', accent: 'teal', accentChosen: false },
    })
    expect(parseAppSettings({ appearance: 'dark' }).themeLight.accent).toBe('teal')
  })

  it('prefers a stored theme over legacy accent and AMOLED fields', () => {
    expect(
      parseAppSettings({
        themeLight: { palette: 'snow', accent: 'amber', accentChosen: false },
        themeDark: { palette: 'midnight', accent: 'indigo', accentChosen: true },
        amoled: true,
        accentLight: 'rose',
        accentDark: 'plum',
      }),
    ).toMatchObject({
      themeLight: { palette: 'snow', accent: 'amber', accentChosen: false },
      themeDark: { palette: 'midnight', accent: 'indigo', accentChosen: true },
    })
  })

  it('falls back when a stored palette or accent is unknown', () => {
    expect(
      parseAppSettings({
        themeLight: { palette: 'sepia', accent: 'plum', accentChosen: true },
        themeDark: { palette: 'void', accent: 'nope' },
        amoled: true,
        accentLight: 'rose',
      }),
    ).toMatchObject({
      themeLight: { palette: 'paper', accent: 'plum', accentChosen: true },
      themeDark: { palette: 'forest', accent: 'teal', accentChosen: false },
    })
    expect(
      parseAppSettings({ themeLight: { palette: 'mist', accent: 'rose', accentChosen: 'yes' } })
        .themeLight,
    ).toEqual({ palette: 'mist', accent: 'rose', accentChosen: false })
  })

  it('keeps onboarding flags only when they are true', () => {
    expect(parseAppSettings({ tourSeen: true }).tourSeen).toBe(true)
    expect(parseAppSettings({ tourSeen: 'yes' }).tourSeen).toBe(false)
    expect(parseAppSettings({ tourPromptDismissed: true }).tourPromptDismissed).toBe(true)
    expect(parseAppSettings({}).tourSeen).toBe(false)
    expect(parseAppSettings({}).toursSeen).toEqual({})
    expect(parseAppSettings({}).hintsSeen).toEqual({})
    expect(parseAppSettings({}).tourPromptDismissed).toBe(false)
    expect(parseAppSettings({}).exploreToursOffered).toBe(false)
    expect(parseAppSettings({}).exploreToursDismissed).toBe(false)
  })

  const legacyToursSeen = {
    'getting-started': 1,
    logging: 0,
    accounts: 1,
    budgets: 1,
    totals: 0,
    labels: 1,
  }

  it('seeds the old tours when toursSeen is absent and the legacy flag is set', () => {
    expect(parseAppSettings({ tourSeen: true }).toursSeen).toEqual(legacyToursSeen)
    expect(parseAppSettings({ tutorialSeen: true }).toursSeen).toEqual(legacyToursSeen)
    expect(parseAppSettings({ tutorialSeen: true }).toursSeen.categories).toBeUndefined()
    expect(parseAppSettings({ tutorialSeen: true }).toursSeen.backup).toBeUndefined()
    expect(parseAppSettings({ tourSeen: 'yes' }).toursSeen).toEqual({})
    expect(parseAppSettings({ tutorialSeen: 'yes' }).toursSeen).toEqual({})
    expect(parseAppSettings({ tourSeen: true, toursSeen: null }).toursSeen).toEqual({})
    expect(
      parseAppSettings({
        tutorialSeen: true,
        toursSeen: { categories: 1, logging: 'nope', budgets: 2, backup: true },
      }).toursSeen,
    ).toEqual({ categories: 1, budgets: 2 })
    expect(
      parseAppSettings({
        hintsSeen: { 'Settings:Budgets': true, 'Settings:Labels': false, n: 1 },
      }).hintsSeen,
    ).toEqual({ 'Settings:Budgets': true })
  })

  it('maps tutorialSeen, tutorialPromptDismissed, exploreTutorialOffered, and exploreTutorialDismissed', () => {
    expect(parseAppSettings({ tutorialSeen: true }).tourSeen).toBe(true)
    expect(parseAppSettings({ tutorialSeen: 'yes' }).tourSeen).toBe(false)
    expect(
      parseAppSettings({
        tutorialPromptDismissed: true,
        exploreTutorialDismissed: true,
        exploreTutorialOffered: true,
      }),
    ).toMatchObject({
      tourPromptDismissed: true,
      exploreToursDismissed: true,
      exploreToursOffered: true,
      tourSeen: false,
    })
  })

  it('lets the new tour keys win on their own', () => {
    expect(
      parseAppSettings({
        tourSeen: true,
        tourPromptDismissed: true,
        exploreToursOffered: true,
        exploreToursDismissed: true,
        tutorialSeen: false,
        tutorialPromptDismissed: false,
        exploreTutorialOffered: false,
        exploreTutorialDismissed: false,
      }),
    ).toMatchObject({
      tourSeen: true,
      tourPromptDismissed: true,
      exploreToursOffered: true,
      exploreToursDismissed: true,
    })
  })

  it('turns the debug log on only for a boolean true', () => {
    expect(parseAppSettings({ debugLog: true }).debugLog).toBe(true)
    expect(parseAppSettings({ debugLog: 'yes' }).debugLog).toBe(false)
    expect(parseAppSettings({}).debugLog).toBe(false)
  })

  it('treats a missing or non-true activity prompt flag as not offered', () => {
    expect(parseAppSettings({}).activityStartOffered).toBe(false)
    expect(parseAppSettings({ activityStartOffered: 'yes' }).activityStartOffered).toBe(false)
    expect(parseAppSettings({ activityStartOffered: true }).activityStartOffered).toBe(true)
  })
})

describe('applySettingsPatch', () => {
  it('merges one theme field without dropping the other mode', () => {
    const current = parseAppSettings({
      themeLight: { palette: 'mist', accent: 'indigo', accentChosen: false },
      themeDark: { palette: 'forest', accent: 'teal', accentChosen: false },
    })
    const next = applySettingsPatch(current, {
      themeLight: { palette: 'snow', accent: 'slate' },
    })
    expect(next.themeLight).toEqual({ palette: 'snow', accent: 'slate', accentChosen: false })
    expect(next.themeDark).toEqual(current.themeDark)
    expect(next.themeLight).not.toBe(current.themeLight)

    const accented = applySettingsPatch(next, {
      themeDark: { accent: 'rose', accentChosen: true },
    })
    expect(accented.themeLight).toEqual(next.themeLight)
    expect(accented.themeDark).toEqual({
      palette: 'forest',
      accent: 'rose',
      accentChosen: true,
    })
  })

  it('merges one tour or hint without dropping the others', () => {
    const current = parseAppSettings({
      toursSeen: { accounts: 1 },
      hintsSeen: { 'Settings:Accounts': true },
    })
    const next = applySettingsPatch(current, {
      toursSeen: { logging: 1 },
      hintsSeen: { 'Settings:Budgets': true },
    })
    expect(next.toursSeen).toEqual({ accounts: 1, logging: 1 })
    expect(next.hintsSeen).toEqual({
      'Settings:Accounts': true,
      'Settings:Budgets': true,
    })
    expect(next.toursSeen).not.toBe(current.toursSeen)
    expect(current.toursSeen).toEqual({ accounts: 1 })
  })
})

describe('gettingStartedPending', () => {
  it('keeps a pending choice and drops anything else', () => {
    expect(parseAppSettings({ gettingStartedPending: 'manual' }).gettingStartedPending).toBe(
      'manual',
    )
    expect(parseAppSettings({ gettingStartedPending: 'sms' }).gettingStartedPending).toBe('sms')
    expect(parseAppSettings({ gettingStartedPending: 'other' }).gettingStartedPending).toBeNull()
    // Existing users have no flag, so Getting started never runs for them.
    expect(parseAppSettings({ tutorialSeen: true }).gettingStartedPending).toBeNull()
  })
})
