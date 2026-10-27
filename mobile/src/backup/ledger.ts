import type { SQLiteDatabase } from 'expo-sqlite'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { BackupError, PRE_RELEASE_BACKUP_MESSAGE } from './format'
import { toRollbackJournalImage } from './sqliteImage'

export function corruptDatabase(): BackupError {
  return new BackupError('wrong-passphrase-or-corrupt', 'The backup database is damaged.')
}

/** Open a serialized ledger image. Rejects anything that is not a SQLite database. */
export async function deserializeBackup(
  dbBytes: Uint8Array,
  deserialize: (bytes: Uint8Array) => Promise<SQLiteDatabase>,
): Promise<SQLiteDatabase> {
  let image: Uint8Array | undefined
  try {
    image = toRollbackJournalImage(dbBytes)
    return await deserialize(image)
  } catch {
    throw corruptDatabase()
  } finally {
    image?.fill(0)
  }
}

/** Integrity, core tables, and a schema version this build can open. Returns user_version. */
export async function validateLedger(db: SQLiteDatabase): Promise<number> {
  const integrity = await db.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check')
  if (integrity?.integrity_check !== 'ok') throw corruptDatabase()
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  const coreTables = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('transactions', 'accounts', 'categories')",
  )
  if (!version || coreTables?.n !== 3) {
    throw new BackupError(
      'wrong-passphrase-or-corrupt',
      'This backup does not contain a Finpal ledger.',
    )
  }
  if (version.user_version < BASELINE_SCHEMA_VERSION) {
    throw new BackupError('pre-release', PRE_RELEASE_BACKUP_MESSAGE)
  }
  if (version.user_version > SCHEMA_VERSION) {
    throw new BackupError(
      'wrong-passphrase-or-corrupt',
      'This backup does not contain a Finpal ledger.',
    )
  }
  return version.user_version
}
