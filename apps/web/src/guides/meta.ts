// Relative imports: also loaded from vite.config (no `@/*` alias).
// Keep pure metadata here (no guide bodies, no engines, no @finpal/shared) so client SEO stays tiny.
import type { ToolId } from '../tools/registry'
import type { GuideCategory } from './types'

export type GuideMeta = {
  slug: string
  path: string
  title: string
  shortTitle: string
  description: string
  seoTitle: string
  seoDescription: string
  category: GuideCategory
  publishedAt: string
  updatedAt: string
  readingMinutes: number
  relatedTools: ToolId[]
  relatedGuides: string[]
}

export const ADVANCE_TAX_META: GuideMeta = {
  slug: 'advance-tax-234b-234c-worked-examples',
  path: '/guides/advance-tax-234b-234c-worked-examples',
  title: 'Advance tax schedule & §234B / §234C worked examples',
  shortTitle: 'Advance tax & §234B / §234C examples',
  description:
    'Quarterly due dates (15% · 45% · 75% · 100%), the 12% / 36% safe harbours, and worked rupee calculations for §234B (now s.424) and §234C (now s.425) in tax year 2026–27.',
  seoTitle: 'Advance tax 234B and 234C worked examples (FY 2026–27) · Finpal',
  seoDescription:
    'Step-by-step worked examples for Indian advance tax instalments (15%, 45%, 75%, 100%), 12%/36% safe harbours, and 234B / 234C interest for FY 2026–27.',
  category: 'compliance',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 6,
  relatedTools: ['advance-tax', 'income-tax', 'capital-gains'],
  relatedGuides: ['ltcg-12-5-percent-exemption', 'income-tax-act-2025-section-mapping'],
}

export const ACT_2025_SECTION_MAPPING_META: GuideMeta = {
  slug: 'income-tax-act-2025-section-mapping',
  path: '/guides/income-tax-act-2025-section-mapping',
  title: 'Income-tax Act, 1961 to 2025 section mapping',
  shortTitle: 'Act 1961 → 2025 section mapping',
  description:
    'Verified side-by-side reference mapping familiar 1961 sections (§80C, §87A, §115BAC, §10(13A), §234B/C) to the Income-tax Act, 2025 and Rules 2026 for tax year 2026–27.',
  seoTitle: 'Income-tax Act 1961 to 2025 section mapping (FY 2026–27) · Finpal',
  seoDescription:
    'Verified lookup table mapping old Income-tax Act 1961 sections (80C, 80D, 87A, 115BAC, 10(13A), 112A, 234B, 234C) to the Income-tax Act, 2025 for FY 2026–27.',
  category: 'reference',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['income-tax', 'hra', 'capital-gains', 'advance-tax', 'take-home'],
  relatedGuides: ['87a-rebate-marginal-relief', 'advance-tax-234b-234c-worked-examples'],
}

export const REBATE_87A_META: GuideMeta = {
  slug: '87a-rebate-marginal-relief',
  path: '/guides/87a-rebate-marginal-relief',
  title: '§87A rebate and marginal relief above ₹12 lakh',
  shortTitle: '§87A rebate & marginal relief',
  description:
    'How the ₹12 lakh taxable income rebate (₹12.75 lakh salaried) works under §87A (now s.156), where marginal relief smooths the cliff, and why special-rate capital gains behave differently.',
  seoTitle: 'Section 87A rebate & marginal relief (FY 2026–27) · Finpal',
  seoDescription:
    'Worked new-regime table for the ₹12 lakh Section 87A (s.156) rebate, ₹12.75 lakh salaried zero-tax threshold, and marginal relief up to ₹13.45 lakh for FY 2026–27.',
  category: 'tax',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['income-tax', 'take-home', 'capital-gains'],
  relatedGuides: ['income-tax-act-2025-section-mapping', 'ltcg-12-5-percent-exemption'],
}

export const LTCG_META: GuideMeta = {
  slug: 'ltcg-12-5-percent-exemption',
  path: '/guides/ltcg-12-5-percent-exemption',
  title: 'LTCG 12.5%, ₹1.25 lakh exemption & capital loss set-off',
  shortTitle: 'LTCG 12.5% & ₹1.25L exemption',
  description:
    'Holding periods, the 12.5% equity LTCG rate above ₹1,25,000 (§112A, now s.198), 20% STCG (§111A, now s.196), and how short-term and long-term losses set off.',
  seoTitle: 'LTCG 12.5% rate & ₹1.25 lakh exemption guide (FY 2026–27) · Finpal',
  seoDescription:
    'Worked examples of 12.5% equity LTCG above ₹1.25 lakh (112A / s.198), 20% STCG (111A / s.196), holding periods, and loss set-off for FY 2026–27.',
  category: 'tax',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['capital-gains', 'income-tax', 'advance-tax'],
  relatedGuides: ['87a-rebate-marginal-relief', 'advance-tax-234b-234c-worked-examples'],
}

