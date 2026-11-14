import { describe, expect, it } from 'vitest'
import { activityListKey, barBudget, pinnedBudget, pinnedBudgetFitsPeriod } from './pinnedTotals'
import type { BudgetProgress } from './storage'

const item = (id: string) => ({ budget: { id } }) as unknown as BudgetProgress

describe('pinnedBudget', () => {
  it('needs exactly one budget filter that is active', () => {
    const active = [item('a'), item('b')]
    expect(pinnedBudget([], active)).toBeNull()
    expect(pinnedBudget(['a', 'b'], active)).toBeNull()
    expect(pinnedBudget(['gone'], active)).toBeNull()
    expect(pinnedBudget(['b'], active)).toBe(active[1])
  })

  it('is null for a single id that is only in the inactive list', () => {
    // Inactive budgets are not in `active`, so the lookup finds nothing.
    expect(pinnedBudget(['paused'], [item('a')])).toBeNull()
  })
})

describe('barBudget', () => {
  it('keeps the filtered budget, else the first when the budgets card is pinned', () => {
    const active = [item('a'), item('b')]
    expect(barBudget([], active, false)).toBeNull()
    expect(barBudget([], active, true)).toBe(active[0])
    expect(barBudget(['b'], active, false)).toBe(active[1])
    expect(barBudget(['b'], active, true)).toBe(active[1])
    expect(barBudget([], [], true)).toBeNull()
  })
})

describe('activityListKey', () => {
  it('changes with the preset or either end of the range', () => {
    const base = activityListKey('month', 1, 2)
    expect(activityListKey('month', 1, 2)).toBe(base)
    expect(activityListKey('month', 3, 4)).not.toBe(base)
    expect(activityListKey('year', 1, 2)).not.toBe(base)
    expect(activityListKey('custom', 1, 2)).not.toBe(activityListKey('custom', 1, 5))
  })

  it('treats a missing preset as the month view', () => {
    expect(activityListKey(undefined, 1, 2)).toBe(activityListKey('month', 1, 2))
  })
})

describe('pinnedBudgetFitsPeriod', () => {
  it('allows month views and rejects spans', () => {
    expect(pinnedBudgetFitsPeriod(undefined)).toBe(true)
    expect(pinnedBudgetFitsPeriod('month')).toBe(true)
    expect(pinnedBudgetFitsPeriod('lastMonth')).toBe(true)
    expect(pinnedBudgetFitsPeriod('year')).toBe(false)
    expect(pinnedBudgetFitsPeriod('custom')).toBe(false)
  })
})
