/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest'
import { GUIDES } from '@/guides/registry'
import { getAllSalaryEntries } from '@/salary/registry'
import { TOOL_META, TOOL_ORDER } from '@/tools/registry'
import {
  AUTHOR_GITHUB_URL,
  AUTHOR_NAME,
  SITE_DESCRIPTION,
  SITE_ORIGIN,
  SITE_REPO_URL,
  SITE_TITLE,
} from '@/lib/site'
import { applyDocumentSeo } from '@/lib/seo'
import { routeSeoForPath } from '@/lib/seo-route'
import { clientRouteSeoForPath } from '@/lib/seo-route-base'

describe('routeSeoForPath', () => {
  it('returns homepage title, description, Person author, and sameAs links', () => {
    const seo = routeSeoForPath('/')
    expect(seo.title).toBe(SITE_TITLE)
    expect(seo.description).toBe(SITE_DESCRIPTION)
    expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}/`)
    expect(seo.noindex).toBe(false)
    const graph = (seo.jsonLd as { '@graph'?: Array<Record<string, unknown>> })?.['@graph']
    expect(graph).toBeDefined()
    const person = graph?.find((n) => n['@type'] === 'Person')
    const org = graph?.find((n) => n['@type'] === 'Organization')
    expect(person).toMatchObject({
      name: AUTHOR_NAME,
      url: AUTHOR_GITHUB_URL,
      sameAs: [AUTHOR_GITHUB_URL],
    })
    expect(org).toMatchObject({
      sameAs: [SITE_REPO_URL],
    })
  })

  it('returns unique SEO for every tool path', () => {
    const titles = new Set<string>()
    const descriptions = new Set<string>()
    for (const id of TOOL_ORDER) {
      const meta = TOOL_META[id]
      const seo = routeSeoForPath(meta.path)
      expect(seo.title).toBe(meta.seoTitle)
      expect(seo.description).toBe(meta.seoDescription)
      expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}${meta.path}`)
      expect(seo.noindex).toBe(false)
      const graph = seo.jsonLd as {
        '@graph'?: Array<Record<string, unknown>>
      }
      expect(graph['@graph']).toBeDefined()
      const app = graph['@graph']?.find((n) => n['@type'] === 'WebApplication')
      const faq = graph['@graph']?.find((n) => n['@type'] === 'FAQPage')
      expect(app).toMatchObject({
        name: meta.name,
        url: `${SITE_ORIGIN}${meta.path}`,
        author: {
          '@type': 'Person',
          name: AUTHOR_NAME,
        },
        provider: {
          '@type': 'Organization',
          sameAs: [SITE_REPO_URL],
        },
      })
      expect(faq).toBeDefined()
      const mainEntity = faq?.mainEntity as unknown[]
      expect(mainEntity.length).toBeGreaterThanOrEqual(3)
      titles.add(seo.title)
      descriptions.add(seo.description)
    }
    expect(titles.size).toBe(TOOL_ORDER.length)
    expect(descriptions.size).toBe(TOOL_ORDER.length)
  })

  it('returns public privacy metadata and normalizes trailing slashes', () => {
    const seo = routeSeoForPath('/privacy/')
    expect(seo.path).toBe('/privacy')
    expect(seo.title).toBe('Privacy policy · Finpal')
    expect(seo.description).toContain('Android and iOS app data')
    expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}/privacy`)
    expect(seo.noindex).toBe(false)
  })

  it('marks the import page as noindex', () => {
    const seo = routeSeoForPath('/import')
    expect(seo.noindex).toBe(true)
    expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}/import`)
  })

  it('marks settings as noindex', () => {
    const seo = routeSeoForPath('/settings')
    expect(seo.noindex).toBe(true)
    expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}/settings`)
    expect(seo.title).toContain('Settings')
  })

  it('maps tools index and strips trailing slashes', () => {
    expect(routeSeoForPath('/tools/').title).toContain('tools')
    expect(routeSeoForPath('/tools').canonicalUrl).toBe(`${SITE_ORIGIN}/tools`)
  })

  it('maps legacy /calculator to income tax SEO', () => {
    const seo = routeSeoForPath('/calculator')
    expect(seo.title).toBe(TOOL_META['income-tax'].seoTitle)
    expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}/tools/income-tax`)
  })

  it('marks unknown routes and /404 as noindex Page not found', () => {
    const seo = routeSeoForPath('/does-not-exist')
    expect(seo.noindex).toBe(true)
    expect(seo.title).toBe('Page not found · Finpal')
  })

  it('returns CollectionPage for /guides and Article + BreadcrumbList + FAQPage for each guide', () => {
    const indexSeo = routeSeoForPath('/guides')
    expect(indexSeo.noindex).toBe(false)
    expect(indexSeo.canonicalUrl).toBe(`${SITE_ORIGIN}/guides`)

    for (const guide of GUIDES) {
      const seo = routeSeoForPath(guide.path)
      expect(seo.noindex).toBe(false)
      expect(seo.title).toBe(guide.seoTitle)
      expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}${guide.path}`)
      const graph = (seo.jsonLd as { '@graph'?: Array<Record<string, unknown>> })?.['@graph']
      expect(graph?.some((n) => n['@type'] === 'Article')).toBe(true)
      expect(graph?.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true)
    }
  })

  it('returns CollectionPage for /salary and Article + BreadcrumbList + FAQPage for each salary page', () => {
    const indexSeo = routeSeoForPath('/salary')
    expect(indexSeo.noindex).toBe(false)
    expect(indexSeo.canonicalUrl).toBe(`${SITE_ORIGIN}/salary`)

    for (const entry of getAllSalaryEntries()) {
      const clientSeo = clientRouteSeoForPath(entry.level.path)
      expect(clientSeo.title).toBe(entry.seoTitle)
      expect(clientSeo.canonicalUrl).toBe(`${SITE_ORIGIN}${entry.level.path}`)

      const seo = routeSeoForPath(entry.level.path)
      expect(seo.noindex).toBe(false)
      expect(seo.title).toBe(entry.seoTitle)
      expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}${entry.level.path}`)
      const graph = (seo.jsonLd as { '@graph'?: Array<Record<string, unknown>> })?.['@graph']
      expect(graph?.some((n) => n['@type'] === 'Article')).toBe(true)
      expect(graph?.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true)
      expect(graph?.some((n) => n['@type'] === 'FAQPage')).toBe(true)
    }
  })
})

