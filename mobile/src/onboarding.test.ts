import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type AppSettings } from './appSettings'
import {
  showActivityHint,
  showEntryLegend,
  showExploreTutorial,
  showStartSheet,
  showTutorialPrompt,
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
    expect(showExploreTutorial(fresh)).toBe(false)
    expect(showTutorialPrompt(fresh)).toBe(true)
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

  it('offers the Activity hint and tutorial link only after the first save', () => {
    const landed = settings({
      hasSavedTransaction: true,
      activityHintPending: true,
      exploreTutorialOffered: true,
    })
    expect(showActivityHint(landed)).toBe(true)
    expect(showExploreTutorial(landed)).toBe(true)
    expect(showTutorialPrompt(landed)).toBe(true)
  })

  it('hides the link when dismissed, and the prompt only when asked', () => {
    const dismissedLink = settings({
      exploreTutorialOffered: true,
      exploreTutorialDismissed: true,
      activityHintPending: true,
    })
    expect(showExploreTutorial(dismissedLink)).toBe(false)
    expect(showActivityHint(dismissedLink)).toBe(true)
    expect(showTutorialPrompt(dismissedLink)).toBe(true)

    const promptOff = settings({
      tutorialPromptDismissed: true,
      exploreTutorialOffered: true,
      activityHintPending: true,
    })
    expect(showTutorialPrompt(promptOff)).toBe(false)
    expect(showExploreTutorial(promptOff)).toBe(true)
    expect(showActivityHint(promptOff)).toBe(true)
  })

  it('hides the prompt and the link once the tutorial has been opened', () => {
    const seen = settings({
      tutorialSeen: true,
      exploreTutorialOffered: true,
      activityHintPending: true,
    })
    expect(showTutorialPrompt(seen)).toBe(false)
    expect(showExploreTutorial(seen)).toBe(false)
    expect(showActivityHint(seen)).toBe(true)
  })
})
