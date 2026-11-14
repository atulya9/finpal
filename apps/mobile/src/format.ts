import {
  differenceInHours,
  differenceInMinutes,
  format,
  isSameDay,
  isSameYear,
  subDays,
} from 'date-fns'
import { enIN } from 'date-fns/locale'
import { findCatalogItem } from './accountCatalog'
import { isAccountIconKey, type AccountType } from './db/types'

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

/** Whole rupees when there are no paise, so Activity's net stays on one line. */
export function formatActivityNet(paise: number): string {
  const text = formatPaiseAsInr(Math.abs(paise))
  const shown = text.endsWith('.00') ? text.slice(0, -3) : text
  return paise < 0 ? `−${shown}` : shown
}

export function groupIndian(intDigits: string): string {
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
export function formatCategoryLabel(name: string, emoji?: string | null): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  return emoji ? `${emoji}  ${trimmed}` : trimmed
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  credit_card: 'Card',
  wallet: 'Wallet',
  other: 'Other',
}

const ACCOUNT_TYPE_EMOJI: Record<AccountType, string> = {
  cash: '💵',
  bank: '🏦',
  credit_card: '💳',
  wallet: '📱',
  other: '💼',
}

const ACCOUNT_ICON_EMOJI: Record<string, string> = {
  cash: '💵',
  hdfc: '🏦',
  sbi: '🏦',
  icici: '🏦',
  axis: '🏦',
  gpay: '📱',
  phonepe: '📱',
}

/** Emoji to show for an account: custom, then shipped icon, then type. */
export function accountDisplayEmoji(account: {
  emoji?: string | null
  icon_key?: string | null
  type: AccountType
}): string {
  if (account.emoji) return account.emoji
  if (account.icon_key && isAccountIconKey(account.icon_key)) {
    return ACCOUNT_ICON_EMOJI[account.icon_key] ?? ACCOUNT_TYPE_EMOJI[account.type]
  }
  return ACCOUNT_TYPE_EMOJI[account.type]
}

/** Display name with emoji, e.g. "💵  Cash". */
export function formatAccountLabel(name: string, emoji?: string | null): string {
  return formatCategoryLabel(name, emoji)
}

/** Type · institution · last4. Skip institution when the name already says it. */
export function formatAccountSubtitle(account: {
  name: string
  type: AccountType
  institution: string | null
  last4: string | null
}): string {
  const parts: string[] = [ACCOUNT_TYPE_LABELS[account.type]]
  const institution = account.institution?.trim() ?? ''
  if (institution && !nameIncludesInstitution(account.name, institution)) {
    parts.push(institution)
  }
  if (account.last4) parts.push(`••••${account.last4}`)
  return parts.join(' · ')
}

/**
 * Compact account caption next to the icon:
 * 1. custom label, when it is not just the bank/catalog name
 * 2. last 4 digits
 * 3. bank name, when `fallback` is `'bank'` (Add, Activity, edit, filters)
 * 4. nothing (icon only)
 */
export function formatTxnAccount(
  item: {
    name: string
    institution: string | null
    last4: string | null
    type?: AccountType | null
    iconKey?: string | null
  },
  opts?: { fallback?: 'none' | 'bank' },
): string | null {
  if (isDistinctAccountLabel(item)) return item.name.trim()
  const digits = item.last4?.trim() ?? ''
  if (digits) return digits
  if (opts?.fallback === 'bank') return bankDisplayName(item)
  return null
}

/**
 * Text-only account name that tells accounts at the same bank apart, e.g. "HDFC Bank ••1234".
 * A name the user chose is kept as is.
 */
export function formatAccountShort(item: {
  name: string
  institution: string | null
  last4: string | null
  type?: AccountType | null
  iconKey?: string | null
}): string {
  if (isDistinctAccountLabel(item)) return item.name.trim()
  const bank = bankDisplayName(item) ?? item.name.trim()
  const digits = item.last4?.trim() ?? ''
  return digits ? `${bank} ••${digits}` : bank
}

/** Stands in for the unset side of a transfer, so the route keeps its direction. */
export const NO_ACCOUNT_LABEL = 'No account'

/** "HDFC → Groww". With one side set, the other reads "No account"; with neither, null. */
export function formatAccountRoute(
  from: string | null | undefined,
  to: string | null | undefined,
): string | null {
  const a = from?.trim() ?? ''
  const b = to?.trim() ?? ''
  if (!a && !b) return null
  return `${a || NO_ACCOUNT_LABEL} → ${b || NO_ACCOUNT_LABEL}`
}

