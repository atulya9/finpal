import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useTheme } from '@/hooks/useTheme'

interface ThemeToggleProps {
  /** Icon button for the header; two-way control on Settings. */
  variant?: 'icon' | 'segmented'
  className?: string
}

export function ThemeToggle({ variant = 'icon', className }: ThemeToggleProps) {
  const { theme, setTheme, resolved } = useTheme()

  if (variant === 'segmented') {
    const options = [
      { value: 'light' as const, label: 'Light', icon: Sun },
      { value: 'dark' as const, label: 'Dark', icon: Moon },
    ]
    return (
      <div
        className={cn('inline-flex rounded-lg border bg-muted/40 p-1', className)}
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
                'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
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

  const next = resolved === 'dark' ? 'light' : 'dark'
  const CurrentIcon = resolved === 'dark' ? Moon : Sun
  const label = next === 'dark' ? 'Switch to dark' : 'Switch to light'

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
    </Button>
  )
}
