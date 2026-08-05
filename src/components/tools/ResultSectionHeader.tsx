import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function ResultSectionHeader({
  title,
  step,
  badge = '≈',
  className,
}: {
  title: string
  /** Optional numbered step (income tax style). */
  step?: number | string
  badge?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
        {step ?? badge}
      </span>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">{title}</h2>
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
