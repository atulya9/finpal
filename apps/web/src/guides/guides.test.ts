import { ACT_1961_TO_2025, act2025Label, type Act1961Section } from '@finpal/shared'
import { describe, expect, it } from 'vitest'
import { buildActSectionMappingCsv } from '@/guides/entries/act-2025-section-mapping'
import {
  GUIDES,
  GUIDE_SLUGS,
  getGuideByPath,
  getGuideBySlug,
  getGuidesForTool,
} from '@/guides/registry'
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
    // Example 1: 2L tax paid in March → 15,000 (₹900 + ₹2,700 + ₹4,500 + ₹2,000? Let's check exact sum:
    // Jun shortfall 30,000 * 3% = 900; Sep shortfall 90,000 * 3% = 2,700; Dec shortfall 1,50,000 * 3% = 4,500; Mar shortfall 0 = 0 → total ₹8,100)
    expect(serialized).toContain('₹8,100')
    // Example 2: 20,000 by June misses 12% harbour → 10,000 shortfall × 3% = ₹300
    expect(serialized).toContain('₹300')
    // Example 3: 1,50,000 paid < 90% (1,80,000) → unpaid 50,000 × 3% = ₹1,500 234B + ₹500 Mar 234C = ₹2,000
    expect(serialized).toContain('₹1,500')
    expect(serialized).toContain('₹2,000')
  })
})
