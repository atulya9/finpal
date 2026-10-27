import AsyncStorage from '@react-native-async-storage/async-storage'
import { DEFAULT_AUTO_BACKUP_STATE, parseAutoBackupState, type AutoBackupState } from './autoBackup'

// Separate from AppSettings: this record must not travel with a backup.
const STORAGE_KEY = 'finpal-auto-backup'
const listeners = new Set<(state: AutoBackupState) => void>()
let stateWrite: Promise<unknown> = Promise.resolve()

export async function loadAutoBackupState(): Promise<AutoBackupState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    return parseAutoBackupState(raw ? JSON.parse(raw) : null)
  } catch {
    return { ...DEFAULT_AUTO_BACKUP_STATE }
  }
}

export function updateAutoBackupState(patch: Partial<AutoBackupState>): Promise<void> {
  const run = stateWrite.then(async () => {
    const next = parseAutoBackupState({ ...(await loadAutoBackupState()), ...patch })
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    for (const listener of listeners) {
      try {
        listener(next)
      } catch {
        // A subscriber must not break the write queue.
      }
    }
  })
  stateWrite = run.catch(() => {})
  return run
}

export function subscribeAutoBackupState(listener: (state: AutoBackupState) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
