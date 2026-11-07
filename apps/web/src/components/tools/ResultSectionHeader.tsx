import { cn } from '@/lib/utils'

export function ResultSectionHeader({
  title,
  className,
}: {
  title: string
  /** Kept so existing call sites can still pass a step or badge. */
  step?: number | string
  badge?: unknown
  className?: string
}) {
  return (
    <h2 className={cn('text-base font-semibold tracking-tight text-foreground', className)}>
      {title}
    </h2>
  )
}
