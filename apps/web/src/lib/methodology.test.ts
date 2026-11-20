import { describe, expect, it } from 'vitest'
import { buildLlmsFullTxt, buildLlmsTxt } from '@/lib/agent-files'
import {
  METHODOLOGY_PATH,
  METHODOLOGY_SECTIONS,
  RESULT_DISCLAIMER,
  RULE_CHANGELOG,
  WHO_BUILDS_FINPAL,
} from '@/lib/methodology'
import { prerenderBodyHtml } from '@/lib/prerender'
import { routeSeoForPath } from '@/lib/seo-route'
import { buildSitemapXml } from '@/lib/sitemap'
import { SITE_ORIGIN } from '@/lib/site'
import { TOOL_META, TOOL_ORDER } from '@/tools/registry'

const RESULT_COMPONENTS = import.meta.glob(
  ['/src/pages/tools/*Page.tsx', '/src/components/*/*Results.tsx'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

describe('/methodology (#253)', () => {
  it('is public, indexable, and in the sitemap and llms files', () => {
    const seo = routeSeoForPath('/methodology/')
    expect(seo.path).toBe(METHODOLOGY_PATH)
    expect(seo.noindex).toBe(false)
    expect(seo.canonicalUrl).toBe(`${SITE_ORIGIN}/methodology`)
    expect(buildSitemapXml()).toContain(`<loc>${SITE_ORIGIN}/methodology</loc>`)
    expect(buildLlmsTxt()).toContain(`${SITE_ORIGIN}/methodology`)
    expect(buildLlmsFullTxt()).toContain(`${SITE_ORIGIN}/methodology`)
  })

  it('prerenders assumptions, testing, sources, creator, and changelog without JS', () => {
    const body = prerenderBodyHtml('/methodology')
    expect(body).toContain('How Finpal estimates')
    for (const section of METHODOLOGY_SECTIONS) expect(body).toContain(section.title)
    expect(body).toContain('What is out of scope')
    expect(body).toContain('How the engines are tested')
    expect(body).toContain('Primary rule sources')
    expect(body).toContain('Who builds Finpal')
    expect(body).toContain('Atulya Tibrewal')
    expect(body).toContain('Rule-change changelog')
    expect(body).toContain('id="assumptions"')
    expect(body).toContain('id="changelog"')
    expect(body).toContain(RULE_CHANGELOG[0].date)
    expect(body).toContain('Found a mistake?')
  })

  it('populates the "who builds Finpal" trust section and changelog (#181)', () => {
    expect(WHO_BUILDS_FINPAL).not.toBeNull()
    expect(WHO_BUILDS_FINPAL?.paragraphs?.join(' ')).toContain('Atulya Tibrewal')
    expect(WHO_BUILDS_FINPAL?.links?.some((l) => l.href.includes('github.com/atulya9'))).toBe(true)
    expect(RULE_CHANGELOG.length).toBeGreaterThanOrEqual(3)
  })
})

describe('result disclaimers (#253)', () => {
  it('every tool has an "Estimate, not … advice" line; tax tools say tax advice', () => {
    for (const id of TOOL_ORDER)
      expect(RESULT_DISCLAIMER[id]).toMatch(/^Estimate, not \w+ advice\.$/)
    for (const id of ['income-tax', 'take-home', 'hra', 'capital-gains', 'advance-tax'] as const) {
      expect(RESULT_DISCLAIMER[id]).toBe('Estimate, not tax advice.')
    }
  })

  it('every tool page renders a result with the disclaimer', () => {
    for (const id of TOOL_ORDER) {
      const page = Object.entries(RESULT_COMPONENTS).filter(
        ([, text]) =>
          text.includes(`toolId="${id}"`) &&
          (text.includes('<ResultHero') || text.includes('<ResultDisclaimer')),
      )
      expect(
        page.length,
        `${TOOL_META[id].name}: no ResultHero / ResultDisclaimer`,
      ).toBeGreaterThan(0)
    }
  })

  it('tool explainers link to /methodology in the prerendered page too', () => {
    for (const id of TOOL_ORDER) {
      expect(prerenderBodyHtml(TOOL_META[id].path)).toContain(`href="${METHODOLOGY_PATH}"`)
    }
  })
})
