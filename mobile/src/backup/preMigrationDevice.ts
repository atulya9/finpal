import { Directory, File, Paths } from 'expo-file-system'
import { backupDatabaseAsync, deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import { setMigrationHooks } from '../db/client'
import { loadSettings } from '../storage'
import {
  createPreMigrationHooks,
  PRE_MIGRATION_DIRECTORY,
  type PreMigrationFiles,
} from './preMigration'

function preMigrationDirectory(): Directory {
  const directory = new Directory(Paths.document, PRE_MIGRATION_DIRECTORY)
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true })
  return directory
}

function preMigrationFiles(): PreMigrationFiles {
  return {
    list() {
      return preMigrationDirectory()
        .list()
        .flatMap((entry) => (entry instanceof File ? [entry.name] : []))
    },
    write(name, bytes) {
      const directory = preMigrationDirectory()
      const file = new File(directory, name)
      if (!file.exists) file.create()
      file.write(bytes)
    },
    read(name) {
      return new File(preMigrationDirectory(), name).bytes()
    },
    remove(name) {
      new File(preMigrationDirectory(), name).delete()
    },
  }
}

let installed = false

/** Call before anything can open the ledger, including a headless start. */
export function installPreMigrationHooks(): void {
  if (installed) return
  installed = true
  setMigrationHooks(
    createPreMigrationHooks({
      serialize: (db: SQLiteDatabase) => db.serializeAsync(),
      loadSettings: () => loadSettings(),
      now: () => new Date(),
      files: preMigrationFiles(),
      deserialize: (bytes) => deserializeDatabaseAsync(bytes),
      copyDatabase: (source, dest) =>
        backupDatabaseAsync({ sourceDatabase: source, destDatabase: dest }),
    }),
  )
}

installPreMigrationHooks()
