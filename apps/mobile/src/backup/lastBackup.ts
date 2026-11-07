import AsyncStorage from '@react-native-async-storage/async-storage'
import { type LastBackup } from './status'

const STORAGE_KEY = 'finpal-last-backup'

function parseLastBackup(raw: string): LastBackup | null {
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const at = (value as { at?: unknown }).at
  const destination = (value as { destination?: unknown }).destination
  if (typeof at !== 'string' || Number.isNaN(new Date(at).getTime())) return null
  if (destination !== 'drive' && destination !== 'file') return null
  return { at, destination }
}

/** Timestamp and destination only — never backup contents. Failures return null. */
export async function loadLastBackup(): Promise<LastBackup | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return parseLastBackup(raw)
  } catch {
    return null
  }
}

/** Failures are swallowed. A missed record only affects the status line. */
export async function saveLastBackup(record: LastBackup): Promise<void> {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        at: record.at,
        destination: record.destination,
      }),
    )
  } catch {
    // The file or Drive copy is already saved.
  }
}

/** Forget a remembered Drive backup, e.g. after disconnecting that account. */
export async function clearLastBackup(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY)
  } catch {
    // The status line falls back to the live Drive list.
  }
}
