import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface ResultHeroStat {
  label: string
  value: string
}

interface ResultHeroProps {
  /** Optional pill above the headline (e.g. "Estimate"). */
  badge?: string
  badgeIcon?: LucideIcon
  /** Small label above the main figure. */
  label: string
  /** Primary figure (usually formatInr(...) or age text). */
  amount: ReactNode
  /** Supporting line under the amount. */
  subtitle?: ReactNode
  /** Compact stat chips on the right / below. */
  stats?: ResultHeroStat[]
  /**
   * Optional second band of stats (e.g. inflation-adjusted figures)
   * shown under the primary row without replacing it.
   */
  secondaryStats?: ResultHeroStat[]
  secondaryStatsTitle?: string
  /** Extra content below the main row (e.g. HandoffCallout). */
  children?: ReactNode
  className?: string
}

/**
 * Soft result hero — same surface as the income tax recommendation card
 * (subtle primary gradient, theme-aware text, works in light + dark).
 */
export function ResultHero({
  badge,
  badgeIcon: BadgeIcon,
  label,
  amount,
  subtitle,
  stats,
  secondaryStats,
  secondaryStatsTitle,
  children,
  className,
}: ResultHeroProps) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border p-5 sm:p-6',
        'bg-gradient-to-br from-primary/12 via-primary/5 to-transparent',
        'border-primary/25 shadow-sm',
        className,
      )}
    >
      <div className="pointer-events-none absolute -right-8 -top-8 size-40 rounded-full bg-primary/10 blur-2xl" />
      <div className="relative space-y-5">
        {badge ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
              {BadgeIcon ? <BadgeIcon className="size-3" /> : null}
              {badge}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {label}
            </p>
            <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground sm:text-4xl">
              {amount}
            </p>
            {subtitle ? (
              <div className="text-sm text-muted-foreground">{subtitle}</div>
            ) : null}
          </div>

          {stats && stats.length > 0 ? (
            <div
              className={cn(
                'grid w-full min-w-0 gap-2',
                // Stack on narrow phones so long INR figures (e.g. ₹1,08,27,905) never collide
                stats.length >= 3
                  ? 'grid-cols-1 min-[420px]:grid-cols-3'
                  : 'grid-cols-1 min-[360px]:grid-cols-2',
              )}
            >
              {stats.map((s) => (
                <StatChip key={s.label} label={s.label} value={s.value} />
              ))}
            </div>
          ) : null}
        </div>

        {secondaryStats && secondaryStats.length > 0 ? (
          <div className="space-y-2 border-t border-primary/15 pt-4">
            {secondaryStatsTitle ? (
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {secondaryStatsTitle}
              </p>
            ) : null}
            <div
              className={cn(
                'grid w-full gap-2',
                secondaryStats.length >= 3
                  ? 'grid-cols-1 sm:grid-cols-3'
                  : 'grid-cols-1 sm:grid-cols-2',
              )}
            >
              {secondaryStats.map((s) => (
                <StatChip key={`sec-${s.label}`} label={s.label} value={s.value} muted />
              ))}
            </div>
          </div>
        ) : null}

        {children}
      </div>
    </div>
  )
}

function StatChip({
  label,
  value,
  muted,
}: {
  label: string
  value: string
  muted?: boolean
}) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-lg border px-2.5 py-2 text-center',
        muted
          ? 'border-border/60 bg-background/60'
          : 'border-border/80 bg-background/80',
      )}
    >
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 break-all text-sm font-bold tabular-nums tracking-tight text-foreground">
        {value}
      </p>
    </div>
  )
}
