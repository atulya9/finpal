// Relative imports: also loaded from vite.config (no `@/*` alias).
import type { ToolId } from '../tools/registry'
import { ACT_2025_SECTION_MAPPING_GUIDE } from './entries/act-2025-section-mapping'
import { ADVANCE_TAX_GUIDE } from './entries/advance-tax-234b-234c'
import type { GuideEntry } from './types'

export const GUIDES: readonly GuideEntry[] = [ADVANCE_TAX_GUIDE, ACT_2025_SECTION_MAPPING_GUIDE]

export const GUIDE_SLUGS: readonly string[] = GUIDES.map((g) => g.slug)

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug)
}

export function getGuideByPath(pathname: string): GuideEntry | undefined {
  const norm = pathname.replace(/\/+$/, '') || '/'
  return GUIDES.find((g) => g.path === norm)
}

export function getGuidesForTool(toolId: ToolId): GuideEntry[] {
  return GUIDES.filter((g) => g.relatedTools.includes(toolId))
}
