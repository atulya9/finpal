import { cn } from '@/lib/utils'

export type DetailRowProps = {
  label: string
  value: string
  strong?: boolean
  /** Emphasize this row (e.g. limiting HRA leg). */
  highlight?: boolean
  className?: string
}

export function DetailRow({
  label,
  value,
  strong,
  highlight,
  className,
}: DetailRowProps) {
  return (
    <div
      className={cn(
        'flex justify-between gap-4 rounded-md px-1 py-0.5',
        strong ? 'font-medium text-foreground' : 'text-muted-foreground',
        highlight && !strong && 'bg-primary/10 text-foreground',
        className,
      )}
    >
      <span>
        {label}
        {highlight && !strong ? (
          <span className="ml-1 text-[10px] font-semibold uppercase text-primary">least</span>
        ) : null}
      </span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  )
}