export const HRA_EDGE_CASES_META: GuideMeta = {
  slug: 'hra-exemption-edge-cases',
  path: '/guides/hra-exemption-edge-cases',
  title: 'HRA exemption rules, metro cities & edge cases',
  shortTitle: 'HRA rules & edge cases',
  description:
    'The three-leg Rule 279 formula (§10(13A), now Sch. III (11)), the 8 metro cities for tax year 2026–27, paying rent to parents, and when HRA actually beats the new regime.',
  seoTitle: 'HRA exemption rules, metro cities & edge cases (FY 2026–27) · Finpal',
  seoDescription:
    'Complete guide to HRA exemption under Rule 279 / Section 10(13A): 8 metro cities (incl. Bengaluru, Hyderabad, Pune, Ahmedabad), rent to parents, and old vs new regime math.',
  category: 'tax',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['hra', 'income-tax', 'take-home'],
  relatedGuides: ['income-tax-act-2025-section-mapping', '87a-rebate-marginal-relief'],
}

export const STEP_UP_SIP_META: GuideMeta = {
  slug: 'step-up-sip-vs-flat-sip',
  path: '/guides/step-up-sip-vs-flat-sip',
  title: 'Step-up SIP vs flat SIP: compounding with income growth',
  shortTitle: 'Step-up SIP vs flat SIP',
  description:
    'Side-by-side nominal and inflation-adjusted projections comparing a flat SIP with 5% and 10% annual step-ups over 10, 15, and 20 years.',
  seoTitle: 'Step-up SIP vs flat SIP comparison (with real returns) · Finpal',
  seoDescription:
    'Compare flat SIP vs 5% and 10% annual step-up SIPs over 10–20 years in nominal and 6%-inflation-adjusted rupees for Indian goal planning.',
  category: 'investing',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 4,
  relatedTools: ['step-up-sip', 'fire', 'capital-gains'],
  relatedGuides: ['fire-number-india', 'ltcg-12-5-percent-exemption'],
}

export const FIRE_NUMBER_META: GuideMeta = {
  slug: 'fire-number-india',
  path: '/guides/fire-number-india',
  title: 'Calculating your FIRE number in India',
  shortTitle: 'FIRE number for India',
  description:
    'How Safe Withdrawal Rates (3% vs 3.5% vs 4%) translate annual household spending into a target retirement corpus in India, and how temporary cashflows like home-loan EMIs fit in.',
  seoTitle: 'FIRE number calculator guide for India (3% vs 3.5% vs 4% SWR) · Finpal',
  seoDescription:
    'Target FIRE corpus tables for ₹6L–₹24L annual Indian expenses at 3%, 3.5%, and 4% safe withdrawal rates, plus inflation and finite-EMI planning.',
  category: 'investing',
  publishedAt: '20 November 2026',
  updatedAt: '20 November 2026',
  readingMinutes: 5,
  relatedTools: ['fire', 'step-up-sip', 'loan-emi'],
  relatedGuides: ['step-up-sip-vs-flat-sip', 'ltcg-12-5-percent-exemption'],
}

export const GUIDE_META: readonly GuideMeta[] = [
  ADVANCE_TAX_META,
  ACT_2025_SECTION_MAPPING_META,
  REBATE_87A_META,
  LTCG_META,
  HRA_EDGE_CASES_META,
  STEP_UP_SIP_META,
  FIRE_NUMBER_META,
]

export function getGuideMetaBySlug(slug: string): GuideMeta | undefined {
  return GUIDE_META.find((g) => g.slug === slug)
}

export function getGuideMetaByPath(pathname: string): GuideMeta | undefined {
  const norm = pathname.replace(/\/+$/, '') || '/'
  return GUIDE_META.find((g) => g.path === norm)
}

export function getGuideMetasForTool(toolId: ToolId): GuideMeta[] {
  return GUIDE_META.filter((g) => g.relatedTools.includes(toolId))
}
