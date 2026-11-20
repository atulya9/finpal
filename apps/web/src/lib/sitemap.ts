// Relative imports: this module is also loaded from vite.config / the SEO plugin
// (Node config loader does not apply the `@/*` Vite alias).
import { GUIDES } from '../guides/registry'
import { SALARY_ENTRIES } from '../salary/registry'
import { TOOL_META, TOOL_ORDER } from '../tools/registry'
import { METHODOLOGY_PATH } from './methodology'
import { SITE_ORIGIN, absoluteUrl } from './site'

/**
 * Public indexable paths for sitemap.xml (home, tools index, guides index, salary index,
 * privacy, methodology, each tool, each guide, and each salary level).
 * Settings, import, and legacy redirects are omitted.
 */
export function publicSitemapPaths(): string[] {
  return [
    '/',
    '/tools',
    '/guides',
    '/salary',
    '/privacy',
    METHODOLOGY_PATH,
    ...TOOL_ORDER.map((id) => TOOL_META[id].path),
    ...GUIDES.map((g) => g.path),
    ...SALARY_ENTRIES.map((s) => s.level.path),
  ]
}

export type SitemapUrlEntry = {
  loc: string
  /** ISO date YYYY-MM-DD; optional lastmod. */
  lastmod?: string
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
  priority?: number
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function priorityForPath(path: string): number {
  if (path === '/') return 1
  if (path === '/tools') return 0.9
  return 0.8
}

/** Build a urlset document listing all public Finpal routes. */
export function buildSitemapXml(
  options: {
    origin?: string
    lastmod?: string
    paths?: string[]
  } = {},
): string {
  const origin = options.origin ?? SITE_ORIGIN
  const paths = options.paths ?? publicSitemapPaths()
  const lastmod = options.lastmod

  const urls: SitemapUrlEntry[] = paths.map((path) => {
    const loc =
      origin === SITE_ORIGIN
        ? absoluteUrl(path)
        : path === '/'
          ? `${origin.replace(/\/+$/, '')}/`
          : `${origin.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`

    return {
      loc,
      lastmod,
      changefreq: path === '/' || path === '/tools' ? 'weekly' : 'monthly',
      priority: priorityForPath(path),
    }
  })

  const body = urls
    .map((u) => {
      const lines = [`    <loc>${escapeXml(u.loc)}</loc>`]
      if (u.lastmod) lines.push(`    <lastmod>${escapeXml(u.lastmod)}</lastmod>`)
      if (u.changefreq) lines.push(`    <changefreq>${u.changefreq}</changefreq>`)
      if (u.priority != null) {
        lines.push(`    <priority>${u.priority.toFixed(1)}</priority>`)
      }
      return `  <url>\n${lines.join('\n')}\n  </url>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`
}

/** robots.txt for production (and preview mirrors that allow all). */
export function buildRobotsTxt(sitemapUrl = absoluteUrl('/sitemap.xml')): string {
  return `User-agent: *
Allow: /

Sitemap: ${sitemapUrl}
`
}
