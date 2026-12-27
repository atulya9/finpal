// Relative imports: also loaded from vite.config (no `@/*` alias).
import type { ToolId } from '../tools/registry'
import { ACT_2025_SECTION_MAPPING_GUIDE } from './entries/act-2025-section-mapping'
import { ADVANCE_TAX_GUIDE } from './entries/advance-tax-234b-234c'
import { FIRE_NUMBER_GUIDE } from './entries/fire-number-india'
import { HRA_EDGE_CASES_GUIDE } from './entries/hra-edge-cases'
import { LTCG_GUIDE } from './entries/ltcg-equity-exemption'
import { REBATE_87A_GUIDE } from './entries/rebate-87a-marginal-relief'
import { STEP_UP_SIP_GUIDE } from './entries/step-up-sip-vs-flat-sip'
import type { GuideEntry } from './types'

export const GUIDES: readonly GuideEntry[] = [
  ADVANCE_TAX_GUIDE,
  ACT_2025_SECTION_MAPPING_GUIDE,
  REBATE_87A_GUIDE,
  LTCG_GUIDE,
  HRA_EDGE_CASES_GUIDE,
  STEP_UP_SIP_GUIDE,
  FIRE_NUMBER_GUIDE,
]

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
