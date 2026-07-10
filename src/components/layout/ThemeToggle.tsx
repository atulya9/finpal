import { Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useTheme } from '@/hooks/useTheme'
import type { Theme } from '@/stores/ui-store'

const options: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

interface ThemeToggleProps {
  /** Compact icon cycle for the header; full segmented control otherwise. */
  variant?: 'cycle' | 'segmented'
  className?: string
}

export function ThemeToggle({ variant = 'cycle', className }: ThemeToggleProps) {
  const { theme, setTheme, resolved } = useTheme()

  if (variant === 'segmented') {
    return (
      <div
        className={cn(
          'inline-flex rounded-lg border bg-muted/40 p-1',
          className,
        )}
        role="group"
        aria-label="Color theme"
      >
        {options.map(({ value, label, icon: Icon }) => {
          const active = theme === value
          return (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              aria-pressed={active}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          )
        })}
      </div>
    )
  }

  // Cycle light → dark → system
  const order: Theme[] = ['light', 'dark', 'system']
  const next = order[(order.indexOf(theme) + 1) % order.length]!
  const CurrentIcon = resolved === 'dark' ? Moon : Sun
  const label =
    theme === 'system'
      ? `Theme: system (${resolved}). Click for light.`
      : theme === 'light'
        ? 'Theme: light. Click for dark.'
        : 'Theme: dark. Click for system.'

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn('shrink-0', className)}
      onClick={() => setTheme(next)}
      aria-label={label}
      title={label}
    >
      <CurrentIcon className="size-4" />
      {theme === 'system' && (
        <span className="sr-only">Following system preference</span>
      )}
    </Button>
  )
}
