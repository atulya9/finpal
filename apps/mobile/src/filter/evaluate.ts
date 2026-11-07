import { isTaxYear, taxYearRange } from '@finpal/shared'
import type { ManualTransaction } from '../types'
import { purposeOf } from '../txnKind'
import {
  FILTER_VERSION,
  emptyFilter,
  soleChoice,
  type AmountMatch,
  type Filter,
  type FilterDate,
  type TextMatch,
} from './types'

/** Local midnight of `d`. */
export function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addLocalDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
}

export function localYearRange(now = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), 0, 1),
    to: new Date(now.getFullYear() + 1, 0, 1),
  }
}

export function localLastMonthRange(now = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
    to: new Date(now.getFullYear(), now.getMonth(), 1),
  }
}

/** Local calendar day as `YYYY-MM-DD` (not UTC). */
export function formatLocalDay(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

/** `YYYY-MM-DD` at local midnight, or null when it is not a real calendar day. */
export function parseLocalDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

/** Inclusive start, exclusive end, local time. */
export function resolveDateRange(date: FilterDate, now = new Date()): { from: Date; to: Date } {
  if (date.preset === 'custom') {
    const start = parseLocalDay(date.from)
    const end = parseLocalDay(date.to)
    if (!start || !end) return { from: new Date(0), to: new Date(0) }
    const from = start.getTime() <= end.getTime() ? start : end
    const inclusive = start.getTime() <= end.getTime() ? end : start
    return { from, to: addLocalDays(inclusive, 1) }
  }
  if (date.preset === 'taxYear') {
    // A malformed year matches nothing, like an invalid custom day.
    if (!isTaxYear(date.year)) return { from: new Date(0), to: new Date(0) }
    return taxYearRange(date.year)
  }
  if (date.preset === 'lastMonth') return localLastMonthRange(now)
  if (date.preset === 'year') return localYearRange(now)
  return {
    from: new Date(now.getFullYear(), now.getMonth(), 1),
    to: new Date(now.getFullYear(), now.getMonth() + 1, 1),
  }
}

function filled<T>(values: readonly T[] | undefined): values is readonly [T, ...T[]] {
  return values != null && values.length > 0
}

function hasAmount(amount: AmountMatch | undefined): boolean {
  if (!amount) return false
  return (
    amount.minPaise != null ||
    amount.maxPaise != null ||
    amount.lessThanPaise != null ||
    amount.greaterThanPaise != null ||
    amount.isPaise != null
  )
}

/** True when every facet is missing or does not constrain. */
export function isEmptyFilter(filter: Filter): boolean {
  if (filter.date) return false
  if (filled(filter.kinds)) return false
  if (filled(filter.accountIds)) return false
  if (filled(filter.categoryIds)) return false
  if (filled(filter.labelIds)) return false
  if (activeMerchants(filter).length > 0) return false
  if (filled(filter.instruments)) return false
  if (soleChoice(filter.ignored)) return false
  if (soleChoice(filter.review)) return false
  if (hasAmount(filter.amount)) return false
  return true
}

/** Every set bound holds. A missing bound does not constrain. */
export function amountMatches(paise: number, amount: AmountMatch): boolean {
  if (amount.minPaise != null && paise < amount.minPaise) return false
  if (amount.maxPaise != null && paise > amount.maxPaise) return false
  if (amount.lessThanPaise != null && paise >= amount.lessThanPaise) return false
  if (amount.greaterThanPaise != null && paise <= amount.greaterThanPaise) {
    return false
  }
  if (amount.isPaise != null && paise !== amount.isPaise) return false
  return true
}

/** Strip plain spaces only, like SQLite `trim()`. */
export function trimSpaces(value: string): string {
  return value.replace(/^ +| +$/g, '')
}

/** Fold ASCII letters only, like SQLite `lower()`, so both engines agree. */
function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (c) => c.toLowerCase())
}

/** Merchant matches that constrain: values trimmed, blank ones dropped. */
export function activeMerchants(filter: Filter): TextMatch[] {
  const out: TextMatch[] = []
  for (const match of filter.merchants ?? []) {
    const value = trimSpaces(match.value)
    if (value) out.push({ op: match.op, value })
  }
  return out
}

/** ASCII case-insensitive. `is` compares space-trimmed text; `contains` is a substring. */
function merchantHit(merchant: string, match: TextMatch): boolean {
  const needle = asciiLower(match.value)
  if (match.op === 'is') return asciiLower(trimSpaces(merchant)) === needle
  return asciiLower(merchant).includes(needle)
}

