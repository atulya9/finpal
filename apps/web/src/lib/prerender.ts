/**
 * Build-time prerender helpers: inject unique head tags + crawlable body into
 * the SPA shell (Phase D). Pure — filesystem write lives in vite.config.
 *
 * Calculators still run client-side; React replaces #root on mount.
 * Users never see the snapshot: index.html adds `js` on <html> before paint
 * and hides `.seo-prerender`. Crawlers that skip JS still get the article.
 */

// Relative imports: also loaded from vite.config (no `@/*` alias).
import { GUIDES, getGuideByPath, getGuidesForTool } from '../guides/registry'
import { GUIDE_CATEGORY_LABELS, type GuideBlock, type GuideEntry } from '../guides/types'
import { getToolContent } from '../tools/content'
import { TOOL_META, TOOL_ORDER, getToolMetaByPath, type ToolId } from '../tools/registry'
import { routeSeoForPath, type RouteSeo } from './seo-route'
import { publicSitemapPaths } from './sitemap'
import {
  METHODOLOGY_INTRO,
  METHODOLOGY_PATH,
  METHODOLOGY_REPORT_TEXT,
  METHODOLOGY_REPORT_URL,
  METHODOLOGY_SECTIONS,
  METHODOLOGY_UPDATED,
  RULE_CHANGELOG,
  WHO_BUILDS_FINPAL,
  type MethodologySection,
} from './methodology'
import {
  PRIVACY_CONTACT_URL,
  PRIVACY_EFFECTIVE_DATE,
  PRIVACY_INTRO,
  PRIVACY_SECTIONS,
} from './privacy-policy'

/** Public routes written as static HTML under dist/ (same set as sitemap). */
export function publicPrerenderPaths(): string[] {
  return publicSitemapPaths()
}

/** Private utility routes that need static HTML shells (with noindex) under 404-page mode. */
export const NOINDEX_PRERENDER_PATHS = ['/settings', '/import'] as const

/** All routes written as static HTML under dist/ (public + noindex utility shells). */
export function allPrerenderPaths(): string[] {
  return [...publicPrerenderPaths(), ...NOINDEX_PRERENDER_PATHS]
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, '&#39;')
}

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Replace a single `<meta name="…">` tag.
 * Use `[^>]` so the match cannot span multiple tags.
 */
export function replaceMetaByName(html: string, name: string, content: string): string {
  const re = new RegExp(`<meta\\b[^>]*\\bname=["']${escapeRegExp(name)}["'][^>]*>`, 'i')
  const tag = `<meta name="${name}" content="${escapeAttr(content)}" />`
  if (re.test(html)) return html.replace(re, tag)
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`)
}

/** Replace a single `<meta property="…">` tag. */
export function replaceMetaByProperty(html: string, property: string, content: string): string {
  const re = new RegExp(`<meta\\b[^>]*\\bproperty=["']${escapeRegExp(property)}["'][^>]*>`, 'i')
  const tag = `<meta property="${property}" content="${escapeAttr(content)}" />`
  if (re.test(html)) return html.replace(re, tag)
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`)
}

export function applySeoToHead(html: string, seo: RouteSeo): string {
  let out = html

  out = out.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(seo.title)}</title>`)
  out = replaceMetaByName(out, 'description', seo.description)
  out = replaceMetaByName(out, 'robots', seo.noindex ? 'noindex, nofollow' : 'index, follow')

  const canonical = `<link rel="canonical" href="${escapeAttr(seo.canonicalUrl)}" />`
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(out)) {
    out = out.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, canonical)
  } else {
    out = out.replace(/<\/head>/i, `    ${canonical}\n  </head>`)
  }

  out = replaceMetaByProperty(out, 'og:url', seo.canonicalUrl)
  out = replaceMetaByProperty(out, 'og:title', seo.title)
  out = replaceMetaByProperty(out, 'og:description', seo.description)
  out = replaceMetaByName(out, 'twitter:title', seo.title)
  out = replaceMetaByName(out, 'twitter:description', seo.description)

  out = out.replace(
    /<script type="application\/ld\+json" id="finpal-json-ld">[\s\S]*?<\/script>\s*/i,
    '',
  )
  if (seo.jsonLd) {
    const script = `<script type="application/ld+json" id="finpal-json-ld">${safeJsonLd(seo.jsonLd)}</script>`
    out = out.replace(/<\/head>/i, `    ${script}\n  </head>`)
  }

  return out
}

