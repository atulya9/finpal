import { routeSeoForPath } from '@/lib/seo-route'

/** Browser tab title for a path (delegates to route SEO). */
export function documentTitleForPath(pathname: string): string {
  return routeSeoForPath(pathname).title
}
