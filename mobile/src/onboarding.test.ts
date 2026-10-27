import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type AppSettings } from './appSettings'
import {
  showActivityHint,
  showEntryLegend,
  showExploreTours,
  showStartSheet,
  showTourHint,
  showToursPrompt,
} from './onboarding'

function settings(patch: Partial<AppSettings> = {}): AppSettings {
  return { ...DEFAULT_SETTINGS, ...patch }
}

describe('first-run visibility', () => {
  it('shows the sheet, legend, and customize prompt on an empty ledger', () => {
    const fresh = settings()
    expect(showStartSheet(0, fresh)).toBe(true)
    expect(showEntryLegend(0, fresh)).toBe(true)
    expect(showActivityHint(fresh)).toBe(false)
    expect(showExploreTours(fresh)).toBe(false)
    expect(showToursPrompt(fresh)).toBe(true)
  })

  it('hides the sheet after skip, and keeps the legend until a save', () => {
    const skipped = settings({ startSheetSeen: true })
    expect(showStartSheet(0, skipped)).toBe(false)
    expect(showEntryLegend(0, skipped)).toBe(true)
  })

  it('skips the sheet and legend when the ledger already has rows', () => {
    const fresh = settings()
    expect(showStartSheet(3, fresh)).toBe(false)
    expect(showEntryLegend(3, fresh)).toBe(false)
  })

  it('does not bring the legend back after the ledger is cleared', () => {
    const saved = settings({ hasSavedTransaction: true, startSheetSeen: true })
    expect(showEntryLegend(0, saved)).toBe(false)
    expect(showStartSheet(0, saved)).toBe(false)
  })

  it('offers the Activity hint and tour link only after the first save', () => {
    const landed = settings({
      hasSavedTransaction: true,
      activityHintPending: true,
      exploreToursOffered: true,
    })
    expect(showActivityHint(landed)).toBe(true)
    expect(showExploreTours(landed)).toBe(true)
    expect(showToursPrompt(landed)).toBe(true)
  })

  it('hides the link when dismissed, and the prompt only when asked', () => {
    const dismissedLink = settings({
      exploreToursOffered: true,
      exploreToursDismissed: true,
      activityHintPending: true,
    })
    expect(showExploreTours(dismissedLink)).toBe(false)
    expect(showActivityHint(dismissedLink)).toBe(true)
    expect(showToursPrompt(dismissedLink)).toBe(true)

    const promptOff = settings({
      tourPromptDismissed: true,
      exploreToursOffered: true,
      activityHintPending: true,
    })
    expect(showToursPrompt(promptOff)).toBe(false)
    expect(showExploreTours(promptOff)).toBe(true)
    expect(showActivityHint(promptOff)).toBe(true)
  })

  it('hides the prompt and the link once the tours have been opened', () => {
    const seen = settings({
      tourSeen: true,
      exploreToursOffered: true,
      activityHintPending: true,
    })
    expect(showToursPrompt(seen)).toBe(false)
    expect(showExploreTours(seen)).toBe(false)
    expect(showActivityHint(seen)).toBe(true)
  })

  it('offers a screen hint once, until that tour has been started', () => {
    const fresh = settings()
    expect(showTourHint(fresh, 'Settings:Budgets', false)).toBe(true)
    expect(showTourHint(fresh, 'Settings:Backup', false)).toBe(true)
    expect(showTourHint(fresh, 'Settings:Budgets', true)).toBe(false)
    expect(showTourHint(fresh, 'Settings:Notifications', false)).toBe(false)
    expect(
      showTourHint(
        settings({ hintsSeen: { 'Settings:Budgets': true } }),
        'Settings:Budgets',
        false,
      ),
    ).toBe(false)
    expect(showTourHint(settings({ toursSeen: { budgets: 1 } }), 'Settings:Budgets', false)).toBe(
      false,
    )
    expect(showTourHint(settings({ toursSeen: { logging: 1 } }), 'Settings:Budgets', false)).toBe(
      true,
    )
  })
})
