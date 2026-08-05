import { getToolById } from '@/tools/catalog'
import { getToolMetaByPath } from '@/tools/registry'

const SITE = 'Finpal'

/** Browser tab title for a path: "Page · Finpal". */
export function documentTitleForPath(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/'

  if (path === '/') return `${SITE} — Indian finance tools`
  if (path === '/tools') return `Tools · ${SITE}`
  if (path === '/settings') return `Settings · ${SITE}`

  const toolMatch = path.match(/^\/tools\/([^/]+)$/)
  if (toolMatch) {
    const tool = getToolById(toolMatch[1]) ?? getToolMetaByPath(path)
    if (tool) return `${tool.name} · ${SITE}`
  }

  if (path === '/calculator') return `Income tax calculator · ${SITE}`

  return SITE
}
