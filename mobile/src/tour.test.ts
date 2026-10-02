import { describe, expect, it } from 'vitest'
import {
  TOUR_ORDER,
  TOURS,
  currentPlaceKey,
  stepAfter,
  tourIndexForRoute,
  tourPlaceKey,
} from './tour'

describe('tutorial tours', () => {
  it('lists every topic in the tutorial order', () => {
    expect(TOUR_ORDER.map((id) => TOURS[id].title)).toEqual([
      'Logging',
      'Activity',
      'Accounts',
      'Budgets',
      'Transfers',
      'Labels',
    ])
  })

  it('gives every step a place and an instruction', () => {
    for (const id of TOUR_ORDER) {
      const tour = TOURS[id]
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
    expect(tourPlaceKey({ tab: 'Settings', screen: 'Accounts' })).toBe(
      'Settings:Accounts',
    )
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

  it('logging does not force a type after the user picks one', () => {
    expect(TOURS.logging.steps.every((step) => step.ensure == null)).toBe(true)
  })

  it('asks for an amount during the transfer tour', () => {
    const anchors = TOURS.transfers.steps.map((step) => step.anchor)
    expect(anchors.indexOf('entry-amount')).toBeGreaterThan(
      anchors.indexOf('entry-purpose'),
    )
    expect(anchors.indexOf('entry-amount')).toBeLessThan(
      anchors.indexOf('entry-accounts'),
    )
  })

  it('follows the account form, then the list after save', () => {
    const steps = TOURS.accounts.steps
    const add = steps.findIndex((step) => step.anchor === 'accounts-add')
    const type = steps.findIndex((step) => step.anchor === 'account-type')
    const save = steps.findIndex((step) => step.anchor === 'account-save')
    const listed = steps.findIndex(
      (step, index) =>
        index > save && tourPlaceKey(step.place) === 'Settings:Accounts',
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
})
