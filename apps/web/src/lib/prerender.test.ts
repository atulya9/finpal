import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import { GUIDES } from '@/guides/registry'
import { getAllSalaryEntries } from '@/salary/registry'
import { TOOL_META, TOOL_ORDER } from '@/tools/registry'
import {
  NOINDEX_PRERENDER_PATHS,
  allPrerenderPaths,
  applySeoToHead,
  buildNotFoundHtml,
  buildPrerenderedHtml,
  escapeHtml,
  prerenderBodyHtml,
  publicPrerenderPaths,
  replaceMetaByName,
} from '@/lib/prerender'
import { SITE_ORIGIN, SITE_TITLE } from '@/lib/site'
import { routeSeoForPath } from '@/lib/seo-route'
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_SECTIONS } from '@/lib/privacy-policy'

const MINIMAL_TEMPLATE = `<!doctype html>
<html lang="en-IN">
  <head>
    <title>Finpal — Indian finance tools</title>
    <meta
      name="description"
      content="Default description"
    />
    <link rel="canonical" href="https://finpal.site/" />
    <meta property="og:url" content="https://finpal.site/" />
    <meta property="og:title" content="Finpal — Indian finance tools" />
    <meta property="og:description" content="Default description" />
    <meta name="twitter:title" content="Finpal — Indian finance tools" />
    <meta name="twitter:description" content="Default description" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`

describe('publicPrerenderPaths', () => {
  it('matches home, tools index, guides, salary, privacy, and every tool/guide/salary page', () => {
    const paths = publicPrerenderPaths()
    expect(paths).toContain('/')
    expect(paths).toContain('/tools')
    expect(paths).toContain('/guides')
    expect(paths).toContain('/salary')
    expect(paths).toContain('/privacy')
    for (const id of TOOL_ORDER) {
      expect(paths).toContain(TOOL_META[id].path)
    }
    for (const guide of GUIDES) {
      expect(paths).toContain(guide.path)
    }
    for (const salary of getAllSalaryEntries()) {
      expect(paths).toContain(salary.level.path)
    }
    expect(paths).not.toContain('/settings')
    expect(paths).not.toContain('/import')
  })

  it('allPrerenderPaths includes public paths plus noindex /settings and /import', () => {
    const all = allPrerenderPaths()
    for (const p of NOINDEX_PRERENDER_PATHS) {
      expect(all).toContain(p)
    }
    expect(all).toContain('/settings')
    expect(all).toContain('/import')
    expect(all.length).toBe(publicPrerenderPaths().length + NOINDEX_PRERENDER_PATHS.length)
  })
})

describe('applySeoToHead', () => {
  it('rewrites multi-line description and title for a tool route', () => {
    const seo = routeSeoForPath('/tools/hra')
    const html = applySeoToHead(MINIMAL_TEMPLATE, seo)
    expect(html).toContain(`<title>${escapeHtml(seo.title)}</title>`)
    expect(html).toContain('HRA exemption')
    expect(html).toContain(`href="${SITE_ORIGIN}/tools/hra"`)
    expect(html).toContain('application/ld+json')
    expect(html).toContain('FAQPage')
    expect(html).not.toContain('Default description')
  })

  it('inserts robots meta when missing', () => {
    const seo = routeSeoForPath('/')
    const html = applySeoToHead(MINIMAL_TEMPLATE, seo)
    expect(html).toMatch(/name="robots"[^>]*content="index, follow"/)
  })
})

describe('replaceMetaByName', () => {
  it('replaces multi-line name=description without touching og/twitter', () => {
    const out = replaceMetaByName(MINIMAL_TEMPLATE, 'description', 'New desc')
    expect(out).toContain('<meta name="description" content="New desc" />')
    expect(out).toContain('property="og:description" content="Default description"')
    expect(out).toContain('name="twitter:description" content="Default description"')
  })
})

