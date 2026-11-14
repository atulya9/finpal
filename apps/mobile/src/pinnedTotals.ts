import type { BudgetProgress } from './storage'

/** The one budget the collapsed hero can track: Activity filtered to exactly that budget. */
export function pinnedBudget(
  budgetIds: readonly string[],
  active: readonly BudgetProgress[],
): BudgetProgress | null {
  if (budgetIds.length !== 1) return null
  return active.find((item) => item.budget.id === budgetIds[0]) ?? null
}

/**
 * The budget whose progress stays in view while the list scrolls: the one
 * Activity is filtered to, else the first shown when the budgets card is
 * pinned (#115). Only one row fits the bar.
 */
export function barBudget(
  budgetIds: readonly string[],
  active: readonly BudgetProgress[],
  budgetsCardPinned: boolean,
): BudgetProgress | null {
  return pinnedBudget(budgetIds, active) ?? (budgetsCardPinned ? (active[0] ?? null) : null)
}

/**
 * Identity of the mounted list. Changes on every range or preset change, so a
 * new range always mounts a fresh list. Used as the page key and as the key of
 * the remembered scroll offsets.
 */
export function activityListKey(preset: string | undefined, fromMs: number, toMs: number): string {
  return `${preset ?? 'month'}:${fromMs}:${toMs}`
}

/**
 * Budgets load for a month (this one or a past one). A span such as a year or
 * custom range has no single budget window, so the collapsed hero skips the budget there.
 */
export function pinnedBudgetFitsPeriod(preset: string | undefined): boolean {
  return preset === undefined || preset === 'month' || preset === 'lastMonth'
}
