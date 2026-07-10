import { useId } from 'react'
import { cn } from '@/lib/utils'

interface LogoProps {
  className?: string
  withWordmark?: boolean
  markClassName?: string
}

/** Inline brand mark: rising bars + ₹ coin (logo option 07). */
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
        d="M12 50h28"
        stroke="#fff"
        strokeOpacity="0.3"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="14" y="38" width="8" height="12" rx="2" fill="#fff" fillOpacity="0.45" />
      <rect x="25" y="30" width="8" height="20" rx="2" fill="#fff" fillOpacity="0.72" />
      <rect x="36" y="20" width="8" height="30" rx="2" fill="#fff" />
      <path
        d="M16 42l11-8 11-6"
        stroke="#7DD3FC"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="47.5" cy="20.5" r="13" fill="#0C4A6E" />
      <circle cx="47.5" cy="20.5" r="13" stroke="#7DD3FC" strokeWidth="1.75" />
      <text
        x="47.5"
        y="21.5"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#ffffff"
        fontSize="17"
        fontWeight="600"
        fontFamily="system-ui, -apple-system, 'Segoe UI', 'Noto Sans', 'Noto Sans Devanagari', sans-serif"
      >
        ₹
      </text>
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
