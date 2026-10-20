import { reloadAppAsync } from 'expo'
import * as Crypto from 'expo-crypto'
import * as DocumentPicker from 'expo-document-picker'
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { backupDatabaseAsync, deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import { parseAppSettings } from '../appSettings'
import { beginRestore, closeDbForRestore, getDb, migrate, waitForDbIdle } from '../db/client'
import { SCHEMA_VERSION } from '../db/schema'
import { loadSettings, saveSettings } from '../storage'
import { BACKUP_FILE_EXTENSION, BackupError, backupFileName, createBackup, openBackup, type BackupContents } from './format'
import { BACKUP_TABLE_LABELS, MAX_BACKUP_FILE_BYTES, type BackupPreview } from './messages'
import { toRollbackJournalImage } from './sqliteImage'

type OnProgress = (fraction: number) => void
type BackupOptions = { passphrase?: string; onProgress?: OnProgress }
export type PickedBackupFile = { name: string; bytes: Uint8Array }

export async function buildBackupFile(options: BackupOptions): Promise<{ name: string; bytes: Uint8Array }> {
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
      ...(options.passphrase !== undefined ? { randomBytes: (n: number) => Crypto.getRandomBytes(n) } : {}),
      onProgress: options.onProgress,
    })
  } finally {
    dbBytes.fill(0)
    image?.fill(0)
  }
  return { name: backupFileName(createdAt), bytes }
}

export async function shareBackup(options: BackupOptions): Promise<void> {
  const { name, bytes } = await buildBackupFile(options)
  cleanupOldBackupFiles()
  const file = new File(Paths.cache, name)
  file.write(bytes)
  // Android targets may still be reading after the share sheet resolves.
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/octet-stream',
    dialogTitle: 'Save Finpal backup',
    UTI: 'public.data',
  })
}

/** Android: let the user choose a SAF folder before doing any backup work. */
export async function saveBackupToFolder(options: BackupOptions): Promise<{ name: string; folderName: string } | null> {
  let dir: Directory
  try {
    dir = await Directory.pickDirectoryAsync()
  } catch (error) {
    // Expo's Android PickerCancelledException rejects with this code.
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ERR_PICKER_CANCELLED') return null
    throw error
  }
  if (!dir) return null
  const { name, bytes } = await buildBackupFile(options)
  try {
    // SAF creates a unique name on collision; never open an existing file to overwrite it.
    const file = dir.createFile(name, 'application/octet-stream')
    file.write(bytes)
    return { name, folderName: dir.name }
  } finally {
    bytes.fill(0)
  }
}

/** Remove previous exports, never the file just handed to another app. */
export function cleanupOldBackupFiles(): void {
  try {
    for (const file of Paths.cache.list()) {
      if (file instanceof File && file.name.startsWith('finpal-backup-') && file.name.endsWith(BACKUP_FILE_EXTENSION)) {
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
    const tooLarge = () => new BackupError('not-a-backup', 'This file is too large to be a Finpal backup.')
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

function corruptDatabase(): BackupError {
  return new BackupError('wrong-passphrase-or-corrupt', 'The backup database is damaged.')
}

async function deserializeBackup(dbBytes: Uint8Array): Promise<SQLiteDatabase> {
  let image: Uint8Array | undefined
  try {
    image = toRollbackJournalImage(dbBytes)
    return await deserializeDatabaseAsync(image)
  } catch {
    throw corruptDatabase()
  } finally {
    image?.fill(0)
  }
}

async function validateLedger(db: SQLiteDatabase): Promise<void> {
  const integrity = await db.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check')
  if (integrity?.integrity_check !== 'ok') throw corruptDatabase()
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  const coreTables = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('transactions', 'accounts', 'categories')",
  )
  if (!version || version.user_version < 1 || version.user_version > SCHEMA_VERSION || coreTables?.n !== 3) {
    throw new BackupError('wrong-passphrase-or-corrupt', 'This backup does not contain a Finpal ledger.')
  }
}

export async function previewBackup(file: Uint8Array, passphrase?: string, onProgress?: OnProgress) {
  const { header, contents } = await openBackup({ file, passphrase, maxSchemaVersion: SCHEMA_VERSION, onProgress })
  try {
    const db = await deserializeBackup(contents.dbBytes)
    try {
      await validateLedger(db)
      const counts = {} as BackupPreview['counts']
      for (const table of Object.keys(BACKUP_TABLE_LABELS) as (keyof typeof BACKUP_TABLE_LABELS)[]) {
        let sourceTable: string = table
        let exists = await db.getFirstAsync(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", table,
        )
        if (!exists && table === 'sms_events') {
          sourceTable = 'sms_messages'
          exists = await db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", sourceTable)
        }
        const row = exists ? await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sourceTable}`) : null
        counts[table] = row?.n ?? 0
      }
      const dates = counts.transactions > 0
        ? await db.getFirstAsync<{ firstDate: string | null; lastDate: string | null }>(
          'SELECT MIN(received_at) AS firstDate, MAX(received_at) AS lastDate FROM transactions',
        )
        : null
      const preview: BackupPreview = { counts, firstDate: dates?.firstDate ?? null, lastDate: dates?.lastDate ?? null }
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
  const mem = await deserializeBackup(contents.dbBytes)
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
    } catch {
      throw new BackupError('wrong-passphrase-or-corrupt', 'This backup could not be upgraded to this version of Finpal.')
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
            const rollback = await deserializeBackup(safety)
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
    await saveSettings(parseAppSettings(contents.settings))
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
