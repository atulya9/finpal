import type { SQLiteDatabase } from 'expo-sqlite'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from '../db/schema'
import { BackupError, createBackup, openBackup } from './format'
import { deserializeBackup, validateLedger } from './ledger'
import { toRollbackJournalImage } from './sqliteImage'

export const PRE_MIGRATION_DIRECTORY = 'pre-migration'
const PRE_MIGRATION_KEEP = 3
const PRE_MIGRATION_FILE = /^finpal-v(\d+)-(\d{8}T\d{9}Z)\.finpal$/

export type PreMigrationFiles = {
  list(): Promise<readonly string[]> | readonly string[]
  write(name: string, bytes: Uint8Array): Promise<void> | void
  read(name: string): Promise<Uint8Array> | Uint8Array
  remove(name: string): Promise<void> | void
}

export type PreMigrationDeps = {
  serialize(db: SQLiteDatabase): Promise<Uint8Array>
  loadSettings(): Promise<unknown>
  now(): Date
  files: PreMigrationFiles
  deserialize(bytes: Uint8Array): Promise<SQLiteDatabase>
  /** Copy `source` onto `dest` (the open main ledger). */
  copyDatabase(source: SQLiteDatabase, dest: SQLiteDatabase): Promise<void>
}

function wrongLedger(): BackupError {
  return new BackupError(
    'wrong-passphrase-or-corrupt',
    'This backup does not contain a Finpal ledger.',
  )
}

/** `finpal-v20-20261020T101500123Z.finpal` — the stamp sorts oldest to newest. */
export function preMigrationFileName(fromVersion: number, createdAt: Date): string {
  const pad = (value: number, width = 2) => String(value).padStart(width, '0')
  const stamp = [
    String(createdAt.getUTCFullYear()).padStart(4, '0'),
    pad(createdAt.getUTCMonth() + 1),
    pad(createdAt.getUTCDate()),
    'T',
    pad(createdAt.getUTCHours()),
    pad(createdAt.getUTCMinutes()),
    pad(createdAt.getUTCSeconds()),
    pad(createdAt.getUTCMilliseconds(), 3),
    'Z',
  ].join('')
  return `finpal-v${fromVersion}-${stamp}.finpal`
}

async function retainNewest(files: PreMigrationFiles, current: string): Promise<void> {
  const names = [...(await files.list())].filter((name) => PRE_MIGRATION_FILE.test(name))
  const ranked = names
    .map((name) => {
      const match = PRE_MIGRATION_FILE.exec(name)!
      return { name, version: Number(match[1]), stamp: match[2]! }
    })
    .sort((a, b) => (a.stamp < b.stamp ? 1 : a.stamp > b.stamp ? -1 : a.name < b.name ? -1 : 1))
  // Repeated failed upgrades back up a half-upgraded ledger; never prune the
  // newest copy of the oldest version, which may be the only clean one.
  const oldest = Math.min(...ranked.map((file) => file.version))
  const keep = new Set<string>([
    current,
    ranked.find((file) => file.version === oldest)?.name ?? current,
  ])
  for (const file of ranked) {
    if (keep.size >= PRE_MIGRATION_KEEP) break
    keep.add(file.name)
  }
  for (const file of ranked) {
    if (keep.has(file.name)) continue
    try {
      await files.remove(file.name)
    } catch {
      // Pruning is best-effort; the new backup is already written.
    }
  }
}

/**
 * Backup the ledger before pending migrations and copy that backup back if a
 * step throws. The file name from `beforeMigrate` is what `onMigrationFailed`
 * reads — a later run must not guess.
 */
export function createPreMigrationHooks(deps: PreMigrationDeps): {
  beforeMigrate(db: SQLiteDatabase, fromVersion: number): Promise<void>
  onMigrationFailed(db: SQLiteDatabase, fromVersion: number, error: unknown): Promise<void>
} {
  let backupName: string | null = null
  return {
    async beforeMigrate(db, from) {
      const createdAt = deps.now()
      const dbBytes = await deps.serialize(db)
      let image: Uint8Array | undefined
      let bytes: Uint8Array | undefined
      const name = preMigrationFileName(from, createdAt)
      try {
        image = toRollbackJournalImage(dbBytes)
        bytes = await createBackup({
          dbBytes: image,
          settings: await deps.loadSettings(),
          schemaVersion: from,
          createdAt: createdAt.toISOString(),
        })
        await deps.files.write(name, bytes)
        backupName = name
      } finally {
        dbBytes.fill(0)
        image?.fill(0)
        bytes?.fill(0)
      }
      try {
        await retainNewest(deps.files, name)
      } catch {
        // Listing old backups must not block the upgrade.
      }
    },
    async onMigrationFailed(db, from) {
      if (backupName === null) throw new Error('No pre-migration backup to restore.')
      const fileBytes = await deps.files.read(backupName)
      let dbBytes: Uint8Array | undefined
      let mem: SQLiteDatabase | undefined
      try {
        const opened = await openBackup({
          file: fileBytes,
          maxSchemaVersion: SCHEMA_VERSION,
          minSchemaVersion: BASELINE_SCHEMA_VERSION,
        })
        dbBytes = opened.contents.dbBytes
        if (opened.header.schemaVersion !== from) throw wrongLedger()
        mem = await deserializeBackup(dbBytes, deps.deserialize)
        if ((await validateLedger(mem)) !== from) throw wrongLedger()
        await deps.copyDatabase(mem, db)
      } finally {
        fileBytes.fill(0)
        dbBytes?.fill(0)
        if (mem) {
          try {
            await mem.closeAsync()
          } catch {
            // Keep the restore error.
          }
        }
      }
    },
  }
}
