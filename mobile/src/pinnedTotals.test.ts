import { describe, expect, it } from 'vitest'
import {
  PINNED_BAR_HYSTERESIS_PX as H,
  activityListKey,
  pinnedBarShown,
  pinnedBudget,
  pinnedBudgetFitsPeriod,
} from './pinnedTotals'
import type { BudgetProgress } from './storage'

const item = (id: string) => ({ budget: { id } }) as unknown as BudgetProgress

describe('pinnedBarShown', () => {
  it('stays hidden until the totals are measured', () => {
    expect(pinnedBarShown(500, 0, false)).toBe(false)
    expect(pinnedBarShown(500, 0, true)).toBe(false)
  })

  it('shows once the offset passes the totals, with a margin', () => {
    expect(pinnedBarShown(100, 100, false)).toBe(false)
    expect(pinnedBarShown(100 + H, 100, false)).toBe(false)
    expect(pinnedBarShown(100 + H + 1, 100, false)).toBe(true)
  })

  it('hides again only after scrolling back past the margin', () => {
    expect(pinnedBarShown(100, 100, true)).toBe(true)
    expect(pinnedBarShown(100 - H, 100, true)).toBe(false)
  })

  it('hides on overscroll above the top', () => {
    expect(pinnedBarShown(-40, 100, true)).toBe(false)
  })
})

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
