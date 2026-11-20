// Relative imports: also loaded from vite.config (no `@/*` alias).
import { formatInr } from '../lib/format'
import { computeSalaryBreakdown, type SalaryBreakdown } from './compute'
import { SALARY_LEVELS } from './levels'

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

export const SALARY_ENTRIES: readonly SalaryEntry[] = SALARY_LEVELS.map((level, index) => {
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
})

export function getSalaryBySlug(slug: string): SalaryEntry | undefined {
  return SALARY_ENTRIES.find((entry) => entry.level.slug === slug)
}

export function getSalaryByPath(pathname: string): SalaryEntry | undefined {
  const norm = pathname.replace(/\/+$/, '') || '/'
  return SALARY_ENTRIES.find((entry) => entry.level.path === norm)
}
