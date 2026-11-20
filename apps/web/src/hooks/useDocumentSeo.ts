import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { applyDocumentSeo } from '@/lib/seo'
import { clientRouteSeoForPath } from '@/lib/seo-route-base'

/**
 * Keep document title, meta description, canonical, OG/Twitter, and JSON-LD
 * in sync with the current route (client-side SPA navigation).
 * Guide and salary detail routes lazily enrich JSON-LD without bloating the main chunk.
 */
export function useDocumentSeo() {
  const { pathname } = useLocation()

  useEffect(() => {
    applyDocumentSeo(clientRouteSeoForPath(pathname))

    const norm = pathname.replace(/\/+$/, '') || '/'
    if (!norm.startsWith('/guides/') && !norm.startsWith('/salary/')) return

    let cancelled = false
    void import('@/lib/seo-route').then(({ routeSeoForPath }) => {
      if (!cancelled) applyDocumentSeo(routeSeoForPath(norm))
    })
    return () => {
      cancelled = true
    }
  }, [pathname])
}
