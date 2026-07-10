import { ToolCard } from '@/components/tools/ToolCard'
import { taxTools, categoryLabels, type TaxTool } from '@/tools/catalog'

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
          Private, on-device calculators and guides for Indian taxpayers. Start with income tax —
          more salary, investment, and compliance tools are on the way.
        </p>
      </div>

      {categoryOrder.map((category) => {
        const tools = taxTools.filter((t) => t.category === category)
        if (tools.length === 0) return null
        return (
          <section key={category} className="space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {categoryLabels[category]}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
