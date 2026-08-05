import { ToolCard } from '@/components/tools/ToolCard'
import { tools, categoryLabels, type TaxTool } from '@/tools/catalog'

const categoryOrder: TaxTool['category'][] = [
  'income',
  'salary',
  'investments',
  'compliance',
]

export function ToolsIndexPage() {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Finance tools</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Private, on-device calculators for Indian taxpayers. Estimates for financial year
          2026–27 — not tax advice. Some tools link together: look for the{' '}
          <span className="font-medium text-foreground">Next step</span> callout on a result to
          pre-fill another calculator on this device only.
        </p>
      </div>

      {categoryOrder.map((category) => {
        const inCategory = tools.filter((t) => t.category === category)
        if (inCategory.length === 0) return null
        return (
          <section key={category} className="space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {categoryLabels[category]}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {inCategory.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
