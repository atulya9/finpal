import { useEffect, useState } from 'react'
import { applyDocumentTheme, useUiStore, type Theme } from '@/stores/ui-store'

function getSystemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * Keeps the document theme in sync with the store and OS preference (when theme is "system").
 */
export function useThemeSync(): void {
  const theme = useUiStore((s) => s.theme)

  useEffect(() => {
    applyDocumentTheme(theme)

    if (theme !== 'system') return

    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyDocumentTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])
}

export function useTheme(): {
  theme: Theme
  setTheme: (theme: Theme) => void
  resolved: 'light' | 'dark'
} {
  const theme = useUiStore((s) => s.theme)
  const setTheme = useUiStore((s) => s.setTheme)
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' ? getSystemDark() : false,
  )

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(mq.matches)
    mq.addEventListener('change', onChange)
    setSystemDark(mq.matches)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolved: 'light' | 'dark' =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme

  return { theme, setTheme, resolved }
}
