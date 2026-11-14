import { isAccountIconKey, type AccountType } from './types'
import { firstGrapheme } from './util'
import { normalizeName } from '../parseEntry'

export type AccountInput = {
  name: string
  type: AccountType
  institution: string | null
  last4: string | null
  icon_key: string | null
  emoji: string | null
}

const ACCOUNT_TYPES: AccountType[] = ['cash', 'bank', 'credit_card', 'wallet', 'other']

export function isAccountType(value: string): value is AccountType {
  return (ACCOUNT_TYPES as string[]).includes(value)
}

/** Digits only, at most 4. Empty → null. */
export function normalizeLast4(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '').slice(0, 4)
  return digits || null
}

export function parseAccountInput(input: AccountInput): AccountInput | null {
  const name = normalizeName(input.name)
  if (!name || !isAccountType(input.type)) return null
  return {
    name,
    type: input.type,
    institution: emptyToNull(input.institution),
    last4: normalizeLast4(input.last4),
    icon_key: normalizeIconKey(input.icon_key),
    emoji: normalizeEmoji(input.emoji),
  }
}

function normalizeIconKey(raw: string | null): string | null {
  if (!raw) return null
  return isAccountIconKey(raw) ? raw : null
}

function normalizeEmoji(raw: string | null): string | null {
  if (!raw) return null
  return firstGrapheme(raw.trim())
}

function emptyToNull(raw: string | null): string | null {
  if (!raw) return null
  const value = normalizeName(raw)
  return value || null
}

/** What an account held (a card: what was owed) at an instant, plus a card's limit. */
export type AccountOpening = {
  openingBalancePaise: number | null
  openingBalanceAt: string | null
  creditLimitPaise: number | null
}

export const NO_OPENING: AccountOpening = {
  openingBalancePaise: null,
  openingBalanceAt: null,
  creditLimitPaise: null,
}

/** ₹1,000 crore, the same ceiling as manual tax amounts. */
export const MAX_BALANCE_PAISE = 1_000 * 10_000_000 * 100

/**
 * A usable opening for this account type. A balance needs a valid date, and the
 * date is dropped without one. Only a credit card keeps a credit limit.
 */
export function normalizeOpening(opening: AccountOpening, type: AccountType): AccountOpening {
  const balance = opening.openingBalancePaise
  const at = opening.openingBalanceAt
  const hasBalance =
    balance != null &&
    Number.isSafeInteger(balance) &&
    Math.abs(balance) <= MAX_BALANCE_PAISE &&
    at != null &&
    Number.isFinite(Date.parse(at))
  const limit = opening.creditLimitPaise
  const hasLimit =
    type === 'credit_card' &&
    limit != null &&
    Number.isSafeInteger(limit) &&
    limit > 0 &&
    limit <= MAX_BALANCE_PAISE
  return {
    openingBalancePaise: hasBalance ? balance : null,
    openingBalanceAt: hasBalance ? new Date(Date.parse(at)).toISOString() : null,
    creditLimitPaise: hasLimit ? limit : null,
  }
}
