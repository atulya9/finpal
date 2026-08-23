import { formatCategoryLabel } from '../format'
import { UNKNOWN_CATEGORY, type CategorySpend } from '../monthSummary'
import { BreakdownDonut } from './BreakdownDonut'

export function CategoryDonut({ categories }: { categories: CategorySpend[] }) {
  return (
    <BreakdownDonut
      emptyText="No spend this month."
      slices={categories.map((item) => ({
        name: item.name,
        label: formatCategoryLabel(item.name, item.emoji),
        spendPaise: item.spendPaise,
        incomePaise: item.incomePaise,
        unknown: item.name === UNKNOWN_CATEGORY,
      }))}
    />
  )
}
