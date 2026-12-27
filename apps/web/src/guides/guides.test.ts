import { ACT_1961_TO_2025, act2025Label, type Act1961Section } from '@finpal/shared'
import { describe, expect, it } from 'vitest'
import { computeAdvanceTax } from '@/advance-tax'
import { buildActSectionMappingCsv } from '@/guides/entries/act-2025-section-mapping'
import { GUIDE_META } from '@/guides/meta'
import {
  GUIDES,
  GUIDE_SLUGS,
  getGuideByPath,
  getGuideBySlug,
  getGuidesForTool,
} from '@/guides/registry'
import { formatInr } from '@/lib/format'
import { TOOL_IDS } from '@/tools/registry'

describe('guides registry (#181)', () => {
  it('registers all 7 guides with unique slugs, paths, titles, and SEO metadata', () => {
    expect(GUIDES).toHaveLength(7)
    expect(new Set(GUIDE_SLUGS).size).toBe(GUIDES.length)
    expect(new Set(GUIDES.map((g) => g.path)).size).toBe(GUIDES.length)
    expect(new Set(GUIDES.map((g) => g.seoTitle)).size).toBe(GUIDES.length)
    expect(new Set(GUIDES.map((g) => g.seoDescription)).size).toBe(GUIDES.length)

    for (const guide of GUIDES) {
      expect(guide.path).toBe(`/guides/${guide.slug}`)
      expect(getGuideBySlug(guide.slug)).toBe(guide)
      expect(getGuideByPath(guide.path)).toBe(guide)
      expect(getGuideByPath(`${guide.path}/`)).toBe(guide)
      expect(guide.intro.length).toBeGreaterThanOrEqual(2)
      expect(guide.sections.length).toBeGreaterThanOrEqual(2)
      expect(guide.sources.length).toBeGreaterThanOrEqual(1)
      for (const toolId of guide.relatedTools) {
        expect(TOOL_IDS).toContain(toolId)
      }
      for (const relSlug of guide.relatedGuides) {
        expect(getGuideBySlug(relSlug)).toBeDefined()
      }
    }
  })

  it('links advance-tax tool to the 234B/234C guide', () => {
    const guides = getGuidesForTool('advance-tax')
    expect(guides.some((g) => g.slug === 'advance-tax-234b-234c-worked-examples')).toBe(true)
  })

  it('keeps lightweight GUIDE_META in exact parity with GUIDES', () => {
    expect(GUIDE_META).toHaveLength(GUIDES.length)
    for (let i = 0; i < GUIDES.length; i++) {
      const full = GUIDES[i]
      const meta = GUIDE_META[i]
      expect(meta).toEqual({
        slug: full.slug,
        path: full.path,
        title: full.title,
        shortTitle: full.shortTitle,
        description: full.description,
        seoTitle: full.seoTitle,
        seoDescription: full.seoDescription,
        category: full.category,
        publishedAt: full.publishedAt,
        updatedAt: full.updatedAt,
        readingMinutes: full.readingMinutes,
        relatedTools: full.relatedTools,
        relatedGuides: full.relatedGuides,
      })
    }
  })
})

describe('Act 2025 section mapping guide', () => {
  it('covers every entry in ACT_1961_TO_2025 in its tables and CSV export', () => {
    const guide = getGuideBySlug('income-tax-act-2025-section-mapping')
    expect(guide).toBeDefined()
    const tableText = guide!.sections
      .flatMap((s) => s.blocks)
      .filter((b) => b.type === 'table')
      .flatMap((b) => b.rows.flat())
      .join('\n')

    for (const oldSec of Object.keys(ACT_1961_TO_2025) as Act1961Section[]) {
      expect(tableText).toContain(`§${oldSec}`)
      expect(tableText).toContain(act2025Label(oldSec))
    }

    const csv = buildActSectionMappingCsv()
    expect(csv.startsWith('1961 Act / 1962 Rules,2025 Act / 2026 Rules,Topic\n')).toBe(true)
    for (const oldSec of Object.keys(ACT_1961_TO_2025) as Act1961Section[]) {
      expect(csv).toContain(`§${oldSec}`)
      expect(csv).toContain(act2025Label(oldSec))
    }
  })
})

describe('234B / 234C advance tax guide', () => {
  it('uses engine-computed rupee numbers in worked examples', () => {
    const guide = getGuideBySlug('advance-tax-234b-234c-worked-examples')
    expect(guide).toBeDefined()
    const serialized = JSON.stringify(guide)

    const lateMarch = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 200_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 0,
      paidBySeptember: 0,
      paidByDecember: 0,
      paidByMarch: 200_000,
    })
    expect(lateMarch.interest234C).toBe(8_100)
    expect(serialized).toContain(formatInr(lateMarch.interest234C))

    const missedQ1Harbour = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 200_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 20_000,
      paidBySeptember: 72_000,
      paidByDecember: 150_000,
      paidByMarch: 200_000,
    })
    expect(missedQ1Harbour.instalments[0].interest234C).toBe(300)
    expect(serialized).toContain(formatInr(missedQ1Harbour.instalments[0].interest234C))

    const shortfall234B = computeAdvanceTax({
      financialYear: '2026-27',
      estimatedTotalTax: 200_000,
      tdsTcsCredit: 0,
      otherTaxCredit: 0,
      paidByJune: 30_000,
      paidBySeptember: 90_000,
      paidByDecember: 150_000,
      paidByMarch: 150_000,
    })
    expect(shortfall234B.interest234B).toBe(1_500)
    expect(shortfall234B.totalInterest).toBe(2_000)
    expect(serialized).toContain(formatInr(shortfall234B.interest234B))
    expect(serialized).toContain(formatInr(shortfall234B.totalInterest))
  })
})
