/**
 * Money helpers: store integer paise, display rupees.paise.
 * 1 rupee = 100 paise. Never keep balances as JS floats.
 */

/** Parse user-typed rupees (e.g. "12.50", "1,234.5") → paise, or null if invalid. */
export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, '').trim()
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null
  // Allow at most 2 decimal places in the string
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) return null
  const rupees = Number(cleaned)
  if (!Number.isFinite(rupees) || rupees < 0) return null
  const paise = Math.round(rupees * 100)
  if (!Number.isSafeInteger(paise)) return null
  return paise
}

/** Format integer paise as ₹x,xx,xxx.yy */
export function formatPaiseAsInr(paise: number): string {
  const sign = paise < 0 ? '-' : ''
  const abs = Math.abs(Math.trunc(paise))
  const rupees = Math.floor(abs / 100)
  const frac = String(abs % 100).padStart(2, '0')
  return `${sign}₹${groupIndian(String(rupees))}.${frac}`
}

function groupIndian(intDigits: string): string {
  if (intDigits.length <= 3) return intDigits
  const last3 = intDigits.slice(-3)
  let rest = intDigits.slice(0, -3)
  const parts: string[] = []
  while (rest.length > 2) {
    parts.unshift(rest.slice(-2))
    rest = rest.slice(0, -2)
  }
  if (rest) parts.unshift(rest)
  return `${parts.join(',')},${last3}`
}

export function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
