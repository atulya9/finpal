/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseAppSettings } from './appSettings'
import {
  TOURS,
  advancesOn,
  hintTourFor,
  indexAfterEvent,
  isGettingStarted,
  stepBlocksScreen,
  currentPlaceKey,
  stepAfter,
  tourBadge,
  tourIndexForRoute,
  tourPlaceKey,
  tourShown,
  tourWaitHint,
  toursBySection,
  type TourEvent,
  type TourId,
  type TourStep,
} from './tour'

const SRC = fileURLToPath(new URL('./', import.meta.url))

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue
      out.push(...walk(path))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(path)
    }
  }
  return out
}

/** Anchors registered with TourAnchor or useReportTourAnchor. */
function registeredAnchors(): Set<string> {
  const ids = new Set<string>()
  const anchor = /TourAnchor\s+id=["']([^"']+)["']/g
  const report = /useReportTourAnchor\(\s*['"]([^'"]+)['"]/g
  for (const file of walk(SRC)) {
    const text = readFileSync(file, 'utf8')
    for (const re of [anchor, report]) {
      re.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = re.exec(text))) ids.add(match[1]!)
    }
  }
  return ids
}

function listedIds(sms: boolean): string[] {
  return toursBySection(sms).flatMap((section) => section.tours.map((tour) => tour.id))
}

