/** Format a number as Indian Rupees (whole rupees). */
export function formatInr(n: number): string {
  return n.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  })
}

/** Compact Indian number for labels (e.g. 12,00,000). */
export function formatInrPlain(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return Math.round(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

/**
 * Parse a user-typed amount that may include Indian commas, spaces, or ₹.
 * Empty / invalid → NaN so form validation can catch it; use parseMoneyOrZero for soft parse.
 */
export function parseMoneyInput(raw: string): number {
  const cleaned = raw.replace(/[₹,\s]/g, '').trim()
  if (cleaned === '' || cleaned === '-') return Number.NaN
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : Number.NaN
}

export function parseMoneyOrZero(raw: string): number {
  const n = parseMoneyInput(raw)
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

/** Percentage label from fraction (0.05 → "5%"). */
export function formatPercent(rate: number): string {
  return `${(rate * 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`
}
