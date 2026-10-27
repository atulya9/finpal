import type { MerchantPreferenceStatus } from './db/merchantPreferences'
import type { TxKind } from './types'

export function differsFromPreference(
  pref: MerchantPreferenceStatus['preference'],
  current: { name: string; category: string; labels: string[]; kind: TxKind; ignored: boolean },
): boolean {
  if (!pref) return true
  const labels = (names: string[]) =>
    JSON.stringify([...new Set(names.map((name) => name.toLowerCase()))].sort())
  return (
    (pref.name?.trim() || null) !== (current.name.trim() || null) ||
    (pref.category || null) !== (current.category || null) ||
    labels(pref.labels) !== labels(current.labels) ||
    pref.kind !== current.kind ||
    pref.ignored !== current.ignored
  )
}

export function pastCountText(count: number): string {
  return `${count} past transaction${count === 1 ? '' : 's'}`
}
