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
import { marginalReliefAmount } from '../salary/compute'
import { SALARY_LEVELS } from '../salary/levels'
import {
  getAllSalaryEntries,
  getSalaryByPath,
  getSalaryBySlug,
  type SalaryEntry,
} from '../salary/registry'
import { getToolContent } from '../tools/content'
import { TOOL_META, TOOL_ORDER, getToolMetaByPath, type ToolId } from '../tools/registry'
import { formatInr } from './format'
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
  <h2>Tax by salary (tax year 2026–27)</h2>
  <p><a href="/salary">Income tax by salary (₹5 lakh – ₹1 crore)</a> — computed old vs new regime comparison and break-even deduction thresholds across ${SALARY_LEVELS.length} salary levels.</p>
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
  return `<section id="${escapeAttr(section.id)}"><h2>${escapeHtml(section.title)}</h2>${paragraphs}${bullets}${links}</section>`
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
  <section id="changelog"><h2>Rule-change changelog</h2>${changelogHtml}</section>
  <section id="report"><h2>Found a mistake?</h2>
  <p>${escapeHtml(METHODOLOGY_REPORT_TEXT)} <a href="${escapeAttr(METHODOLOGY_REPORT_URL)}">Open an issue</a></p></section>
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

function renderSalaryIndexBody(): string {
  const entries = getAllSalaryEntries()
  const rows = entries
    .map(
      (entry) =>
        `<tr><td><a href="${escapeAttr(entry.level.path)}">${escapeHtml(entry.level.label)}</a></td><td>${escapeHtml(formatInr(entry.newRegime.totalTax))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.totalTax))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.totalTax))}</td><td>${escapeHtml(formatInr(entry.breakEvenExtraDeductions))}</td></tr>`,
    )
    .join('')

  return `
<article class="seo-prerender">
  <p><a href="/">Home</a></p>
  <h1>Income tax by salary (tax year 2026–27)</h1>
  <p>Computed old vs new regime comparison and break-even deduction thresholds across ${entries.length} Indian salary levels, from ₹5 lakh to ₹1 crore.</p>
  <table>
    <thead><tr><th>Gross salary</th><th>New regime tax</th><th>Old (no extra ded.)</th><th>Old (₹2.25L ded.)</th><th>Break-even extra ded.</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p><a href="/tools/income-tax">Open custom income tax calculator</a> · <a href="${METHODOLOGY_PATH}">How Finpal estimates</a></p>
</article>`.trim()
}

function renderSalarySlabTableHtml(
  title: string,
  entry: SalaryEntry,
  regime: 'new' | 'old',
): string {
  const result = regime === 'new' ? entry.newRegime : entry.oldRegimeNoDeductions
  const rows = result.slabBreakdown
    .map((r) => {
      const range =
        r.to == null ? `Above ${formatInr(r.from)}` : `${formatInr(r.from)} – ${formatInr(r.to)}`
      return `<tr><td>${escapeHtml(range)}</td><td>${Math.round(r.rate * 100)}%</td><td>${escapeHtml(formatInr(r.taxInSlab))}</td></tr>`
    })
    .join('')
  return `<table><caption>${escapeHtml(title)}</caption><thead><tr><th>Slab</th><th>Rate</th><th>Tax</th></tr></thead><tbody>${rows}</tbody></table>`
}

