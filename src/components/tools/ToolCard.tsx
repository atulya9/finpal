import { Link } from 'react-router-dom'
import { ArrowRight, Clock } from 'lucide-react'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { buttonVariants } from '@/components/ui/button'
import type { TaxTool } from '@/tools/catalog'
import { categoryLabels } from '@/tools/catalog'
import { cn } from '@/lib/utils'

interface ToolCardProps {
  tool: TaxTool
  className?: string
}

export function ToolCard({ tool, className }: ToolCardProps) {
  const Icon = tool.icon
  const available = tool.status === 'available'

  const body = (
    <Card
      className={cn(
        'h-full transition-shadow',
        available && 'hover:border-primary/40 hover:shadow-md',
        !available && 'opacity-90',
        className,
      )}
    >
      <CardHeader className="h-full gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </div>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide',
              available ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
            )}
          >
            {available ? 'Available' : 'Coming soon'}
          </span>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            {categoryLabels[tool.category]}
          </p>
          <CardTitle className="text-base leading-snug">{tool.name}</CardTitle>
          <CardDescription className="text-sm leading-relaxed">{tool.description}</CardDescription>
        </div>
        {tool.highlights && available && (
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
        )}
        <div className="pt-1">
          {available ? (
            <span className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}>
              Open tool
              <ArrowRight className="size-3.5" />
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="size-3.5" />
              On the roadmap
            </span>
          )}
        </div>
      </CardHeader>
    </Card>
  )

  if (!available) {
    return <div className="block h-full">{body}</div>
  }

  return (
    <Link
      to={tool.path}
      className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {body}
    </Link>
  )
}
