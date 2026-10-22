import type { BudgetRecord } from '../db/budgets'
import type { Filter } from './types'

/** The budget's stored scope. Its schedule owns the dates. */
export function budgetFilter(budget: BudgetRecord): Filter {
  if (budget.filter.date === undefined) return budget.filter
  const { date: _date, ...rest } = budget.filter
  return rest
}
