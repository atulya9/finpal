import type { ReactNode } from 'react'

/**
 * Shared section shell for multi-line cashflow editors
 * (FIRE expenses/investments, loan prepayments).
 */
export function CashflowLineSection({
  title,
  description,
  empty,
  count,
  children,
  action,
}: {
  title: string
  description: string
  empty: string
  count: number
  children: ReactNode
  /** Add control under the rows, so the next add stays next to the latest line. */
  action?: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      {count === 0 ? (
        <p className="rounded-lg border border-dashed bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
          {empty}
        </p>
      ) : (
        children
      )}
      {action}
    </section>
  )
}
