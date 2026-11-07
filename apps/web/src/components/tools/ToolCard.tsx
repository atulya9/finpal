import { Link } from 'react-router-dom'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { TaxTool } from '@/tools/catalog'
import { categoryLabels } from '@/tools/catalog'
import { cn } from '@/lib/utils'

interface ToolCardProps {
  tool: TaxTool
  className?: string
}

export function ToolCard({ tool, className }: ToolCardProps) {
  const Icon = tool.icon

  return (
    <Link
      to={tool.path}
      className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Card
        className={cn(
          'h-full transition-shadow hover:border-primary/40 hover:shadow-md',
          className,
        )}
      >
        <CardHeader className="h-full gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-5" />
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {categoryLabels[tool.category]}
            </p>
            <CardTitle className="text-base leading-snug">{tool.name}</CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              {tool.description}
            </CardDescription>
          </div>
          {tool.highlights ? (
            <ul className="mt-auto flex flex-wrap gap-1.5 pt-1">
              {tool.highlights.map((h) => (
                <li
                  key={h}
                  className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                >
                  {h}
                </li>
              ))}
            </ul>
          ) : null}
        </CardHeader>
      </Card>
    </Link>
  )
}
