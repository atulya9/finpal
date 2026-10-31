import type { MerchantPreferenceStatus } from './db/merchantPreferences'
import { REMEMBER_FIELDS, type RememberField } from './rememberFields'
import type { TxKind } from './types'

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