describe('prerenderBodyHtml', () => {
  it('includes tool name, FAQ questions, review date, and primary sources without JS', () => {
    const body = prerenderBodyHtml('/tools/income-tax')
    expect(body).toContain(TOOL_META['income-tax'].name)
    expect(body).toContain('About this income tax calculator')
    expect(body).toContain('Which tax year')
    expect(body).toContain('Rules last reviewed:')
    expect(body).toContain('Primary sources')
  })

  it('says tax year in body copy while meta descriptions keep FY for search (#251)', () => {
    for (const id of TOOL_ORDER) {
      // Only the explanation of the old name may still say FY / AY.
      const body = prerenderBodyHtml(TOOL_META[id].path).replace(
        'which older guides call FY 2026–27 / AY 2027–28',
        '',
      )
      const stray = body.match(/\bFY 20\d\d|\bAY 20\d\d|assessment year/g)
      expect(stray, id).toBeNull()
    }
    expect(TOOL_META['income-tax'].seoDescription).toContain('FY 2026–27')
    expect(prerenderBodyHtml('/tools/income-tax')).toContain('tax year 2026–27')
  })

  it('lists tools and guides on home and indexes', () => {
    expect(prerenderBodyHtml('/')).toContain('Income tax calculator')
    expect(prerenderBodyHtml('/')).toContain('/guides/advance-tax-234b-234c-worked-examples')
    expect(prerenderBodyHtml('/tools')).toContain(TOOL_META.fire.path)
    expect(prerenderBodyHtml('/guides')).toContain('Income-tax Act, 1961 to 2025 section mapping')
  })

  it('prerenders every guide and salary page with tables, FAQs, and no stray FY/AY wording', () => {
    for (const guide of GUIDES) {
      const body = prerenderBodyHtml(guide.path)
      expect(body).toContain(`<h1>${escapeHtml(guide.title)}</h1>`)
      const stray = body.match(/\bFY 2026|\bAY 2027|assessment year/g)
      expect(stray, guide.slug).toBeNull()
    }
    expect(prerenderBodyHtml('/salary')).toContain('Income tax by salary')
    for (const salary of getAllSalaryEntries()) {
      const body = prerenderBodyHtml(salary.level.path)
      expect(body).toContain(`<h1>${escapeHtml(salary.title)}</h1>`)
      expect(body).toContain(`/tools/income-tax?salary=${salary.level.salaryRupees}`)
      const stray = body.match(/\bFY 2026|\bAY 2027|assessment year/g)
      expect(stray, salary.level.slug).toBeNull()
    }
    const body13L = prerenderBodyHtml('/salary/13-lakh')
    expect(body13L).toContain('Slab tax')
    expect(body13L).toContain('₹63,750')
    expect(body13L).toContain('§87A marginal relief')
    expect(body13L).toContain('₹38,750')
    const advBody = prerenderBodyHtml('/tools/advance-tax')
    expect(advBody).toContain('Related guides')
    expect(advBody).toContain('/guides/advance-tax-234b-234c-worked-examples')
  })

  it('includes the complete privacy policy without JS', () => {
    const body = prerenderBodyHtml('/privacy')
    expect(body).toContain('<h1>Privacy policy</h1>')
    expect(body).toContain(`Effective date: ${PRIVACY_EFFECTIVE_DATE}`)
    expect(body).toContain('RECEIVE_SMS and READ_SMS')
    expect(body).toContain('Apple Shortcuts')
    expect(body).toContain('SQLite')
    expect(body).toContain('Cloudflare')
    expect(body).toContain('href="https://github.com/atulya9/finpal/issues"')
    expect(body).toContain('Customize → Privacy')
    expect(body).toContain('but it can miss some')
    expect(body).toContain('sent automatically')
    expect(body).not.toContain('Customize → Debug log')
    expect(body).not.toContain('paste it into a GitHub issue')
    expect(body).not.toContain('read it before posting')
    expect(body).toContain('operating system and version, device model, locale, timezone')
    expect(body).not.toContain('no crash-reporting service')
    expect(body).not.toContain('Finpal removes bank-message')
    expect(body).not.toContain('the app version, and the device type')
    for (const section of PRIVACY_SECTIONS) {
      expect(body).toContain(`<h2>${escapeHtml(section.title)}</h2>`)
      for (const paragraph of section.paragraphs) {
        expect(body).toContain(`<p>${escapeHtml(paragraph)}</p>`)
      }
    }
    expect(prerenderBodyHtml('/privacy/')).toBe(body)
  })
})

describe('buildPrerenderedHtml', () => {
  it('produces unique titles per tool in the full shell', () => {
    const titles = TOOL_ORDER.map((id) => {
      const html = buildPrerenderedHtml(MINIMAL_TEMPLATE, TOOL_META[id].path)
      const m = html.match(/<title>([^<]*)<\/title>/)
      return m?.[1]
    })
    expect(new Set(titles).size).toBe(TOOL_ORDER.length)
  })

  it('keeps homepage title on /', () => {
    const html = buildPrerenderedHtml(MINIMAL_TEMPLATE, '/')
    expect(html).toContain(`<title>${SITE_TITLE}</title>`)
    expect(html).toContain('id="root"')
    expect(html).toContain('Tax, salary, and loan calculators for India.')
    expect(html).toContain(
      'Coming soon: An expense tracker for everyday spending, as its own phone app.',
    )
  })

  it('keeps the crawlable article when built from the real shell', () => {
    const html = buildPrerenderedHtml(indexHtml, '/tools/fire')
    expect(html).toContain('class="seo-prerender"')
    expect(html).toContain('FIRE calculator')
    expect(html).toMatch(/html\.js\s+\.seo-prerender/)
    expect(html).toContain("classList.add('js')")
    expect(html).not.toMatch(/<html\b[^>]*\bclass=["'][^"']*\bjs\b/)
  })

  it('builds a public privacy page with its own metadata and static policy', () => {
    const html = buildPrerenderedHtml(indexHtml, '/privacy')
    const seo = routeSeoForPath('/privacy')
    expect(html).toContain('<title>Privacy policy · Finpal</title>')
    expect(html).toContain(`<meta name="description" content="${escapeHtml(seo.description)}" />`)
    expect(html).toContain(`<link rel="canonical" href="${SITE_ORIGIN}/privacy" />`)
    expect(html).toContain(`<meta property="og:url" content="${SITE_ORIGIN}/privacy" />`)
    expect(html).toMatch(/name="robots"[^>]*content="index, follow"/)
    expect(html).toContain(prerenderBodyHtml('/privacy'))
    expect(html).not.toContain('finpal-json-ld')
  })

  it('builds noindex static shells for /settings, /import, and /404', () => {
    for (const p of ['/settings', '/import']) {
      const html = buildPrerenderedHtml(MINIMAL_TEMPLATE, p)
      expect(html).toMatch(/name="robots"[^>]*content="noindex, nofollow"/)
      expect(html).not.toContain('Tax, salary, and loan calculators for India.')
    }
    const notFound = buildNotFoundHtml(MINIMAL_TEMPLATE)
    expect(notFound).toMatch(/name="robots"[^>]*content="noindex, nofollow"/)
    expect(notFound).toContain('<title>Page not found · Finpal</title>')
    expect(notFound).toContain('<h1>Page not found</h1>')
  })
})
