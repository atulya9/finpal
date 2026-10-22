import type { BudgetRecord } from '../db/budgets'
import { FILTER_VERSION, type Filter } from './types'

/** Spend that counts toward a budget. The budget's own schedule owns the dates. */
export function budgetFilter(budget: BudgetRecord): Filter {
  const filter: Filter = {
    version: FILTER_VERSION,
    kinds: ['spend'],
    ignored: ['active'],
    review: ['confirmed'],
  }
  if (budget.categoryName) filter.categoryNames = [budget.categoryName]
  if (budget.labels.length > 0) {
    filter.labelNames = budget.labels.map((label) => label.name)
  }
  return filter
}
