import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'

interface UiState {
  theme: Theme
  setTheme: (theme: Theme) => void
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'finpal-ui',
      partialize: (state) => ({ theme: state.theme }),
      // Prefer new key; fall back once if user still has taxpal-ui
      migrate: (persisted) => persisted as UiState,
      merge: (persisted, current) => {
        const fromNew = persisted as Partial<UiState> | undefined
        if (fromNew && fromNew.theme) return { ...current, ...fromNew }
        try {
          const legacy = localStorage.getItem('taxpal-ui')
          if (legacy) {
            const parsed = JSON.parse(legacy) as { state?: { theme?: Theme } }
            if (parsed.state?.theme) {
              return { ...current, theme: parsed.state.theme }
            }
          }
        } catch {
          /* ignore */
        }
        return { ...current, ...(fromNew ?? {}) }
      },
    },
  ),
)

/** Resolve stored preference to an actual light/dark appearance. */
export function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme === 'light' || theme === 'dark') return theme
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Apply or remove the `dark` class on <html>. */
export function applyDocumentTheme(theme: Theme): void {
  const resolved = resolveTheme(theme)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
}
