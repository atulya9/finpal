// Relative imports: also loaded from vite.config (no `@/*` alias).
import { formatInr } from '../lib/format'
import { computeSalaryBreakdown, type SalaryBreakdown } from './compute'
import {
  SALARY_LEVELS,
  getSalaryLevelByPath,
  getSalaryLevelBySlug,
  type SalaryLevel,
} from './levels'

export type SalaryEntry = SalaryBreakdown & {
  title: string
  description: string
  seoTitle: string
  seoDescription: string
  prevSlug: string | null
  nextSlug: string | null
  relatedGuides: string[]
}

function relatedGuidesForSalary(salaryRupees: number): string[] {
  if (salaryRupees >= 1_200_000 && salaryRupees <= 1_500_000) {
    return [
      '87a-rebate-marginal-relief',
      'hra-exemption-edge-cases',
      'income-tax-act-2025-section-mapping',
    ]
  }
  return [
    'hra-exemption-edge-cases',
    '87a-rebate-marginal-relief',
    'income-tax-act-2025-section-mapping',
  ]
}

const entryCache = new Map<string, SalaryEntry>()

function buildSalaryEntry(level: SalaryLevel): SalaryEntry {
  const index = SALARY_LEVELS.findIndex((l) => l.slug === level.slug)
  const breakdown = computeSalaryBreakdown(level)
  const newTaxLabel = formatInr(breakdown.newRegime.totalTax)
  const oldTaxLabel = formatInr(breakdown.oldRegimeNoDeductions.totalTax)
  const breakEvenLabel = formatInr(breakdown.breakEvenExtraDeductions)
  const prev = index > 0 ? SALARY_LEVELS[index - 1].slug : null
  const next = index < SALARY_LEVELS.length - 1 ? SALARY_LEVELS[index + 1].slug : null

  return {
    ...breakdown,
    title: `Income tax on ${level.label} salary (tax year 2026–27)`,
    description: `New regime tax is ${newTaxLabel} vs ${oldTaxLabel} under the old regime (before extra deductions). Old vs new slab breakdown and ${breakEvenLabel} break-even deduction threshold.`,
    seoTitle: `Income tax on ${level.label} salary (FY 2026–27) · Finpal`,
    seoDescription: `Income tax on ${level.label} salary for FY 2026–27: new regime ${newTaxLabel}, old regime ${oldTaxLabel} (no extra deductions), and ${breakEvenLabel} break-even deduction threshold.`,
    prevSlug: prev,
    nextSlug: next,
    relatedGuides: relatedGuidesForSalary(level.salaryRupees),
  }
}

/** Lazily compute and cache a single salary entry by slug (avoids eager 26-level work). */
export function getSalaryBySlug(slug: string): SalaryEntry | undefined {
  const cached = entryCache.get(slug)
  if (cached) return cached
  const level = getSalaryLevelBySlug(slug)
  if (!level) return undefined
  const entry = buildSalaryEntry(level)
  entryCache.set(slug, entry)
  return entry
}

export function getSalaryByPath(pathname: string): SalaryEntry | undefined {
  const level = getSalaryLevelByPath(pathname)
  return level ? getSalaryBySlug(level.slug) : undefined
}

/** Compute/return all 26 salary entries (used by SalaryIndexPage, prerender, agent files, tests). */
export function getAllSalaryEntries(): readonly SalaryEntry[] {
  return SALARY_LEVELS.map((level) => getSalaryBySlug(level.slug)!)
}
