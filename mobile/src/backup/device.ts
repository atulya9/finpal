import { reloadAppAsync } from 'expo'
import * as Crypto from 'expo-crypto'
import * as DocumentPicker from 'expo-document-picker'
import { Directory, File, Paths } from 'expo-file-system'
import { backupDatabaseAsync, deserializeDatabaseAsync } from 'expo-sqlite'
import { parseAppSettings } from '../appSettings'
import { beginRestore, closeDbForRestore, getDb, migrate, waitForDbIdle } from '../db/client'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { loadSettings, saveSettings } from '../storage'
import { BackupFolderError, type BackupFolder } from './autoBackup'
import { stopScheduledBackups } from './autoBackupSettings'
import {
  BACKUP_FILE_EXTENSION,
  BackupError,
  backupFileName,
  createBackup,
  openBackup,
  type BackupContents,
} from './format'
import { corruptDatabase, deserializeBackup, validateLedger } from './ledger'
import { BACKUP_TABLE_LABELS, MAX_BACKUP_FILE_BYTES, type BackupPreview } from './messages'
import { toRollbackJournalImage } from './sqliteImage'

type OnProgress = (fraction: number) => void
type BackupOptions = { passphrase?: string; onProgress?: OnProgress }
export type PickedBackupFile = { name: string; bytes: Uint8Array }

export async function buildBackupFile(
  options: BackupOptions,
): Promise<{ name: string; bytes: Uint8Array }> {
  const db = await getDb()
  const dbBytes = await db.serializeAsync()
  const createdAt = new Date()
  let image: Uint8Array | undefined
  let bytes: Uint8Array
  try {
    image = toRollbackJournalImage(dbBytes)
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
    const settings = await loadSettings()
    bytes = await createBackup({
      dbBytes: image,
      settings,
      schemaVersion: version?.user_version ?? 0,
      passphrase: options.passphrase,
      createdAt: createdAt.toISOString(),
      ...(options.passphrase !== undefined
        ? { randomBytes: (n: number) => Crypto.getRandomBytes(n) }
        : {}),
      onProgress: options.onProgress,
    })
  } finally {
    dbBytes.fill(0)
    image?.fill(0)
  }
  return { name: backupFileName(createdAt), bytes }
}

/** Android: the user picks a folder once; the grant persists across launches. Null if cancelled. */
export async function pickBackupFolder(): Promise<BackupFolder | null> {
  let dir: Directory
  try {
    dir = await Directory.pickDirectoryAsync()
  } catch (error) {
    // Expo's Android PickerCancelledException rejects with this code.
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ERR_PICKER_CANCELLED'
    )
      return null
    throw error
  }
  if (!dir) return null
  return { uri: dir.uri, name: dir.name }
}

const KEEP_FOLDER_BACKUPS = 5

function isFinpalBackupName(name: string): boolean {
  return name.startsWith('finpal-backup-') && name.endsWith(BACKUP_FILE_EXTENSION)
}

/** Keep the newest backups Finpal wrote; never touch other files in the folder. */
export function pruneFolderBackups(dir: Directory, keep = KEEP_FOLDER_BACKUPS): void {
  try {
    const backups = dir
      .list()
      .filter((entry): entry is File => entry instanceof File && isFinpalBackupName(entry.name))
      .map((file) => ({ file, time: file.modificationTime ?? 0 }))
      .sort((a, b) => b.time - a.time || b.file.name.localeCompare(a.file.name))
    for (const { file } of backups.slice(keep)) {
      try {
        file.delete()
      } catch {
        // Pruning is best-effort.
      }
    }
  } catch {
    // Pruning is best-effort.
  }
}

export async function backupToFolder(
  folder: BackupFolder | null,
  options: BackupOptions & {
    /** Wraps only the ledger snapshot (e.g. trackDbWork). */
    trackBuild?: <T>(fn: () => Promise<T>) => Promise<T>
    /** Checked after the file is built; throw to stop before anything is written. */
    beforeWrite?: () => Promise<void>
  },
): Promise<{ name: string }> {
  if (!folder) throw new BackupFolderError()
  let dir: Directory
  try {
    dir = new Directory(folder.uri)
    if (!dir.exists) throw new BackupFolderError()
  } catch {
    throw new BackupFolderError()
  }
  const build = () =>
    buildBackupFile({ passphrase: options.passphrase, onProgress: options.onProgress })
  const { name, bytes } = await (options.trackBuild ? options.trackBuild(build) : build())
  try {
    await options.beforeWrite?.()
    try {
      // SAF creates a unique name on collision; never open an existing file to overwrite it.
      dir.createFile(name, 'application/octet-stream').write(bytes)
    } catch {
      throw new BackupFolderError()
    }
  } finally {
    bytes.fill(0)
  }
  pruneFolderBackups(dir)
  return { name }
}

/** Remove previous exports, never the file just handed to another app. */
export function cleanupOldBackupFiles(): void {
  try {
    for (const file of Paths.cache.list()) {
      if (
        file instanceof File &&
        file.name.startsWith('finpal-backup-') &&
        file.name.endsWith(BACKUP_FILE_EXTENSION)
      ) {
        deleteCacheFile(file)
      }
    }
  } catch {
    // Cache cleanup is best-effort.
  }
}

