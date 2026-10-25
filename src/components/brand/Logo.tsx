import { cn } from '@/lib/utils'

interface LogoProps {
  className?: string
  withWordmark?: boolean
  markClassName?: string
}

/** Inline brand mark: ledger rows + ₹ coin. Keep in sync with public/logo.svg.
 *  The ₹ is drawn to ITF Devanagari Semibold proportions. */
function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={cn('size-8 shrink-0', className)}
      aria-hidden
    >
      <g transform="translate(2 2) scale(0.83333) translate(-18 -18)">
        <rect x="18" y="18" width="72" height="72" rx="16" fill="#1C2430" />
        <g transform="translate(54 54) scale(0.92) translate(-54.32 -55.09)">
          <rect x="31" y="38" width="21" height="9" rx="4.5" fill="#F4F0E6" />
          <rect x="31" y="53" width="46" height="9" rx="4.5" fill="#F4F0E6" />
          <rect x="31" y="68" width="30" height="9" rx="4.5" fill="#8FE0D4" />
          <circle cx="68" cy="38" r="11.5" fill="#C6A15A" />
          <path
            fill="#1C2430"
            transform="translate(68 38.5) scale(0.14) translate(-35.5 -50)"
            d="M8.5 0 H71 L62.5 12.5 H0 Z M8.5 24 H71 L62.5 36.5 H0 Z M15 12.5 H42 C46 14 50 18.5 51 23 L52.7 37 C52.5 43 50 48 45 52 C40 56.5 32 59.5 20.5 60.8 L58.5 100 H37 L1.5 61 L8.5 50 H19 C27 49 33 45 34.2 37 L34 24 C33.5 18 28 13.5 17 12.5 Z"
          />
        </g>
      </g>
    </svg>
  )
}

/**
 * Finpal brand mark: ledger rows with a rupee coin.
 */
export function Logo({ className, withWordmark = true, markClassName }: LogoProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2.5 font-semibold tracking-tight text-foreground',
        className,
      )}
    >
      <LogoMark className={markClassName} />
      {withWordmark ? (
        <span className="text-base leading-none sm:text-lg">
          Fin<span className="text-primary">pal</span>
        </span>
      ) : (
        <span className="sr-only">Finpal</span>
      )}
    </span>
  )
}
