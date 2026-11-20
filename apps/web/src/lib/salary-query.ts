const MAX_SALARY_QUERY_RUPEES = 1_000_000_000

/** Parse a finite, positive `?salary=<rupees>` query param, or null when absent/invalid. */
export function parseSalaryQueryParam(search: string): number | null {
  const raw = new URLSearchParams(search).get('salary')
  if (!raw || !raw.trim()) return null
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_SALARY_QUERY_RUPEES) return null
  return Math.round(parsed)
}

/** Remove only the `salary` param from a URL search string, preserving other parameters. */
export function stripSalaryQueryParam(search: string): string {
  const params = new URLSearchParams(search)
  params.delete('salary')
  const next = params.toString()
  return next ? `?${next}` : ''
}