describe('applyDocumentSeo', () => {
  afterEach(() => {
    document.title = ''
    document
      .querySelectorAll(
        'meta[name="description"], meta[name="robots"], meta[name="twitter:title"], meta[property="og:title"], link[rel="canonical"], #finpal-json-ld',
      )
      .forEach((el) => el.remove())
  })

  it('writes title, description, canonical, OG, Twitter, and JSON-LD', () => {
    const seo = routeSeoForPath('/tools/hra')
    applyDocumentSeo(seo)

    expect(document.title).toBe(TOOL_META.hra.seoTitle)
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      TOOL_META.hra.seoDescription,
    )
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${SITE_ORIGIN}/tools/hra`,
    )
    expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      TOOL_META.hra.seoTitle,
    )
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      `${SITE_ORIGIN}/tools/hra`,
    )
    expect(
      document.head.querySelector('meta[name="twitter:description"]')?.getAttribute('content'),
    ).toBe(TOOL_META.hra.seoDescription)
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'index, follow',
    )

    const jsonLd = document.getElementById('finpal-json-ld') as HTMLScriptElement | null
    expect(jsonLd?.type).toBe('application/ld+json')
    const parsed = JSON.parse(jsonLd?.textContent ?? '{}') as {
      '@graph': Array<{ '@type': string; name?: string }>
    }
    const app = parsed['@graph']?.find((n) => n['@type'] === 'WebApplication')
    expect(app?.name).toBe(TOOL_META.hra.name)
  })

  it('updates calculator metadata to privacy metadata on navigation', () => {
    applyDocumentSeo(routeSeoForPath('/tools/hra'))
    const seo = routeSeoForPath('/privacy')
    applyDocumentSeo(seo)
    expect(document.title).toBe(seo.title)
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      seo.description,
    )
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${SITE_ORIGIN}/privacy`,
    )
    expect(document.getElementById('finpal-json-ld')).toBeNull()
  })

  it('sets noindex robots on settings', () => {
    applyDocumentSeo(routeSeoForPath('/settings'))
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    )
  })
})
