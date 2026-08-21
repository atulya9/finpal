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

const ACCOUNT_TYPES: AccountType[] = [
  'cash',
  'bank',
  'credit_card',
  'wallet',
  'other',
]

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