function listHtml(items: string[]): string {
  return `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
}

function renderToolBody(toolId: ToolId): string {
  const meta = TOOL_META[toolId]
  const content = getToolContent(toolId)
  const relatedGuides = getGuidesForTool(toolId)
  const faqHtml = content.faqs
    .map(
      (faq) =>
        `<details><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
    )
    .join('')
  const sourcesHtml = listHtml(
    content.sources.map((src) => `<a href="${escapeAttr(src.url)}">${escapeHtml(src.label)}</a>`),
  )
  const relatedGuidesHtml =
    relatedGuides.length > 0
      ? `<h3>Related guides</h3>\n  ${listHtml(
          relatedGuides.map(
            (g) => `<a href="${escapeAttr(g.path)}">${escapeHtml(g.shortTitle)}</a>`,
          ),
        )}`
      : ''

  return `
<article class="seo-prerender">
  <p><a href="/tools">All tools</a></p>
  <h1>${escapeHtml(meta.name)}</h1>
  <p>${escapeHtml(meta.description)}</p>
  <p><strong>Interactive calculator loads in your browser.</strong> Inputs stay on this device.</p>
  <h2>${escapeHtml(content.aboutTitle)}</h2>
  ${content.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n  ')}
  <h3>What it covers</h3>
  ${listHtml(content.covers.map(escapeHtml))}
  <h3>What it does not</h3>
  ${listHtml(content.doesNotCover.map(escapeHtml))}
  <h2>Frequently asked questions</h2>
  ${faqHtml}
  ${relatedGuidesHtml}
  <p>Rules last reviewed: ${escapeHtml(content.rulesLastReviewed)} · <a href="${METHODOLOGY_PATH}#changelog">Rule-change log</a></p>
  <h3>Primary sources</h3>
  ${sourcesHtml}
  <p><small>${escapeHtml(content.disclaimer)} <a href="${METHODOLOGY_PATH}">Assumptions and limits</a></small></p>
</article>`.trim()
}

function renderHomeBody(): string {
  const tools = TOOL_ORDER.map((id) => {
    const t = TOOL_META[id]
    return `<a href="${escapeAttr(t.path)}">${escapeHtml(t.name)}</a> — ${escapeHtml(t.description)}`
  })
  const guides = GUIDES.map(
    (g) =>
      `<a href="${escapeAttr(g.path)}">${escapeHtml(g.shortTitle)}</a> — ${escapeHtml(g.description)}`,
  )
  return `
<article class="seo-prerender">
  <h1>Tax, salary, and loan calculators for India.</h1>
  <p>A private sketch of tax, pay, a loan, or savings goals. All data stays on device.</p>
  <p>Coming soon: An expense tracker for everyday spending, as its own phone app.</p>
  <h2>The calculators</h2>
  ${listHtml(tools)}
  <h2>Guides &amp; references</h2>
  ${listHtml(guides)}
  <p>Estimates only. Not tax, legal, or lending advice. <a href="${METHODOLOGY_PATH}">Assumptions and limits</a></p>
</article>`.trim()
}

function renderToolsIndexBody(): string {
  const tools = TOOL_ORDER.map((id) => {
    const t = TOOL_META[id]
    return `<a href="${escapeAttr(t.path)}">${escapeHtml(t.name)}</a> — ${escapeHtml(t.description)}`
  })
  return `
<article class="seo-prerender">
  <h1>All finance tools</h1>
  <p>On-device Indian finance calculators for tax, salary, investments, and compliance. Tax year 2026–27 sketches — not professional advice.</p>
  ${listHtml(tools)}
</article>`.trim()
}

