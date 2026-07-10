import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'

interface InfoTooltipProps {
  /** Accessible name for the trigger (e.g. "About section 80C") */
  label: string
  children: ReactNode
  className?: string
}

/**
 * Hover/focus/click tooltip. Uses fixed positioning so it is not clipped by
 * overflow:auto parents (e.g. sticky form sidebar).
 */
export function InfoTooltip({ label, children, className }: InfoTooltipProps) {
  const id = useId()
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState({ top: 0, left: 0 })

  useEffect(() => {
    if (!open || !btnRef.current) return
    const update = () => {
      const rect = btnRef.current!.getBoundingClientRect()
      const width = 288 // w-72
      let left = rect.left + rect.width / 2 - width / 2
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
      const spaceBelow = window.innerHeight - rect.bottom
      const placeBelow = spaceBelow > 200 || spaceBelow > rect.top
      const top = placeBelow ? rect.bottom + 8 : rect.top - 8
      setCoords({ top, left })
      // store placement for transform origin via data attr on panel
      btnRef.current!.dataset.tipSide = placeBelow ? 'bottom' : 'top'
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open])

  const side = btnRef.current?.dataset.tipSide ?? 'bottom'

  return (
    <span className={cn('relative inline-flex', className)}>
      <button
        ref={btnRef}
        type="button"
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault()
          setOpen((v) => !v)
        }}
      >
        <Info className="size-3.5" aria-hidden />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className={cn(
            'fixed z-[100] w-72 rounded-lg border bg-popover px-3 py-2.5 text-left text-xs leading-relaxed text-popover-foreground shadow-lg',
            side === 'top' && '-translate-y-full',
          )}
          style={{ top: coords.top, left: coords.left }}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          {children}
        </span>
      )}
    </span>
  )
}