function renderSalaryDetailBody(entry: SalaryEntry): string {
  const prev = entry.prevSlug ? getSalaryBySlug(entry.prevSlug) : undefined
  const next = entry.nextSlug ? getSalaryBySlug(entry.nextSlug) : undefined
  const newMarginalRelief = marginalReliefAmount(entry.newRegime)
  const oldNoDedMarginalRelief = marginalReliefAmount(entry.oldRegimeNoDeductions)
  const oldCommonMarginalRelief = marginalReliefAmount(entry.oldRegimeCommonDeductions)
  const showMarginalReliefRow =
    newMarginalRelief > 0 || oldNoDedMarginalRelief > 0 || oldCommonMarginalRelief > 0
  const marginalReliefHtml = showMarginalReliefRow
    ? `\n      <tr><td>§87A marginal relief</td><td>${escapeHtml(formatInr(newMarginalRelief))}</td><td>${escapeHtml(formatInr(oldNoDedMarginalRelief))}</td><td>${escapeHtml(formatInr(oldCommonMarginalRelief))}</td></tr>`
    : ''
  const faqHtml = entry.faqs
    .map(
      (faq) =>
        `<details><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
    )
    .join('')
  const guidesHtml = listHtml(
    entry.relatedGuides
      .map((slug) => {
        const g = GUIDES.find((item) => item.slug === slug)
        return g ? `<a href="${escapeAttr(g.path)}">${escapeHtml(g.shortTitle)}</a>` : ''
      })
      .filter(Boolean),
  )

  return `
<article class="seo-prerender">
  <p><a href="/salary">All salary levels</a></p>
  <h1>${escapeHtml(entry.title)}</h1>
  <p>${escapeHtml(entry.description)}</p>
  <p><a href="/tools/income-tax?salary=${entry.level.salaryRupees}">Customise with your deductions in the income tax calculator</a></p>
  <table>
    <thead><tr><th>Line item</th><th>New regime (§115BAC, now s.202)</th><th>Old (no extra ded.)</th><th>Old (₹2.25L ded.)</th></tr></thead>
    <tbody>
      <tr><td>Gross salary</td><td>${escapeHtml(formatInr(entry.level.salaryRupees))}</td><td>${escapeHtml(formatInr(entry.level.salaryRupees))}</td><td>${escapeHtml(formatInr(entry.level.salaryRupees))}</td></tr>
      <tr><td>Standard deduction</td><td>${escapeHtml(formatInr(entry.newRegime.standardDeductionApplied))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.standardDeductionApplied))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.standardDeductionApplied))}</td></tr>
      <tr><td>Chapter VIII deductions</td><td>₹0</td><td>₹0</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.chapterViaApplied))}</td></tr>
      <tr><td>Taxable income</td><td>${escapeHtml(formatInr(entry.newRegime.ordinaryTaxableIncome))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.ordinaryTaxableIncome))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.ordinaryTaxableIncome))}</td></tr>
      <tr><td>Slab tax</td><td>${escapeHtml(formatInr(entry.newRegime.taxBeforeRebate))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.taxBeforeRebate))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.taxBeforeRebate))}</td></tr>
      <tr><td>§87A rebate (now s.156)</td><td>${escapeHtml(formatInr(entry.newRegime.rebate87A))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.rebate87A))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.rebate87A))}</td></tr>${marginalReliefHtml}
      <tr><td>Surcharge</td><td>${escapeHtml(formatInr(entry.newRegime.surcharge))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.surcharge))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.surcharge))}</td></tr>
      <tr><td>4% Cess</td><td>${escapeHtml(formatInr(entry.newRegime.cess))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.cess))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.cess))}</td></tr>
      <tr><td>Total income tax</td><td>${escapeHtml(formatInr(entry.newRegime.totalTax))}</td><td>${escapeHtml(formatInr(entry.oldRegimeNoDeductions.totalTax))}</td><td>${escapeHtml(formatInr(entry.oldRegimeCommonDeductions.totalTax))}</td></tr>
    </tbody>
  </table>
  <h2>Key takeaways at ${escapeHtml(entry.level.label)}</h2>
  ${entry.bandInsights.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n  ')}
  <h2>Slab-by-slab tax breakdown</h2>
  ${renderSalarySlabTableHtml('New regime slabs', entry, 'new')}
  ${renderSalarySlabTableHtml('Old regime slabs (no extra deductions)', entry, 'old')}
  <h2>Frequently asked questions</h2>
  ${faqHtml}
  <p>${prev ? `<a href="${escapeAttr(prev.level.path)}">${escapeHtml(prev.level.label)}</a>` : ''}${prev && next ? ' · ' : ''}${next ? `<a href="${escapeAttr(next.level.path)}">${escapeHtml(next.level.label)}</a>` : ''}</p>
  <h2>Related guides</h2>
  ${guidesHtml}
  <p><small>Estimate, not tax advice. <a href="${METHODOLOGY_PATH}">How Finpal estimates</a></small></p>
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
    <li><a href="/salary">Tax by salary</a></li>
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
  if (pathNorm === '/salary') return renderSalaryIndexBody()
  if (pathNorm === '/privacy') return renderPrivacyBody()
  if (pathNorm === METHODOLOGY_PATH) return renderMethodologyBody()
  if (pathNorm === '/settings') return renderSettingsBody()
  if (pathNorm === '/import') return renderImportBody()
  if (pathNorm === '/404') return renderNotFoundBody()
  const tool = getToolMetaByPath(pathNorm)
  if (tool) return renderToolBody(tool.id)
  const guide = getGuideByPath(pathNorm)
  if (guide) return renderGuideBody(guide)
  const salary = getSalaryByPath(pathNorm)
  if (salary) return renderSalaryDetailBody(salary)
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
