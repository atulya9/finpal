import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Appearance, useColorScheme } from 'react-native'
import type { AppSettings, ThemeChoice } from './appSettings'
import { loadSettings, updateSettings } from './storage'
import {
  accentAfterPalette,
  isAccentId,
  isDarkPaletteId,
  isLightPaletteId,
  resolveTheme,
  type AccentId,
  type AppearancePreference,
  type ColorScheme,
  type DarkPaletteId,
  type LightPaletteId,
  type PaletteId,
  type ThemeColors,
} from './theme'

type ThemeContextValue = {
  colors: ThemeColors
  scheme: ColorScheme
  appearance: AppearancePreference
  themeLight: ThemeChoice<LightPaletteId>
  themeDark: ThemeChoice<DarkPaletteId>
  setAppearance: (appearance: AppearancePreference) => void
  setPalette: (scheme: ColorScheme, id: PaletteId) => void
  setAccent: (scheme: ColorScheme, id: AccentId) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

type Props = {
  initial: AppSettings
  children: ReactNode
}

export function ThemeProvider({ initial, children }: Props) {
  const system = useColorScheme()
  const [appearance, setAppearanceState] = useState(initial.appearance)
  const [themeLight, setThemeLightState] = useState(initial.themeLight)
  const [themeDark, setThemeDarkState] = useState(initial.themeDark)
  // Setters read this instead of state so a second tap in the same turn
  // sees the accent choice the first tap just made.
  const themeLightRef = useRef(initial.themeLight)
  // Set by any setter; the mount reload must not undo a tap that beat it.
  const touched = useRef(false)
  const themeDarkRef = useRef(initial.themeDark)

  const resolved = useMemo(
    () => resolveTheme(appearance, system, themeLight, themeDark),
    [appearance, system, themeLight, themeDark],
  )

  // Each setter writes only its own field. updateSettings merges into the
  // latest saved record, so a stale sibling cannot clobber the other.
  const setAppearance = useCallback((next: AppearancePreference) => {
    touched.current = true
    setAppearanceState(next)
    void updateSettings({ appearance: next })
  }, [])

  const setPalette = useCallback((scheme: ColorScheme, id: PaletteId) => {
    touched.current = true
    if (scheme === 'light') {
      if (!isLightPaletteId(id)) return
      const prev = themeLightRef.current
      const accent = accentAfterPalette(prev.accentChosen, prev.accent, id)
      const next = { ...prev, palette: id, accent }
      themeLightRef.current = next
      setThemeLightState(next)
      void updateSettings({
        themeLight: accent === prev.accent ? { palette: id } : { palette: id, accent },
      })
      return
    }
    if (!isDarkPaletteId(id)) return
    const prev = themeDarkRef.current
    const accent = accentAfterPalette(prev.accentChosen, prev.accent, id)
    const next = { ...prev, palette: id, accent }
    themeDarkRef.current = next
    setThemeDarkState(next)
    void updateSettings({
      themeDark: accent === prev.accent ? { palette: id } : { palette: id, accent },
    })
  }, [])

  const setAccent = useCallback((scheme: ColorScheme, id: AccentId) => {
    touched.current = true
    if (!isAccentId(id)) return
    if (scheme === 'light') {
      const next = { ...themeLightRef.current, accent: id, accentChosen: true }
      themeLightRef.current = next
      setThemeLightState(next)
      void updateSettings({ themeLight: { accent: id, accentChosen: true } })
      return
    }
    const next = { ...themeDarkRef.current, accent: id, accentChosen: true }
    themeDarkRef.current = next
    setThemeDarkState(next)
    void updateSettings({ themeDark: { accent: id, accentChosen: true } })
  }, [])

  useEffect(() => {
    Appearance.setColorScheme(
      appearance === 'system' ? 'unspecified' : appearance,
    )
  }, [appearance])

  useEffect(() => {
    void loadSettings().then((s) => {
      if (touched.current) return
      themeLightRef.current = s.themeLight
      themeDarkRef.current = s.themeDark
      setAppearanceState(s.appearance)
      setThemeLightState(s.themeLight)
      setThemeDarkState(s.themeDark)
    })
  }, [])

  const value = useMemo(
    () => ({
      colors: resolved.colors,
      scheme: resolved.scheme,
      appearance,
      themeLight,
      themeDark,
      setAppearance,
      setPalette,
      setAccent,
    }),
    [
      appearance,
      themeLight,
      themeDark,
      resolved,
      setAppearance,
      setPalette,
      setAccent,
    ],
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
