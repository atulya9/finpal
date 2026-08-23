import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { Appearance, useColorScheme } from 'react-native'
import type { AppSettings } from './appSettings'
import { loadSettings, saveSettings } from './storage'
import {
  resolveTheme,
  type AppearancePreference,
  type ColorScheme,
  type ThemeColors,
} from './theme'

type ThemeContextValue = {
  colors: ThemeColors
  scheme: ColorScheme
  appearance: AppearancePreference
  amoled: boolean
  amoledActive: boolean
  setAppearance: (appearance: AppearancePreference) => void
  setAmoled: (amoled: boolean) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

type Props = {
  initial: AppSettings
  children: ReactNode
}

export function ThemeProvider({ initial, children }: Props) {
  const system = useColorScheme()
  const [appearance, setAppearanceState] = useState(initial.appearance)
  const [amoled, setAmoledState] = useState(initial.amoled)

  const resolved = useMemo(
    () => resolveTheme(appearance, amoled, system),
    [appearance, amoled, system],
  )

  const persist = useCallback(
    async (next: Pick<AppSettings, 'appearance' | 'amoled'>) => {
      const current = await loadSettings()
      await saveSettings({ ...current, ...next })
    },
    [],
  )

  const setAppearance = useCallback(
    (next: AppearancePreference) => {
      setAppearanceState(next)
      void persist({ appearance: next, amoled })
    },
    [amoled, persist],
  )

  const setAmoled = useCallback(
    (next: boolean) => {
      setAmoledState(next)
      void persist({ appearance, amoled: next })
    },
    [appearance, persist],
  )

  useEffect(() => {
    Appearance.setColorScheme(
      appearance === 'system' ? 'unspecified' : appearance,
    )
  }, [appearance])

  useEffect(() => {
    void loadSettings().then((s) => {
      setAppearanceState(s.appearance)
      setAmoledState(s.amoled)
    })
  }, [])

  const value = useMemo(
    () => ({
      colors: resolved.colors,
      scheme: resolved.scheme,
      appearance,
      amoled,
      amoledActive: resolved.amoledActive,
      setAppearance,
      setAmoled,
    }),
    [appearance, amoled, resolved, setAppearance, setAmoled],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider')
  }
  return ctx
}

/** Recreate styles when the palette changes. Keep `factory` module-level. */
export function useThemedStyles<T>(factory: (colors: ThemeColors) => T): {
  colors: ThemeColors
  styles: T
} {
  const { colors } = useTheme()
  const styles = useMemo(() => factory(colors), [colors, factory])
  return { colors, styles }
}
