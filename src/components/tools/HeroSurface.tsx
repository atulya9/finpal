import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Shared gradient shell for result / recommendation cards. */
export function HeroSurface({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border p-5 sm:p-6 @container',
        'bg-gradient-to-br from-primary/12 via-primary/5 to-transparent',
        'border-primary/25 shadow-sm',
        className,
      )}
    >
      <div className="pointer-events-none absolute -right-8 -top-8 size-40 rounded-full bg-primary/10 blur-2xl" />
      <div className="relative space-y-5">{children}</div>
    </div>
  )
}