export function matchesFilter(item: ManualTransaction, filter: Filter, now = new Date()): boolean {
  if (filter.date) {
    const { from, to } = resolveDateRange(filter.date, now)
    const at = new Date(item.createdAt).getTime()
    if (!(at >= from.getTime() && at < to.getTime())) return false
  }
  if (filled(filter.kinds) && !filter.kinds.includes(purposeOf(item))) return false
  if (filled(filter.accountIds)) {
    const hit =
      (item.accountId != null && filter.accountIds.includes(item.accountId)) ||
      (purposeOf(item) === 'transfer' &&
        item.counterpartyAccountId != null &&
        filter.accountIds.includes(item.counterpartyAccountId))
    if (!hit) return false
  }
  if (filled(filter.categoryIds)) {
    if (item.categoryId == null || !filter.categoryIds.includes(item.categoryId)) {
      return false
    }
  }
  const labelIds = filter.labelIds
  if (filled(labelIds)) {
    const have = item.labelIds ?? []
    if (!have.some((id) => labelIds.includes(id))) return false
  }
  const merchants = activeMerchants(filter)
  if (merchants.length > 0) {
    if (item.merchant == null) return false
    const merchant = item.merchant
    if (!merchants.some((match) => merchantHit(merchant, match))) return false
  }
  if (filter.amount && !amountMatches(item.amountPaise, filter.amount)) return false
  if (filled(filter.instruments)) {
    if (item.instrument == null || !filter.instruments.includes(item.instrument)) {
      return false
    }
  }
  const ignored = soleChoice(filter.ignored)
  if (ignored === 'active' && item.ignored) return false
  if (ignored === 'ignored' && !item.ignored) return false
  const review = soleChoice(filter.review)
  const confirmed = item.confirmed !== false
  if (review === 'confirmed' && !confirmed) return false
  if (review === 'pending' && confirmed) return false
  return true
}

const PURPOSES = ['spend', 'income', 'transfer'] as const
const INSTRUMENTS = ['upi', 'card', 'neft', 'imps', 'cash', 'other'] as const
const IGNORE = ['active', 'ignored'] as const
const REVIEW = ['confirmed', 'pending'] as const
const AMOUNT_KEYS = [
  'minPaise',
  'maxPaise',
  'lessThanPaise',
  'greaterThanPaise',
  'isPaise',
] as const

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEnumList<T extends string>(value: unknown, allowed: readonly T[]): T[] | null {
  if (!Array.isArray(value)) return null
  const ok = new Set<string>(allowed)
  const out: T[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !ok.has(item)) return null
    out.push(item as T)
  }
  return out
}

function parseStrings(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    out.push(item)
  }
  return out
}

function parseDate(value: unknown): FilterDate | null {
  if (!isPlain(value)) return null
  const { preset } = value
  if (preset === 'month' || preset === 'lastMonth' || preset === 'year') {
    return { preset }
  }
  if (preset === 'taxYear') {
    return isTaxYear(value.year) ? { preset: 'taxYear', year: value.year } : null
  }
  if (preset !== 'custom') return null
  if (typeof value.from !== 'string' || typeof value.to !== 'string') return null
  if (!parseLocalDay(value.from) || !parseLocalDay(value.to)) return null
  return { preset: 'custom', from: value.from, to: value.to }
}

function parseMerchants(value: unknown): TextMatch[] | null {
  if (!Array.isArray(value)) return null
  const matches: TextMatch[] = []
  for (const item of value) {
    if (!isPlain(item)) return null
    if (item.op !== 'is' && item.op !== 'contains') return null
    if (typeof item.value !== 'string') return null
    if (!trimSpaces(item.value)) continue
    matches.push({ op: item.op, value: item.value })
  }
  return matches
}

function parseAmount(value: unknown): AmountMatch | null {
  if (!isPlain(value)) return null
  const amount: AmountMatch = {}
  for (const key of AMOUNT_KEYS) {
    if (!(key in value) || value[key] === undefined) continue
    const raw = value[key]
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw)) return null
    amount[key] = raw
  }
  return amount
}

/** Version must be 1. Unknown keys are dropped. Wrong types reject the whole value. */
export function parseFilter(json: unknown): Filter | null {
  if (!isPlain(json) || json.version !== FILTER_VERSION) return null
  const filter = emptyFilter()

  if ('date' in json && json.date !== undefined) {
    const date = parseDate(json.date)
    if (!date) return null
    filter.date = date
  }
  if ('kinds' in json && json.kinds !== undefined) {
    const kinds = parseEnumList(json.kinds, PURPOSES)
    if (!kinds) return null
    filter.kinds = kinds
  }
  if ('accountIds' in json && json.accountIds !== undefined) {
    const accountIds = parseStrings(json.accountIds)
    if (!accountIds) return null
    filter.accountIds = accountIds
  }
  if ('categoryIds' in json && json.categoryIds !== undefined) {
    const categoryIds = parseStrings(json.categoryIds)
    if (!categoryIds) return null
    filter.categoryIds = categoryIds
  }
  if ('labelIds' in json && json.labelIds !== undefined) {
    const labelIds = parseStrings(json.labelIds)
    if (!labelIds) return null
    filter.labelIds = labelIds
  }
  if ('merchants' in json && json.merchants !== undefined) {
    const merchants = parseMerchants(json.merchants)
    if (!merchants) return null
    filter.merchants = merchants
  }
  if ('amount' in json && json.amount !== undefined) {
    const amount = parseAmount(json.amount)
    if (!amount) return null
    filter.amount = amount
  }
  if ('instruments' in json && json.instruments !== undefined) {
    const instruments = parseEnumList(json.instruments, INSTRUMENTS)
    if (!instruments) return null
    filter.instruments = instruments
  }
  if ('ignored' in json && json.ignored !== undefined) {
    const ignored = parseEnumList(json.ignored, IGNORE)
    if (!ignored) return null
    filter.ignored = ignored
  }
  if ('review' in json && json.review !== undefined) {
    const review = parseEnumList(json.review, REVIEW)
    if (!review) return null
    filter.review = review
  }
  return filter
}
