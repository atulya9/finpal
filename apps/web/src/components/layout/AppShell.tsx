import { Suspense } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { BookOpen, Home, Settings } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { useDocumentSeo } from '@/hooks/useDocumentSeo'
import { useThemeSync } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

function PageFallback() {
  return (
    <div
      className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      Loading…
    </div>
  )
}

const navItems: {
  to: string
  label: string
  icon: typeof Home
  end?: boolean
}[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/guides', label: 'Guides', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function AppShell() {
  useThemeSync()
  useDocumentSeo()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <NavLink
            to="/"
            aria-label="Finpal home"
            className="inline-flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo />
          </NavLink>

          <div className="flex items-center gap-1">
            <nav className="flex items-center gap-1">
              {navItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                      isActive && 'bg-accent text-foreground',
                    )
                  }
                >
                  <Icon className="size-4" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        Finpal · all tools run on your device. Your data never leaves this browser.{' '}
        <NavLink to="/guides" className="underline-offset-4 hover:text-foreground hover:underline">
          Guides
        </NavLink>
        {' · '}
        <NavLink to="/salary" className="underline-offset-4 hover:text-foreground hover:underline">
          Tax by salary
        </NavLink>
        {' · '}
        <NavLink to="/privacy" className="underline-offset-4 hover:text-foreground hover:underline">
          Privacy
        </NavLink>
        {' · '}
        <NavLink
          to="/methodology"
          className="underline-offset-4 hover:text-foreground hover:underline"
        >
          How Finpal estimates
        </NavLink>
        {' · '}
        <NavLink to="/import" className="underline-offset-4 hover:text-foreground hover:underline">
          Import from app
        </NavLink>
      </footer>
    </div>
  )
}