function renderPrivacyBody(): string {
  const sectionsHtml = PRIVACY_SECTIONS.map((section) => {
    const paragraphs = section.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')
    return `<section><h2>${escapeHtml(section.title)}</h2>${paragraphs}</section>`
  }).join('\n  ')

  return `
<article class="seo-prerender">
  <p><a href="/">All tools</a></p>
  <h1>Privacy policy</h1>
  <p>Effective date: ${escapeHtml(PRIVACY_EFFECTIVE_DATE)}</p>
  <p>${escapeHtml(PRIVACY_INTRO)}</p>
  ${sectionsHtml}
  <h2>Contact</h2>
  <p>For privacy questions, open an issue on <a href="${escapeAttr(PRIVACY_CONTACT_URL)}">Finpal’s GitHub repository</a>. Issues are public; do not include bank texts or other private financial details.</p>
</article>`.trim()
}

function methodologySectionHtml(section: MethodologySection): string {
  const paragraphs = (section.paragraphs ?? []).map((p) => `<p>${escapeHtml(p)}</p>`).join('')
  const bullets = section.bullets ? listHtml(section.bullets.map(escapeHtml)) : ''
  const links = section.links?.length
    ? listHtml(
        section.links.map((l) => `<a href="${escapeAttr(l.href)}">${escapeHtml(l.label)}</a>`),
      )
    : ''
  return `<section><h2>${escapeHtml(section.title)}</h2>${paragraphs}${bullets}${links}</section>`
}

function renderMethodologyBody(): string {
  const sections = [...METHODOLOGY_SECTIONS, ...(WHO_BUILDS_FINPAL ? [WHO_BUILDS_FINPAL] : [])]
  const changelogHtml = listHtml(
    RULE_CHANGELOG.map((entry) => `${escapeHtml(entry.date)} — ${escapeHtml(entry.summary)}`),
  )
  return `
<article class="seo-prerender">
  <p><a href="/tools">All tools</a></p>
  <h1>How Finpal estimates</h1>
  <p>Last updated: ${escapeHtml(METHODOLOGY_UPDATED)}</p>
  <p>${escapeHtml(METHODOLOGY_INTRO)}</p>
  ${sections.map(methodologySectionHtml).join('\n  ')}
  <section><h2>Rule-change changelog</h2>${changelogHtml}</section>
  <h2>Found a mistake?</h2>
  <p>${escapeHtml(METHODOLOGY_REPORT_TEXT)} <a href="${escapeAttr(METHODOLOGY_REPORT_URL)}">Open an issue</a></p>
</article>`.trim()
}

function renderSettingsBody(): string {
  return `
<article class="seo-prerender">
  <p><a href="/">Home</a></p>
  <h1>Settings</h1>
  <p>Manage appearance and on-device data. Everything stays in this browser.</p>
</article>`.trim()
}

function renderImportBody(): string {
  return `
<article class="seo-prerender">
  <p><a href="/">Home</a></p>
  <h1>Import from the app</h1>
  <p>Bring tax totals from the Finpal mobile app into this browser from a file you export. Nothing is uploaded.</p>
</article>`.trim()
}

function guideBlockHtml(block: GuideBlock): string {
  switch (block.type) {
    case 'p':
      return `<p>${escapeHtml(block.text)}</p>`
    case 'ul':
      return listHtml(block.items.map(escapeHtml))
    case 'ol':
      return `<ol>${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`
    case 'callout':
      return `<aside><h3>${escapeHtml(block.title)}</h3><p>${escapeHtml(block.text)}</p></aside>`
    case 'table': {
      const caption = block.caption ? `<caption>${escapeHtml(block.caption)}</caption>` : ''
      const head = `<thead><tr>${block.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`
      const body = `<tbody>${block.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`
      return `<table>${caption}${head}${body}</table>`
    }
  }
}

function renderGuidesIndexBody(): string {
  const items = GUIDES.map(
    (g) =>
      `<a href="${escapeAttr(g.path)}">${escapeHtml(g.title)}</a> (${escapeHtml(GUIDE_CATEGORY_LABELS[g.category])}) — ${escapeHtml(g.description)}`,
  )
  return `
<article class="seo-prerender">
  <p><a href="/">Home</a></p>
  <h1>Guides &amp; references</h1>
  <p>Worked examples and statutory references for tax year 2026–27 under the Income-tax Act, 2025.</p>
  ${listHtml(items)}
  <p><small><a href="${METHODOLOGY_PATH}">How Finpal estimates</a></small></p>
</article>`.trim()
}