describe('tours', () => {
  it('groups listed tours by section', () => {
    expect(
      toursBySection(false).map((section) => [
        section.title,
        section.tours.map((tour) => tour.title),
      ]),
    ).toEqual([
      ['Getting started', ['Getting started']],
      ['Track spending', ['Log cash fast', 'Keep totals right']],
      ['Organize your money', ['Accounts', 'Categories', 'Labels', 'Budgets']],
      ['Your data', ['Backup']],
    ])
    expect(listedIds(false)).toEqual(listedIds(true))
    expect(listedIds(false)).not.toContain('getting-started-sms')
  })

  it('gives every step a place and an instruction', () => {
    for (const tour of Object.values(TOURS)) {
      expect(tour.steps.length).toBeGreaterThan(0)
      for (const step of tour.steps) {
        expect(step.body.trim().length).toBeGreaterThan(10)
        expect(tourPlaceKey(step.place).length).toBeGreaterThan(0)
      }
    }
  })

  it('builds place keys the navigation state can match', () => {
    expect(tourPlaceKey({ tab: 'Add' })).toBe('Add')
    expect(tourPlaceKey({ tab: 'Activity' })).toBe('Activity:ActivityHome')
    expect(tourPlaceKey({ tab: 'Settings', screen: 'Accounts' })).toBe('Settings:Accounts')
    expect(
      currentPlaceKey({
        index: 0,
        routes: [{ name: 'Add' }],
      }),
    ).toBe('Add')
    expect(
      currentPlaceKey({
        index: 2,
        routes: [
          { name: 'Add' },
          { name: 'Activity' },
          {
            name: 'Settings',
            state: {
              index: 1,
              routes: [{ name: 'SettingsHome' }, { name: 'Accounts' }],
            },
          },
        ],
      }),
    ).toBe('Settings:Accounts')
    expect(
      currentPlaceKey({
        index: 1,
        routes: [{ name: 'Add' }, { name: 'Activity' }],
      }),
    ).toBe('Activity:ActivityHome')
  })

  it('logs cash without forcing a type until the account step', () => {
    const steps = TOURS.logging.steps
    expect(steps.map((step) => step.anchor)).toEqual([
      'entry-amount',
      'entry-accounts',
      'entry-save',
    ])
    expect(steps[0]?.ensure).toBeUndefined()
    expect(steps[1]?.ensure).toBe('spend')
    expect(steps[2]?.advanceOn).toBe('transaction-saved')
  })

  it('asks for an amount during the totals tour', () => {
    const anchors = TOURS.totals.steps.map((step) => step.anchor)
    expect(anchors.indexOf('entry-amount')).toBeGreaterThan(anchors.indexOf('entry-purpose'))
    expect(anchors.indexOf('entry-amount')).toBeLessThan(anchors.indexOf('entry-accounts'))
  })

  it('follows the account form, then the list after save', () => {
    const steps = TOURS.accounts.steps
    const add = steps.findIndex((step) => step.anchor === 'accounts-add')
    const type = steps.findIndex((step) => step.anchor === 'account-type')
    const save = steps.findIndex((step) => step.anchor === 'account-save')
    const listed = steps.findIndex(
      (step, index) => index > save && tourPlaceKey(step.place) === 'Settings:Accounts',
    )
    expect(type).toBe(add + 1)
    expect(listed).toBeGreaterThan(save)
    expect(tourIndexForRoute(steps, add, 'Settings:AccountEditor')).toBe(type)
    expect(tourIndexForRoute(steps, type, 'Settings:AccountEditor')).toBeNull()
    expect(tourIndexForRoute(steps, save, 'Settings:Accounts')).toBe(listed)
    expect(tourIndexForRoute(steps, type, 'Settings:Accounts')).toBe(listed)
  })

  it('follows the budget form, then the list after save', () => {
    const steps = TOURS.budgets.steps
    const add = steps.findIndex((step) => step.anchor === 'budgets-add')
    const amount = steps.findIndex((step) => step.anchor === 'budget-amount')
    const save = steps.findIndex((step) => step.anchor === 'budget-save')
    const list = steps.findIndex((step) => step.anchor === 'budgets-list')
    expect(amount).toBeGreaterThan(add)
    expect(list).toBeGreaterThan(save)
    expect(tourIndexForRoute(steps, add, 'Settings:BudgetEditor')).toBe(amount)
    expect(tourIndexForRoute(steps, amount, 'Settings:BudgetEditor')).toBeNull()
    expect(tourIndexForRoute(steps, save, 'Settings:Budgets')).toBe(list)
  })

  it('steps forward, finishes on the last step, and exits from the first', () => {
    expect(stepAfter(0, 3, 'next')).toEqual({ index: 1 })
    expect(stepAfter(2, 3, 'next')).toEqual({ end: true })
    expect(stepAfter(2, 3, 'back')).toEqual({ index: 1 })
    expect(stepAfter(0, 3, 'back')).toEqual({ exit: true })
  })

  it('keys every tour by its own id', () => {
    for (const [id, tour] of Object.entries(TOURS)) expect(tour.id).toBe(id)
  })

  it('keeps Getting started short and ending on Customize → Tours', () => {
    for (const id of ['getting-started', 'getting-started-sms'] as const) {
      const steps = TOURS[id].steps
      expect(isGettingStarted(id)).toBe(true)
      expect(steps.length).toBeGreaterThanOrEqual(3)
      expect(steps.length).toBeLessThanOrEqual(5)
      expect(steps[steps.length - 1].anchor).toBe('settings-tours')
    }
    expect(isGettingStarted('budgets')).toBe(false)
  })

  it('ends Getting started with something the user did', () => {
    const manual = TOURS['getting-started'].steps
    const save = manual.findIndex((step) => step.advanceOn === 'transaction-saved')
    expect(manual[save].anchor).toBe('entry-save')
    expect(tourPlaceKey(manual[save + 1].place)).toBe('Activity:ActivityHome')
    const sms = TOURS['getting-started-sms'].steps
    expect(sms.some((step) => step.advanceOn === 'review-confirmed')).toBe(true)
  })

  it('advances a waiting step only on its own event', () => {
    const save = TOURS['getting-started'].steps[1]
    expect(advancesOn(save, 'transaction-saved')).toBe(true)
    expect(advancesOn(save, 'review-confirmed')).toBe(false)
    expect(advancesOn(TOURS['getting-started'].steps[0], 'transaction-saved')).toBe(false)
    expect(advancesOn(null, 'transaction-saved')).toBe(false)
  })

  it('leaves the list usable while waiting for a review', () => {
    const wait = TOURS['getting-started-sms'].steps.find(
      (step) => step.advanceOn === 'review-confirmed',
    )
    expect(wait && stepBlocksScreen(wait)).toBe(false)
    expect(stepBlocksScreen(TOURS['getting-started'].steps[1])).toBe(true)
  })

  it('gives every waiting step its own hint, not the generic line', () => {
    let waiting = 0
    for (const tour of Object.values(TOURS)) {
      for (const step of tour.steps) {
        if (!step.advanceOn) {
          expect(tourWaitHint(step)).toBeNull()
          continue
        }
        waiting += 1
        const hint = tourWaitHint(step)
        expect(hint?.trim().length).toBeGreaterThan(0)
        expect(hint).not.toBe('Do it to continue')
      }
    }
    expect(waiting).toBeGreaterThan(0)
  })

  it('names the visible control for each event by default', () => {
    const waitingOn = (advanceOn: TourEvent): TourStep => ({
      place: { tab: 'Add' },
      body: 'Do it to move on.',
      advanceOn,
    })
    expect(tourWaitHint(waitingOn('transaction-saved'))).toBe('Save it to continue')
    expect(tourWaitHint(waitingOn('review-opened'))).toBe('Tap the review card to continue')
    expect(tourWaitHint(waitingOn('review-confirmed'))).toBe('Confirm one to continue')
  })

  it("shows a step's own waitHint instead of the default", () => {
    const save = TOURS['getting-started'].steps[1]
    expect(tourWaitHint(save)).toBe('Save it to continue')
    expect(tourWaitHint({ ...save, waitHint: 'Tap Add expense to save it' })).toBe(
      'Tap Add expense to save it',
    )
  })

  it('gives no hint to a step that does not wait', () => {
    const step: TourStep = { place: { tab: 'Add' }, body: 'Type an amount.' }
    expect(tourWaitHint(step)).toBeNull()
    expect(tourWaitHint({ ...step, waitHint: 'Tap Add expense' })).toBeNull()
  })

  it('has no Activity tour; Getting started covers it', () => {
    expect(Object.keys(TOURS)).not.toContain('activity')
  })

  it('explains ignored rows on Activity and stays off the editor', () => {
    const steps = TOURS.totals.steps
    const last = steps[steps.length - 1]
    expect(last && tourPlaceKey(last.place)).toBe('Activity:ActivityHome')
    expect(last?.body.toLowerCase()).toContain('ignored')
    expect(
      steps.every((step) => step.place.tab !== 'Settings' || step.place.screen !== 'AccountEditor'),
    ).toBe(true)
    expect(steps.some((step) => step.anchor === 'entry-save')).toBe(true)
  })

  it('registers every anchor a step points at', () => {
    const registered = registeredAnchors()
    const missing: string[] = []
    for (const tour of Object.values(TOURS)) {
      for (const step of tour.steps) {
        if (step.anchor && !registered.has(step.anchor)) missing.push(`${tour.id}:${step.anchor}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('gives every tour a section and a unique order within it', () => {
    const orders = new Set<string>()
    for (const tour of Object.values(TOURS)) {
      expect(['start', 'track', 'organize', 'data']).toContain(tour.section)
      const key = `${tour.section}:${tour.order}`
      expect(orders.has(key)).toBe(false)
      orders.add(key)
    }
  })

  it('chains only to a tour in the same section', () => {
    expect(TOURS.accounts.next).toBe('categories')
    expect(TOURS.categories.next).toBe('labels')
    expect(TOURS.labels.next).toBe('budgets')
    expect(TOURS.budgets.next).toBeUndefined()
    for (const tour of Object.values(TOURS)) {
      if (!tour.next) continue
      expect(TOURS[tour.next].section).toBe(tour.section)
    }
  })

  it('points each hint at a place that tour actually visits', () => {
    const hints = Object.values(TOURS).flatMap((tour) => (tour.hint ? [tour.hint] : []))
    expect(new Set(hints).size).toBe(hints.length)
    for (const tour of Object.values(TOURS)) {
      if (!tour.hint) continue
      expect(tour.steps.map((step) => tourPlaceKey(step.place))).toContain(tour.hint)
      expect(hintTourFor(tour.hint)).toBe(tour.id)
    }
    expect(hintTourFor('Add')).toBeNull()
    expect(hintTourFor('Settings:Notifications')).toBeNull()
  })

  it('keeps each tour to a short task', () => {
    // Accounts walks the create form, returns to the list, then shows the log picker.
    const longer: Partial<Record<TourId, number>> = { accounts: 6 }
    // The all-clear after a bank-text read only points at the totals and the list.
    const shorter: Partial<Record<TourId, number>> = { 'getting-started-sms-done': 2 }
    for (const tour of Object.values(TOURS)) {
      expect(tour.steps.length).toBeGreaterThanOrEqual(shorter[tour.id] ?? 3)
      expect(tour.steps.length).toBeLessThanOrEqual(longer[tour.id] ?? 5)
    }
  })

  it('badges a tour new, updated, or current', () => {
    const legacy = { logging: 1, accounts: 1, budgets: 1, totals: 1, labels: 1 }
    expect(tourBadge('categories', {})).toBe('new')
    expect(tourBadge('categories', legacy)).toBe('new')
    expect(tourBadge('backup', legacy)).toBe('new')
    expect(tourBadge('logging', legacy)).toBeNull()
    expect(tourBadge('totals', legacy)).toBeNull()
    expect(tourBadge('accounts', { accounts: TOURS.accounts.version })).toBeNull()
    expect(tourBadge('accounts', { accounts: TOURS.accounts.version - 1 })).toBe('updated')
  })

  it('shows a listed tour only when its SMS requirement matches', () => {
    expect(TOURS['getting-started-sms'].requires).toEqual({ sms: true })
    expect(tourShown(TOURS['getting-started-sms'], true)).toBe(false)
    expect(tourShown(TOURS['getting-started-sms'], false)).toBe(false)
    expect(tourShown({ listed: true, requires: { sms: true } }, true)).toBe(true)
    expect(tourShown({ listed: true, requires: { sms: true } }, false)).toBe(false)
    expect(tourShown({ listed: true, requires: { sms: false } }, true)).toBe(false)
    expect(tourShown({ listed: true, requires: { sms: false } }, false)).toBe(true)
    expect(tourShown({ listed: true }, true)).toBe(true)
    for (const sms of [true, false]) {
      for (const tour of toursBySection(sms).flatMap((section) => section.tours)) {
        expect(tourShown(tour, sms)).toBe(true)
        if (tour.requires?.sms === true) expect(sms).toBe(true)
        if (tour.requires?.sms === false) expect(sms).toBe(false)
      }
    }
  })

  it('lands after the save even when the user saves on the typing step', () => {
    const steps = TOURS['getting-started'].steps
    expect(indexAfterEvent(steps, 0, 'transaction-saved')).toEqual({ index: 2 })
    expect(indexAfterEvent(steps, 1, 'transaction-saved')).toEqual({ index: 2 })
    expect(indexAfterEvent(steps, 2, 'transaction-saved')).toBeNull()
    expect(indexAfterEvent(steps, 0, 'review-confirmed')).toBeNull()
  })

  it('counts the SMS Getting started for the listed one', () => {
    expect(tourBadge('getting-started', { 'getting-started-sms': 1 })).toBeNull()
    expect(tourBadge('getting-started', {})).toBe('new')
  })

  it('shows Updated on rewritten tours for installs that saw the old list', () => {
    const seen = parseAppSettings({ tutorialSeen: true }).toursSeen
    expect(tourBadge('logging', seen)).toBe('updated')
    expect(tourBadge('totals', seen)).toBe('updated')
    expect(tourBadge('accounts', seen)).toBeNull()
    expect(tourBadge('categories', seen)).toBe('new')
  })
})
