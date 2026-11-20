import { describe, expect, it } from 'vitest'
import { GUIDES } from '@/guides/registry'
import { SALARY_ENTRIES } from '@/salary/registry'
import { TOOL_META, TOOL_ORDER } from '@/tools/registry'
import { buildRobotsTxt, buildSitemapXml, publicSitemapPaths } from '@/lib/sitemap'
import { SITE_ORIGIN } from '@/lib/site'

describe('publicSitemapPaths', () => {
  it('includes home, tools index, guides index, salary index, privacy, methodology, and every tool, guide, and salary page', () => {
    const paths = publicSitemapPaths()
    expect(paths[0]).toBe('/')
    expect(paths[1]).toBe('/tools')
    expect(paths).toContain('/guides')
    expect(paths).toContain('/salary')
    expect(paths).toContain('/privacy')
    expect(paths).toContain('/methodology')
    for (const id of TOOL_ORDER) {
      expect(paths).toContain(TOOL_META[id].path)
    }
    for (const guide of GUIDES) {
      expect(paths).toContain(guide.path)
    }
    for (const salary of SALARY_ENTRIES) {
      expect(paths).toContain(salary.level.path)
    }
    expect(paths).toHaveLength(6 + TOOL_ORDER.length + GUIDES.length + SALARY_ENTRIES.length)
  })

  it('does not include settings or legacy calculator path', () => {
    const paths = publicSitemapPaths()
    expect(paths).not.toContain('/settings')
    expect(paths).not.toContain('/calculator')
    expect(paths).not.toContain('/import')
  })
})

describe('buildSitemapXml', () => {
  it('emits absolute finpal.site URLs for every public path', () => {
    const xml = buildSitemapXml({ lastmod: '2026-08-06' })
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"')
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/</loc>`)
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/tools</loc>`)
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/privacy</loc>`)
    for (const id of TOOL_ORDER) {
      expect(xml).toContain(`<loc>${SITE_ORIGIN}${TOOL_META[id].path}</loc>`)
    }
    expect(xml).toContain('<lastmod>2026-08-06</lastmod>')
  })

  it('escapes XML special characters in loc when given a custom origin', () => {
    const xml = buildSitemapXml({
      origin: 'https://example.com/a&b',
      paths: ['/'],
    })
    expect(xml).toContain('https://example.com/a&amp;b/')
  })
})

describe('buildRobotsTxt', () => {
  it('allows all and points at the production sitemap', () => {
    const txt = buildRobotsTxt()
    expect(txt).toContain('User-agent: *')
    expect(txt).toContain('Allow: /')
    expect(txt).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`)
  })
})
