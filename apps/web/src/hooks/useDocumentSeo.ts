import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { applyDocumentSeo } from '@/lib/seo'
import { routeSeoForPath } from '@/lib/seo-route'

/**
 * Keep document title, meta description, canonical, OG/Twitter, and JSON-LD
 * in sync with the current route (client-side SPA navigation).
 */
export function useDocumentSeo() {
  const { pathname } = useLocation()

  useEffect(() => {
    applyDocumentSeo(routeSeoForPath(pathname))
  }, [pathname])
}
