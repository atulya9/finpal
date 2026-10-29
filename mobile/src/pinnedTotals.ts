import type { BudgetProgress } from './storage'

/** Scroll distance past the totals before the bar shows, and back before it hides. */
export const PINNED_BAR_HYSTERESIS_PX = 12

/**
 * Whether the pinned totals bar should show. `totalsEndY` is where the totals
 * end in the list header (0 until measured, which keeps the bar hidden). The
 * hysteresis band stops a finger resting on the edge from flickering it.
 */
export function pinnedBarShown(offsetY: number, totalsEndY: number, wasShown: boolean): boolean {
  if (totalsEndY <= 0) return false
  return wasShown
    ? offsetY > totalsEndY - PINNED_BAR_HYSTERESIS_PX
    : offsetY > totalsEndY + PINNED_BAR_HYSTERESIS_PX
}

/** The one budget the bar can track: Activity filtered to exactly that budget. */
export function pinnedBudget(
  budgetIds: readonly string[],
  active: readonly BudgetProgress[],
): BudgetProgress | null {
  if (budgetIds.length !== 1) return null
  return active.find((item) => item.budget.id === budgetIds[0]) ?? null
}

/**
 * Identity of the mounted list. Changes on every range or preset change, so a
 * new range always mounts a fresh list at the top. Used as the FlatList key and
 * to drop scroll events from a list that has been replaced.
 */
export function activityListKey(preset: string | undefined, fromMs: number, toMs: number): string {
  return `${preset ?? 'month'}:${fromMs}:${toMs}`
}

/**
 * Budgets load for a month (this one or a past one). A span such as a year or
 * custom range has no single budget window, so the bar skips the budget there.
 */
export function pinnedBudgetFitsPeriod(preset: string | undefined): boolean {
  return preset === undefined || preset === 'month' || preset === 'lastMonth'
}
