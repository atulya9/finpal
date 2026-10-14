import { cn } from '@/lib/utils'

export interface ToolDockShare {
  id: string
  /** Short name of the part, e.g. "Short-term". */
  name: string
  amount: string
  /** Non-negative. Zero stays in the reading and drops out of the bar. */
  weight: number
}

export interface ToolDockFigure {
  id: string
  name: string
  value: string
  /** Dim an unreached figure instead of explaining it with another label. */
  quiet?: boolean
}

/**
 * Phone summary stuck to the bottom of a tool page.
 * Hidden from the wide layout, where the answer stays beside the form.
 */
export function ToolDock({
  label,
  amount,
  hint,
  note,
  shares,
  figures,
  aside,
  saving,
}: {
  label: string
  amount?: string
  hint?: string
  /** A phrase, not a "Label: value" pair. */
  note?: string
  shares?: ToolDockShare[]
  /** One reading per item, used instead of the single amount. */
  figures?: ToolDockFigure[]
  /** Right-hand caption. Regime on the left, this on the right, amount under the regime. */
  aside?: string
  /** Tax saved, drawn as a smaller “+₹…” in the positive green. */
  saving?: string
}) {
  const listed = shares ?? []
  const weighted = listed.filter((share) => share.weight > 0)
  const weightTotal = weighted.reduce((sum, share) => sum + share.weight, 0)

  if (aside) {
    return (
      <a
        href="#result"
        className="fixed inset-x-4 bottom-4 z-30 flex items-center justify-between gap-3 rounded-2xl bg-foreground px-4 py-2.5 text-background shadow-lg lg:hidden"
      >
        <span className="min-w-0">
          <span className="block text-xs font-semibold leading-tight opacity-75">{label}</span>
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
            <span className="text-xl font-semibold tabular-nums leading-none tracking-tight">
              {amount}
            </span>
            {saving ? (
              <span className="text-xs font-semibold tabular-nums text-emerald-400 dark:text-emerald-600">
                +{saving}
              </span>
            ) : null}
          </span>
        </span>
        <span className="shrink-0 text-xs font-semibold opacity-75">{aside}</span>
      </a>
    )
  }

  return (
    <a
      href="#result"
      className="fixed inset-x-4 bottom-4 z-30 rounded-2xl bg-foreground px-4 py-3 text-background shadow-lg lg:hidden"
    >
      {figures && figures.length > 0 ? (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))] gap-x-3 gap-y-2">
          {figures.map((figure) => (
            <li key={figure.id} className="min-w-0">
              <p className="truncate text-[11px] font-medium leading-tight opacity-70">
                {figure.name}
              </p>
              <p
                className={cn(
                  'mt-0.5 truncate text-base font-semibold tabular-nums leading-tight tracking-tight',
                  figure.quiet && 'opacity-45',
                )}
              >
                {figure.value}
                {figure.quiet ? <span className="sr-only">, not reached</span> : null}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-end justify-between gap-3">
            <p className="min-w-0 text-xs font-medium leading-snug opacity-75">{label}</p>
            {amount ? (
              <p className="shrink-0 text-xl font-semibold tabular-nums leading-none tracking-tight">
                {amount}
              </p>
            ) : null}
          </div>
          {note ? <p className="text-xs font-medium leading-snug">{note}</p> : null}
          {weightTotal > 0 ? (
            <div
              className="flex h-1.5 overflow-hidden rounded-full bg-background/15"
              aria-hidden
            >
              {weighted.map((share) => (
                <div
                  key={share.id}
                  className={cn('h-full', shareTone(listed, weighted, share))}
                  style={{ width: `${(share.weight / weightTotal) * 100}%` }}
                />
              ))}
            </div>
          ) : null}
          {listed.length > 0 ? (
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] leading-snug">
              {listed.map((share) => (
                <span key={share.id} className="inline-flex items-center gap-1.5">
                  <span
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      share.weight > 0
                        ? shareTone(listed, weighted, share)
                        : 'bg-background/25',
                    )}
                    aria-hidden
                  />
                  <span className="opacity-70">{share.name}</span>
                  <span className="font-semibold tabular-nums">{share.amount}</span>
                </span>
              ))}
            </p>
          ) : null}
          {hint ? <p className="text-[11px] font-medium leading-snug opacity-70">{hint}</p> : null}
        </div>
      )}
    </a>
  )
}

/** First part is solid. A lone part stays solid so the bar does not fade out. */
function shareTone(
  listed: ToolDockShare[],
  weighted: ToolDockShare[],
  share: ToolDockShare,
): string {
  if (weighted.length < 2 || listed.indexOf(share) === 0) return 'bg-background'
  return 'bg-background/45'
}
