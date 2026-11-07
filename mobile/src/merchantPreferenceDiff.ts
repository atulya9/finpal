import type { MerchantPreferenceStatus } from './db/merchantPreferences'
import { REMEMBER_FIELDS, type RememberField } from './rememberFields'
import type { TxDirection, TxKind } from './types'

export type RememberValues = {
  name: string | null
  category: string | null
  labels: string[]
  kind: TxKind
  ignored: boolean
}

const labelKey = (names: string[]) =>
  JSON.stringify([...new Set(names.map((name) => name.toLowerCase()))].sort())

function sameField(field: RememberField, a: RememberValues, b: RememberValues): boolean {
  switch (field) {
    case 'name':
      return (a.name?.trim() || null) === (b.name?.trim() || null)
    case 'category':
      return (a.category || null) === (b.category || null)
    case 'labels':
      return labelKey(a.labels) === labelKey(b.labels)
    case 'kind':
      return a.kind === b.kind
    case 'ignored':
      return a.ignored === b.ignored
  }
}

/** Fields that differ between two sets of values, in display order. */
export function changedFields(before: RememberValues, after: RememberValues): RememberField[] {
  return REMEMBER_FIELDS.filter((field) => !sameField(field, before, after))
}

/** True when the preference already remembers this field with this value. */
export function remembersValue(
  pref: MerchantPreferenceStatus['preference'],
  field: RememberField,
  current: RememberValues,
): boolean {
  return !!pref && pref.fields.includes(field) && sameField(field, pref, current)
}

/** Every field a saved preference would change: unremembered ones, or remembered with another value. */
export function differsFromPreference(
  pref: MerchantPreferenceStatus['preference'],
  current: RememberValues,
): boolean {
  return REMEMBER_FIELDS.some((field) => !remembersValue(pref, field, current))
}

/**
 * Fields worth offering to remember: the ones this visit changed that the
 * preference does not already hold with the new value.
 */
export function rememberOffer(
  pref: MerchantPreferenceStatus['preference'],
  opened: RememberValues,
  current: RememberValues,
): RememberField[] {
  return changedFields(opened, current).filter((field) => !remembersValue(pref, field, current))
}

/** Sheet defaults: whatever is already remembered plus what this visit changed. */
export function defaultRememberSelection(
  pref: MerchantPreferenceStatus['preference'],
  offer: readonly RememberField[],
): RememberField[] {
  const on = new Set([...(pref?.fields ?? []), ...offer])
  return REMEMBER_FIELDS.filter((field) => on.has(field))
}

const FIELD_NAMES: Record<RememberField, string> = {
  name: 'name',
  category: 'category',
  labels: 'labels',
  kind: 'type',
  ignored: 'ignore',
}

export function rememberFieldName(field: RememberField): string {
  return FIELD_NAMES[field]
}

/** "Name, category" for a list of remembered fields. */
export function rememberFieldsText(fields: readonly RememberField[]): string {
  const text = fields.map(rememberFieldName).join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function pastCountText(count: number): string {
  return `${count} past transaction${count === 1 ? '' : 's'}`
}

export type RememberSubject = {
  /** "Zomato texts" or "unnamed HDFC x1234 credits". */
  plural: string
  /** "Zomato text" or "unnamed HDFC x1234 credit". */
  one: string
  /** What past rows came from: the merchant, or the unnamed group. */
  group: string
}

/** Readable bank from a stored header such as HDFCBK. */
function bankLabel(bank: string): string {
  const trimmed = bank.replace(/(?:BNK|BK|BANK)$/, '')
  return trimmed.length >= 3 ? trimmed : bank
}

/** The bank/account/direction group behind an `unnamed:` key, else null. */
export function unnamedGroup(
  key: string,
): { bank: string; last4: string | null; direction: TxDirection } | null {
  const [prefix, bank, last4, direction, ...rest] = key.split(':')
  if (prefix !== 'unnamed' || !bank || !last4 || rest.length) return null
  if (direction !== 'debit' && direction !== 'credit') return null
  return { bank: bankLabel(bank), last4: last4 === '-' ? null : last4, direction }
}

/** How the Remember bar names what a preference applies to. */
export function rememberSubject(
  status: Pick<MerchantPreferenceStatus, 'merchantKey'>,
  merchantName: string,
): RememberSubject {
  const group = unnamedGroup(status.merchantKey)
  if (!group)
    return { plural: `${merchantName} texts`, one: `${merchantName} text`, group: merchantName }
  const noun = group.direction === 'credit' ? 'credit' : 'debit'
  const base = `unnamed ${group.bank}${group.last4 ? ` x${group.last4}` : ''} ${noun}`
  return { plural: `${base}s`, one: base, group: `${base}s` }
}
