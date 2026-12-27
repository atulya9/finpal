import { clientRouteSeoForPath } from '@/lib/seo-route-base'

/** Browser tab title for a path (delegates to lightweight route SEO). */
export function documentTitleForPath(pathname: string): string {
  return clientRouteSeoForPath(pathname).title
}