function renderGuideBody(guide: GuideEntry): string {
  const sectionsHtml = guide.sections
    .map(
      (s) =>
        `<section id="${escapeAttr(s.id)}"><h2>${escapeHtml(s.heading)}</h2>${s.blocks
          .map(guideBlockHtml)
          .join('\n  ')}</section>`,
    )
    .join('\n  ')
  const faqHtml = guide.faqs
    .map(
      (faq) =>
        `<details><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
    )
    .join('')
  const toolsHtml = listHtml(
    guide.relatedTools.map((id) => {
      const t = TOOL_META[id]
      return `<a href="${escapeAttr(t.path)}">${escapeHtml(t.name)}</a>`
    }),
  )
  const sourcesHtml = listHtml(
    guide.sources.map((s) => `<a href="${escapeAttr(s.url)}">${escapeHtml(s.label)}</a>`),
  )

  return `
<article class="seo-prerender">
  <p><a href="/guides">All guides</a></p>
  <p>${escapeHtml(GUIDE_CATEGORY_LABELS[guide.category])} · Updated ${escapeHtml(guide.updatedAt)} · ${guide.readingMinutes} min read</p>
  <h1>${escapeHtml(guide.title)}</h1>
  <p>${escapeHtml(guide.description)}</p>
  ${guide.intro.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n  ')}
  ${sectionsHtml}
  ${guide.faqs.length > 0 ? `<h2>Frequently asked questions</h2>\n  ${faqHtml}` : ''}
  <h2>Calculators</h2>
  ${toolsHtml}
  <h2>Primary sources</h2>
  ${sourcesHtml}
  <p><small>${escapeHtml(guide.disclaimer)} <a href="${METHODOLOGY_PATH}">How Finpal estimates</a></small></p>
</article>`.trim()
}

function renderNotFoundBody(): string {
  return `
<article class="seo-prerender">
  <h1>Page not found</h1>
  <p>That URL does not exist on Finpal.</p>
  <ul>
    <li><a href="/">Home</a></li>
    <li><a href="/tools">All calculators</a></li>
    <li><a href="/guides">Guides</a></li>
    <li><a href="${METHODOLOGY_PATH}">How Finpal estimates</a></li>
  </ul>
</article>`.trim()
}

/** Static HTML placed inside #root for crawlers (replaced when React mounts). */
export function prerenderBodyHtml(pathname: string): string {
  const pathNorm = pathname.replace(/\/+$/, '') || '/'
  if (pathNorm === '/') return renderHomeBody()
  if (pathNorm === '/tools') return renderToolsIndexBody()
  if (pathNorm === '/guides') return renderGuidesIndexBody()
  if (pathNorm === '/privacy') return renderPrivacyBody()
  if (pathNorm === METHODOLOGY_PATH) return renderMethodologyBody()
  if (pathNorm === '/settings') return renderSettingsBody()
  if (pathNorm === '/import') return renderImportBody()
  if (pathNorm === '/404') return renderNotFoundBody()
  const tool = getToolMetaByPath(pathNorm)
  if (tool) return renderToolBody(tool.id)
  const guide = getGuideByPath(pathNorm)
  if (guide) return renderGuideBody(guide)
  return renderNotFoundBody()
}

export function applyBodyPrerender(html: string, pathname: string): string {
  const body = prerenderBodyHtml(pathname)
  if (/<div id="root"><\/div>/.test(html)) {
    return html.replace('<div id="root"></div>', `<div id="root">${body}</div>`)
  }
  return html.replace(/<div id="root">[\s\S]*?<\/div>/, `<div id="root">${body}</div>`)
}

/** Full SPA shell with route-specific head + crawlable body. */
export function buildPrerenderedHtml(templateHtml: string, pathname: string): string {
  const seo = routeSeoForPath(pathname)
  return applyBodyPrerender(applySeoToHead(templateHtml, seo), pathname)
}

/** Static 404.html shell with noindex metadata. */
export function buildNotFoundHtml(templateHtml: string): string {
  return buildPrerenderedHtml(templateHtml, '/404')
}
