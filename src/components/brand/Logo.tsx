import { useId } from 'react'
import { cn } from '@/lib/utils'

interface LogoProps {
  className?: string
  withWordmark?: boolean
  markClassName?: string
}

/** Inline brand mark: rising bars + ₹ coin. Keep in sync with public/logo.svg.
 *  The ₹ path is outlined from Noto Sans SemiBold (SIL OFL 1.1). */
function LogoMark({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '')
  const gradientId = `finpal-grad-${uid}`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={cn('size-8 shrink-0', className)}
      aria-hidden
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="0"
          y1="0"
          x2="64"
          y2="64"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#0284C7" />
          <stop offset="1" stopColor="#0369A1" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${gradientId})`} />
      <path
        d="M11 50.5h27"
        stroke="#fff"
        strokeOpacity="0.3"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="12" y="36.5" width="7.5" height="14" rx="2" fill="#fff" fillOpacity="0.45" />
      <rect x="22.5" y="28" width="7.5" height="22.5" rx="2" fill="#fff" fillOpacity="0.72" />
      <rect x="33" y="18.5" width="7.5" height="32" rx="2" fill="#fff" />
      <path
        d="M15.8 37.2l10.2-8.8 10.4-8.6"
        stroke="#7DD3FC"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="48.4" cy="19.6" r="12.6" fill="#0C4A6E" />
      <circle cx="48.4" cy="19.6" r="12.6" stroke="#7DD3FC" strokeWidth="1.7" />
      <path
        fill="#fff"
        d="M47.70 26.95L43.99 20.50L43.99 19.23L44.92 19.23Q46.19 19.23 46.97 18.76Q47.74 18.30 47.93 17.31L43.99 17.31L43.99 15.90L47.91 15.90Q47.70 14.99 47.03 14.48Q46.35 13.96 45.16 13.96L43.99 13.96L43.99 12.55L52.81 12.55L52.81 13.96L49.40 13.96Q50.21 14.75 50.39 15.90L52.81 15.90L52.81 17.31L50.43 17.31Q50.25 18.80 49.29 19.63Q48.33 20.46 46.80 20.72L50.71 26.95Z"
      />
    </svg>
  )
}

/**
 * Finpal brand mark: rising chart bars with rupee badge.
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
