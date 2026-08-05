import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function EmptyResult({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground',
        className,
      )}
    >
      {children}
    </div>
  )
}
