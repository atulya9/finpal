import { useSyncExternalStore } from 'react'

/**
 * Subscribe to a CSS media query. SSR/fallback uses `false` so first client
 * paint prefers the mobile layout (safer for dual mobile/desktop field trees).
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}
