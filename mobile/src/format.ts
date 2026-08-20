import {
  differenceInHours,
  differenceInMinutes,
  format,
  isThisYear,
  isToday,
  isYesterday,
} from 'date-fns'
import { enIN } from 'date-fns/locale'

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

/** Editable rupees string (no ₹, no grouping), e.g. 500 or 12.5 */
export function formatPaiseForInput(paise: number): string {
  const abs = Math.abs(Math.trunc(paise))
  const rupees = Math.floor(abs / 100)
  const frac = abs % 100
  if (frac === 0) return String(rupees)
  const decimals = frac % 10 === 0 ? String(frac / 10) : String(frac).padStart(2, '0')
  return `${rupees}.${decimals}`
}

/**
 * Compact rupees with 3 significant digits: 900, 1.33k, 99.1k, 1.35L, 2.10Cr.
 * k = thousand, L = lakh, Cr = crore.
 */
export function formatPaiseCompact(paise: number): string {
  const sign = paise < 0 ? '−' : ''
  const rupees = Math.round(Math.abs(paise) / 100)
  return `${sign}${formatCompactRupees(rupees)}`
}

function formatCompactRupees(rupees: number): string {
  if (rupees < 1000) return String(rupees)
  if (rupees < 100_000) {
    const scaled = threeSignificantDigits(rupees / 1_000)
    if (Number(scaled) >= 100) return `${threeSignificantDigits(rupees / 100_000)}L`
    return `${scaled}k`
  }
  if (rupees < 10_000_000) {
    const scaled = threeSignificantDigits(rupees / 100_000)
    if (Number(scaled) >= 100) {
      return `${threeSignificantDigits(rupees / 10_000_000)}Cr`
    }
    return `${scaled}L`
  }
  return `${threeSignificantDigits(rupees / 10_000_000)}Cr`
}

function threeSignificantDigits(n: number): string {
  if (n === 0) return '0'
  const mag = Math.floor(Math.log10(n))
  const decimals = Math.max(0, 2 - mag)
  const factor = 10 ** decimals
  const rounded = Math.round(n * factor) / factor
  if (rounded === 0) return '0'
  const newMag = Math.floor(Math.log10(rounded))
  return rounded.toFixed(Math.max(0, 2 - newMag))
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

/** Display name with optional emoji, e.g. "🛒  groceries". */
export function formatCategoryLabel(
  name: string,
  emoji?: string | null,
): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  return emoji ? `${emoji}  ${trimmed}` : trimmed
}

/** Overall, a category, labels, or "category · label, label". */
export function formatBudgetScope(budget: {
  categoryName: string | null
  categoryEmoji: string | null
  labels: { name: string }[]
}): string {
  const category = budget.categoryName
    ? formatCategoryLabel(budget.categoryName, budget.categoryEmoji)
    : null
  const tags = budget.labels.map((l) => l.name).filter(Boolean).join(', ')
  if (category && tags) return `${category} · ${tags}`
  if (category) return category
  if (tags) return tags
  return 'Overall'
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

/** Relative time for Activity: Now, 5 minutes ago, yesterday at 4:30 pm, … */
export function formatWhenRelative(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  if (d.getTime() > now.getTime()) return formatWhen(iso)

  const mins = differenceInMinutes(now, d)
  if (mins < 1) return 'Now'
  if (mins < 60) return mins === 1 ? '1 minute ago' : `${mins} minutes ago`
  if (isToday(d)) {
    const hours = differenceInHours(now, d)
    return hours <= 1 ? '1 hour ago' : `${hours} hours ago`
  }

  const time = format(d, 'h:mm a', { locale: enIN })
  if (isYesterday(d)) return `Yesterday at ${time}`
  if (isThisYear(d)) return format(d, "d MMM 'at' h:mm a", { locale: enIN })
  return format(d, "d MMM yyyy 'at' h:mm a", { locale: enIN })
}
