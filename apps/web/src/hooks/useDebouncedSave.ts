import { useCallback, useEffect, useRef } from 'react'

const DEFAULT_DELAY_MS = 300

/**
 * Debounce localStorage (or other) saves while form values update.
 * Flushes on unmount, pagehide, and when the tab is hidden.
 */
export function useDebouncedSave<T>(
  save: (values: T) => void,
  delayMs: number = DEFAULT_DELAY_MS,
): (values: T) => void {
  const saveRef = useRef(save)
  saveRef.current = save
  const pendingRef = useRef<T | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(() => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (pendingRef.current != null) {
      const value = pendingRef.current
      pendingRef.current = null
      saveRef.current(value)
    }
  }, [])

  useEffect(() => {
    const onPageHide = () => flush()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      flush()
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [flush])

  return useCallback(
    (values: T) => {
      pendingRef.current = values
      if (timerRef.current != null) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        if (pendingRef.current != null) {
          const value = pendingRef.current
          pendingRef.current = null
          saveRef.current(value)
        }
      }, delayMs)
    },
    [delayMs],
  )
}