export async function pickBackupFile(): Promise<PickedBackupFile | null> {
  // The document picker already reads phone storage, including backups saved to a SAF folder.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true })
  if (result.canceled) return null
  const asset = result.assets[0]
  const file = new File(asset.uri)
  try {
    const tooLarge = () =>
      new BackupError('not-a-backup', 'This file is too large to be a Finpal backup.')
    if (asset.size !== undefined && asset.size > MAX_BACKUP_FILE_BYTES) throw tooLarge()
    const bytes = await file.bytes()
    if (bytes.length > MAX_BACKUP_FILE_BYTES) throw tooLarge()
    return { name: asset.name, bytes }
  } finally {
    deleteCacheFile(file)
  }
}

function deleteCacheFile(file: File): void {
  try {
    file.delete()
  } catch {
    // The OS may already have removed the temporary file.
  }
}

export async function previewBackup(
  file: Uint8Array,
  passphrase?: string,
  onProgress?: OnProgress,
) {
  const { header, contents } = await openBackup({
    file,
    passphrase,
    maxSchemaVersion: SCHEMA_VERSION,
    minSchemaVersion: BASELINE_SCHEMA_VERSION,
    onProgress,
  })
  try {
    const db = await deserializeBackup(contents.dbBytes, deserializeDatabaseAsync)
    try {
      await validateLedger(db)
      const counts = {} as BackupPreview['counts']
      for (const table of Object.keys(
        BACKUP_TABLE_LABELS,
      ) as (keyof typeof BACKUP_TABLE_LABELS)[]) {
        const exists = await db.getFirstAsync(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
          table,
        )
        const row = exists
          ? await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)
          : null
        counts[table] = row?.n ?? 0
      }
      const dates =
        counts.transactions > 0
          ? await db.getFirstAsync<{ firstDate: string | null; lastDate: string | null }>(
              'SELECT MIN(received_at) AS firstDate, MAX(received_at) AS lastDate FROM transactions',
            )
          : null
      const preview: BackupPreview = {
        counts,
        firstDate: dates?.firstDate ?? null,
        lastDate: dates?.lastDate ?? null,
      }
      return { header, contents, preview }
    } finally {
      await db.closeAsync()
    }
  } catch (error) {
    contents.dbBytes.fill(0)
    if (error instanceof BackupError) throw error
    throw corruptDatabase()
  }
}

export async function restoreBackup(contents: BackupContents): Promise<{ reloaded: false } | void> {
  const mem = await deserializeBackup(contents.dbBytes, deserializeDatabaseAsync)
  try {
    try {
      await validateLedger(mem)
    } catch (error) {
      if (error instanceof BackupError) throw error
      throw corruptDatabase()
    }
    try {
      await migrate(mem)
      const version = await mem.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
      if (version?.user_version !== SCHEMA_VERSION) throw new Error('Incomplete migration')
    } catch (error) {
      if (error instanceof BackupError) throw error
      if (error instanceof Error && error.name === 'SchemaError') {
        throw new BackupError('migration-failed', error.message)
      }
      throw new BackupError(
        'wrong-passphrase-or-corrupt',
        'This backup could not be upgraded to this version of Finpal.',
      )
    }
    const main = await getDb()
    const cancelRestore = beginRestore()
    try {
      await waitForDbIdle()
      const safety = await main.serializeAsync()
      try {
        try {
          await backupDatabaseAsync({ sourceDatabase: mem, destDatabase: main })
        } catch (error) {
          try {
            const rollback = await deserializeBackup(safety, deserializeDatabaseAsync)
            try {
              await backupDatabaseAsync({ sourceDatabase: rollback, destDatabase: main })
            } finally {
              await rollback.closeAsync()
            }
          } catch {
            // Best-effort rollback; preserve the original restore error.
          }
          throw error
        }
      } finally {
        safety.fill(0)
      }
      try {
        await stopScheduledBackups('restore')
      } catch {
        // The ledger is already replaced; disabling scheduling is best-effort.
      }
    } catch (error) {
      cancelRestore()
      throw error
    }
  } finally {
    try {
      await mem.closeAsync()
    } catch {
      console.warn('Could not close the backup database.')
    }
  }
  try {
    const restored = parseAppSettings(contents.settings)
    // The debug log is this phone's choice. A backup must not turn uploads on or off.
    // So is the lock: it asks this phone's biometrics, whatever the backup's phone had.
    let debugLog = false
    let biometricLock = false
    try {
      const current = await loadSettings()
      debugLog = current.debugLog
      biometricLock = current.biometricLock
    } catch {
      debugLog = false
      // This phone's choice is unknown, so take the backup's rather than drop a lock.
      biometricLock = restored.biometricLock
    }
    await saveSettings({ ...restored, debugLog, biometricLock })
  } catch {
    console.warn('Could not restore app settings; reloading the restored ledger.')
  }
  try {
    await closeDbForRestore()
  } catch {
    console.warn('Could not close the ledger; reloading the restored ledger.')
  }
  try {
    await reloadAppAsync()
  } catch {
    // The ledger is already replaced. Keep access blocked until a full restart.
    return { reloaded: false }
  }
}
