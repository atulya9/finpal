// Relative imports: also loaded from vite.config (no `@/*` alias).

export const SALARY_LEVELS_LAKHS = [
  5, 6, 7, 8, 9, 10, 11, 12, 12.75, 13, 14, 15, 16, 18, 20, 22, 24, 25, 30, 35, 40, 45, 50, 60, 75,
  100,
] as const

export type SalaryLevelLakhs = (typeof SALARY_LEVELS_LAKHS)[number]

export type SalaryLevel = {
  lakhs: SalaryLevelLakhs
  salaryRupees: number
  slug: string
  label: string
  path: string
}

export function formatSalarySlug(lakhs: number): string {
  if (lakhs === 100) return '1-crore'
  return `${String(lakhs).replace('.', '-')}-lakh`
}

export function formatSalaryLabel(lakhs: number): string {
  if (lakhs === 100) return '₹1 crore'
  return `₹${lakhs} lakh`
}

export const SALARY_LEVELS: readonly SalaryLevel[] = SALARY_LEVELS_LAKHS.map((lakhs) => {
  const slug = formatSalarySlug(lakhs)
  return {
    lakhs,
    salaryRupees: Math.round(lakhs * 100_000),
    slug,
    label: formatSalaryLabel(lakhs),
    path: `/salary/${slug}`,
  }
})

export const SALARY_PATHS: readonly string[] = SALARY_LEVELS.map((l) => l.path)

export function getSalaryLevelBySlug(slug: string): SalaryLevel | undefined {
  return SALARY_LEVELS.find((l) => l.slug === slug)
}

export function getSalaryLevelByPath(pathname: string): SalaryLevel | undefined {
  const norm = pathname.replace(/\/+$/, '') || '/'
  return SALARY_LEVELS.find((l) => l.path === norm)
}
