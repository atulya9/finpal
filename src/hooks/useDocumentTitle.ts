import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { documentTitleForPath } from '@/lib/document-title'

/** Keep the browser tab title in sync with the current route. */
export function useDocumentTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = documentTitleForPath(pathname)
  }, [pathname])
}