function bankDisplayName(item: {
  name: string
  institution: string | null
  type?: AccountType | null
  iconKey?: string | null
}): string | null {
  const catalog = item.type && item.iconKey ? findCatalogItem(item.type, item.iconKey) : null
  const fromCatalog = catalog?.institution?.trim() || catalog?.name.trim()
  if (fromCatalog) return fromCatalog
  const institution = item.institution?.trim()
  if (institution) return institution
  const name = item.name.trim()
  return name || null
}

function isDistinctAccountLabel(item: {
  name: string
  institution: string | null
  type?: AccountType | null
  iconKey?: string | null
}): boolean {
  const name = item.name.trim()
  if (!name) return false
  const catalog = item.type && item.iconKey ? findCatalogItem(item.type, item.iconKey) : null
  if (catalog) {
    if (labelsMatch(name, catalog.name)) return false
    if (labelsMatch(name, catalog.institution)) return false
    return true
  }
  const institution = item.institution?.trim() ?? ''
  if (!institution) return true
  return !labelsMatch(name, institution)
}

function labelsMatch(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0
}

function nameIncludesInstitution(name: string, institution: string): boolean {
  const foldedName = name.trim().toLocaleLowerCase()
  const foldedInst = institution.trim().toLocaleLowerCase()
  if (!foldedInst) return true
  return foldedName.includes(foldedInst)
}

/**
 * Categories, then labels, then account names, joined with " · ".
 * More than two categories show the first two and "+N". "Overall" when nothing is set.
 */
export function formatBudgetScope(budget: {
  categories: { name: string; emoji?: string | null }[]
  labels: { name: string }[]
  accounts: {
    name: string
    institution: string | null
    last4: string | null
    type?: AccountType | null
    iconKey?: string | null
  }[]
}): string {
  const categoryLabels = budget.categories
    .map((category) => formatCategoryLabel(category.name, category.emoji))
    .filter((label) => label.length > 0)
  const categories =
    categoryLabels.length > 2
      ? `${categoryLabels.slice(0, 2).join(', ')} +${categoryLabels.length - 2}`
      : categoryLabels.join(', ')
  const tags = budget.labels
    .map((label) => label.name)
    .filter(Boolean)
    .join(', ')
  const accounts = budget.accounts.map(formatAccountShort).filter(Boolean).join(', ')
  const parts = [categories, tags, accounts].filter((part) => part.length > 0)
  if (parts.length === 0) return 'Overall'
  return parts.join(' · ')
}

/** The budget's own name, or its scope when unnamed. */
export function formatBudgetTitle(
  budget: Parameters<typeof formatBudgetScope>[0] & { name?: string | null },
): string {
  return budget.name?.trim() || formatBudgetScope(budget)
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

/** Relative hours stop here; older rows show a clock time or a date. */
const RELATIVE_HOURS_MAX = 6

/** "last txn 2:45 pm" today, "last txn yesterday", "last txn 10 Nov", or with the year when it differs. */
export function formatLastTxn(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  if (isSameDay(d, now)) return `last txn ${format(d, 'h:mm a', { locale: enIN })}`
  if (isSameDay(d, subDays(now, 1))) return 'last txn yesterday'
  if (isSameYear(d, now)) return `last txn ${format(d, 'd MMM', { locale: enIN })}`
  return `last txn ${format(d, 'd MMM yyyy', { locale: enIN })}`
}

/**
 * Time label for Activity. Minutes and hours count elapsed time, so midnight
 * does not change them: Now · 5 minutes ago · 3 hours ago (under 6h) ·
 * Today at 9:14 AM · Yesterday at 11:48 PM · 2 Oct · 2 Oct 2025.
 */
export function formatWhenRelative(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso

  if (d.getTime() <= now.getTime()) {
    const mins = differenceInMinutes(now, d)
    if (mins < 1) return 'Now'
    if (mins < 60) return mins === 1 ? '1 minute ago' : `${mins} minutes ago`
    const hours = differenceInHours(now, d)
    if (hours < RELATIVE_HOURS_MAX) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  }

  const time = format(d, 'h:mm a', { locale: enIN })
  if (isSameDay(d, now)) return `Today at ${time}`
  if (isSameDay(d, subDays(now, 1))) return `Yesterday at ${time}`
  if (isSameYear(d, now)) return format(d, 'd MMM', { locale: enIN })
  return format(d, 'd MMM yyyy', { locale: enIN })
}
