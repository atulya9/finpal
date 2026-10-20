/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { File, Paths } from 'expo-file-system'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, parseAppSettings } from '../appSettings'
import { SCHEMA_SQL, SCHEMA_VERSION } from '../db/schema'
import { buildBackupFile, cleanupOldBackupFiles, pickBackupFile, previewBackup, restoreBackup, saveBackupToFolder, shareBackup } from './device'
import * as format from './format'
import { MAX_BACKUP_FILE_BYTES } from './messages'

const mocks = vi.hoisted(() => ({
  reload: vi.fn(),
  randomBytes: vi.fn(),
  pick: vi.fn(),
  pickDirectory: vi.fn(),
  share: vi.fn(),
  deserialize: vi.fn(),
  backup: vi.fn(),
  getDb: vi.fn(),
  beginRestore: vi.fn(),
  cancelRestore: vi.fn(),
  closeDb: vi.fn(),
  migrate: vi.fn(),
  waitForDbIdle: vi.fn(),
  loadSettings: vi.fn(),
  saveSettings: vi.fn(),
  listCache: vi.fn(),
  readFile: vi.fn(),
  files: [] as { uri: string; name: string; write: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> }[],
}))

vi.mock('expo', () => ({ reloadAppAsync: mocks.reload }))
vi.mock('expo-crypto', () => ({ getRandomBytes: mocks.randomBytes }))
vi.mock('expo-document-picker', () => ({ getDocumentAsync: mocks.pick }))
vi.mock('expo-sharing', () => ({ shareAsync: mocks.share }))
vi.mock('expo-sqlite', () => ({ deserializeDatabaseAsync: mocks.deserialize, backupDatabaseAsync: mocks.backup }))
vi.mock('../db/client', () => ({
  getDb: mocks.getDb, beginRestore: mocks.beginRestore, closeDbForRestore: mocks.closeDb,
  migrate: mocks.migrate, waitForDbIdle: mocks.waitForDbIdle,
}))
vi.mock('../db/legacy', () => ({ importLegacyIfNeeded: async () => {} }))
vi.mock('../db/promote', () => ({ promoteLabelsToCategories: async () => {} }))
vi.mock('../storage', () => ({ loadSettings: mocks.loadSettings, saveSettings: mocks.saveSettings }))
vi.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache', list: mocks.listCache } },
  Directory: class {
    static pickDirectoryAsync = mocks.pickDirectory
  },
  File: class {
    uri: string
    name: string
    bytes = mocks.readFile
    write = vi.fn()
    delete = vi.fn()
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join('/')
      this.name = this.uri.split('/').at(-1)!
      mocks.files.push(this)
    }
  },
}))

function image(marker = 123): Uint8Array {
  const bytes = new Uint8Array(100)
  bytes.set(new TextEncoder().encode('SQLite format 3\0'))
  bytes[18] = 2
  bytes[19] = 2
  bytes[50] = marker
  return bytes
}

function database() {
  return {
    serializeAsync: vi.fn(),
    getFirstAsync: vi.fn(),
    closeAsync: vi.fn().mockResolvedValue(undefined),
  }
}

let main: ReturnType<typeof database>
let mem: ReturnType<typeof database>
let rollback: ReturnType<typeof database>
let contents: format.BackupContents
let safety: Uint8Array
let deserialized: Uint8Array[]
let databases: DatabaseSync[]

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  mocks.files.length = 0
  databases = []
  mocks.listCache.mockReturnValue([])
  main = database()
  mem = database()
  rollback = database()
  safety = image(42)
  contents = { dbBytes: image(), settings: { appearance: 'dark', amoled: true, extra: 'discarded' } }
  main.serializeAsync.mockResolvedValue(safety)
  main.getFirstAsync.mockResolvedValue({ user_version: SCHEMA_VERSION })
  mem.getFirstAsync.mockImplementation(async (sql: string) => {
    if (sql === 'PRAGMA integrity_check') return { integrity_check: 'ok' }
    if (sql === 'PRAGMA user_version') return { user_version: SCHEMA_VERSION }
    return { n: 3 }
  })
  mocks.getDb.mockResolvedValue(main)
  mocks.beginRestore.mockReturnValue(mocks.cancelRestore)
  mocks.loadSettings.mockResolvedValue(DEFAULT_SETTINGS)
  deserialized = []
  mocks.deserialize.mockImplementation(async (bytes: Uint8Array) => {
    deserialized.push(bytes.slice())
    return deserialized.length === 1 ? mem : rollback
  })
})
afterEach(() => {
  for (const db of databases) if (db.isOpen) db.close()
  vi.restoreAllMocks()
})

function sqliteDatabase() {
  const sqlite = new DatabaseSync(':memory:')
  databases.push(sqlite)
  const db = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
    closeAsync: async () => sqlite.close(),
  } as unknown as SQLiteDatabase
  mocks.deserialize.mockResolvedValueOnce(db)
  return { sqlite, db }
}

describe('restoreBackup', () => {
  it('attempts rollback after a failed copy, rethrows the original error, and does not reload', async () => {
    const failure = new Error('copy failed')
    const original = contents.dbBytes.slice()
    mocks.backup.mockRejectedValueOnce(failure)

    await expect(restoreBackup(contents)).rejects.toBe(failure)

    expect(mocks.backup.mock.calls).toEqual([
      [{ sourceDatabase: mem, destDatabase: main }],
      [{ sourceDatabase: rollback, destDatabase: main }],
    ])
    expect(deserialized.map((bytes) => Array.from(bytes.subarray(18, 20)))).toEqual([[1, 1], [1, 1]])
    expect(deserialized.map((bytes) => bytes[50])).toEqual([123, 42])
    expect(contents.dbBytes).toEqual(original)
    for (const [bytes] of mocks.deserialize.mock.calls) expect(bytes.every((byte: number) => byte === 0)).toBe(true)
    expect(safety.every((byte) => byte === 0)).toBe(true)
    expect(mem.closeAsync).toHaveBeenCalledOnce()
    expect(rollback.closeAsync).toHaveBeenCalledOnce()
    expect(mocks.beginRestore).toHaveBeenCalledOnce()
    expect(mocks.beginRestore.mock.invocationCallOrder[0]).toBeLessThan(mocks.waitForDbIdle.mock.invocationCallOrder[0])
    expect(mocks.waitForDbIdle.mock.invocationCallOrder[0]).toBeLessThan(main.serializeAsync.mock.invocationCallOrder[0])
    expect(mocks.beginRestore.mock.invocationCallOrder[0]).toBeLessThan(mocks.backup.mock.invocationCallOrder[0])
    expect(mocks.cancelRestore).toHaveBeenCalledOnce()
    expect(mocks.saveSettings).not.toHaveBeenCalled()
    expect(mocks.closeDb).not.toHaveBeenCalled()
    expect(mocks.reload).not.toHaveBeenCalled()
  })

  it('preserves the copy error and releases the guard even if rollback also fails', async () => {
    const failure = new Error('copy failed')
    mocks.backup.mockRejectedValueOnce(failure).mockRejectedValueOnce(new Error('rollback failed'))
    await expect(restoreBackup(contents)).rejects.toBe(failure)
    expect(mocks.backup).toHaveBeenCalledTimes(2)
    expect(mocks.cancelRestore).toHaveBeenCalledOnce()
    expect(mocks.reload).not.toHaveBeenCalled()
  })

  it('releases the restore lock on an idle timeout without taking a snapshot or copying', async () => {
    const busy = new Error('Finpal is busy; try again')
    mocks.waitForDbIdle.mockRejectedValue(busy)
    await expect(restoreBackup(contents)).rejects.toBe(busy)
    expect(mocks.cancelRestore).toHaveBeenCalledOnce()
    expect(main.serializeAsync).not.toHaveBeenCalled()
    expect(mocks.backup).not.toHaveBeenCalled()
    expect(mocks.reload).not.toHaveBeenCalled()
  })

  it('releases the restore lock if the safety snapshot fails', async () => {
    main.serializeAsync.mockRejectedValue(new Error('snapshot failed'))
    await expect(restoreBackup(contents)).rejects.toThrow('snapshot failed')
    expect(mocks.cancelRestore).toHaveBeenCalledOnce()
    expect(mocks.backup).not.toHaveBeenCalled()
  })

  it.each(['throws', 'incomplete'])('rejects a failed migration (%s) before accessing the main ledger', async (failure) => {
    if (failure === 'throws') mocks.migrate.mockRejectedValue(new Error('migration failed'))
    else mocks.migrate.mockImplementation(async () => {
      mem.getFirstAsync.mockResolvedValue({ user_version: SCHEMA_VERSION - 1 })
    })
    await expect(restoreBackup(contents)).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt', message: 'This backup could not be upgraded to this version of Finpal.',
    })
    expect(mocks.getDb).not.toHaveBeenCalled()
    expect(mocks.beginRestore).not.toHaveBeenCalled()
    expect(mocks.backup).not.toHaveBeenCalled()
    expect(mem.closeAsync).toHaveBeenCalledOnce()
  })

  it('returns a restart-only result without releasing the lock when reload rejects after replacement', async () => {
    mocks.reload.mockRejectedValue(new Error('reload unavailable'))
    await expect(restoreBackup(contents)).resolves.toEqual({ reloaded: false })
    expect(mocks.backup).toHaveBeenCalledExactlyOnceWith({ sourceDatabase: mem, destDatabase: main })
    expect(mocks.saveSettings).toHaveBeenCalledOnce()
    expect(mocks.closeDb).toHaveBeenCalledOnce()
    expect(mocks.cancelRestore).not.toHaveBeenCalled()
  })

  it.each(['bad-result', 'query-error'])('rejects failed integrity checks (%s) without touching the main ledger', async (failure) => {
    if (failure === 'bad-result') mem.getFirstAsync.mockResolvedValue({ integrity_check: 'damaged' })
    else mem.getFirstAsync.mockRejectedValue(new Error('invalid database'))
    await expect(restoreBackup(contents)).rejects.toMatchObject({
      name: 'BackupError', code: 'wrong-passphrase-or-corrupt',
    })
    expect(mem.getFirstAsync).toHaveBeenCalledWith('PRAGMA integrity_check')
    expect(mem.closeAsync).toHaveBeenCalledOnce()
    expect(mocks.getDb).not.toHaveBeenCalled()
    expect(main.serializeAsync).not.toHaveBeenCalled()
    expect(mocks.beginRestore).not.toHaveBeenCalled()
    expect(mocks.backup).not.toHaveBeenCalled()
    expect(mocks.saveSettings).not.toHaveBeenCalled()
    expect(mocks.reload).not.toHaveBeenCalled()
  })

  it.each(['none', 'settings', 'close', 'both', 'mem-close'])('reloads after a successful copy despite post-copy errors (%s)', async (failure) => {
    const sensitiveError = new Error('must not be logged')
    if (failure === 'settings' || failure === 'both') mocks.saveSettings.mockRejectedValue(sensitiveError)
    if (failure === 'close' || failure === 'both') mocks.closeDb.mockRejectedValue(sensitiveError)
    if (failure === 'mem-close') mem.closeAsync.mockRejectedValue(sensitiveError)

    await restoreBackup(contents)

    expect(mocks.backup).toHaveBeenCalledExactlyOnceWith({ sourceDatabase: mem, destDatabase: main })
    expect(mocks.saveSettings).toHaveBeenCalledExactlyOnceWith(parseAppSettings(contents.settings))
    expect(mocks.closeDb).toHaveBeenCalledOnce()
    expect(mocks.reload).toHaveBeenCalledOnce()
    expect(mocks.cancelRestore).not.toHaveBeenCalled()
    expect(safety.every((byte) => byte === 0)).toBe(true)
    expect(mocks.deserialize.mock.calls[0][0].every((byte: number) => byte === 0)).toBe(true)
    for (const call of vi.mocked(console.warn).mock.calls) {
      expect(call).toHaveLength(1)
      expect(call[0]).toEqual(expect.any(String))
      expect(call[0]).not.toContain(sensitiveError.message)
    }
    if (failure !== 'none') expect(console.warn).toHaveBeenCalled()
  })
})

describe('buildBackupFile', () => {
  it('builds a named backup without picking a folder, writing a file, or sharing', async () => {
    const bytes = new Uint8Array([7, 8, 9])
    const create = vi.spyOn(format, 'createBackup').mockResolvedValue(bytes)

    const result = await buildBackupFile({})

    expect(result).toEqual({ name: format.backupFileName(new Date(create.mock.calls[0][0].createdAt)), bytes })
    expect(result.name).toMatch(/^finpal-backup-.*\.finpal$/)
    expect(Array.from(bytes)).toEqual([7, 8, 9])
    expect(mocks.pickDirectory).not.toHaveBeenCalled()
    expect(mocks.listCache).not.toHaveBeenCalled()
    expect(mocks.files).toHaveLength(0)
    expect(mocks.share).not.toHaveBeenCalled()
  })
})

describe('share and cache files', () => {
  it.each([
    { mode: 'unencrypted', passphrase: undefined },
    { mode: 'encrypted', passphrase: 'a private passphrase' },
  ])('exports a portable image, wipes its plaintext copies, and retains the shared file ($mode)', async ({ passphrase }) => {
    let exportedImage: Uint8Array | undefined
    const exported = new Uint8Array([7, 8, 9])
    const create = vi.spyOn(format, 'createBackup').mockImplementation(async (input) => {
      exportedImage = input.dbBytes.slice()
      return exported
    })
    const previous = new File(Paths.cache, 'finpal-backup-old.finpal')
    mocks.listCache.mockReturnValue([previous])
    const onProgress = vi.fn()

    await shareBackup({ passphrase, onProgress })

    expect(Array.from(exportedImage!.subarray(18, 20))).toEqual([1, 1])
    expect(exportedImage![50]).toBe(42)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      settings: DEFAULT_SETTINGS, schemaVersion: SCHEMA_VERSION, passphrase, onProgress,
    }))
    expect(create.mock.calls[0][0].dbBytes.every((byte) => byte === 0)).toBe(true)
    expect(safety.every((byte) => byte === 0)).toBe(true)
    if (passphrase === undefined) {
      expect(create.mock.calls[0][0]).not.toHaveProperty('randomBytes')
      expect(mocks.randomBytes).not.toHaveBeenCalled()
    } else {
      create.mock.calls[0][0].randomBytes!(16)
      expect(mocks.randomBytes).toHaveBeenCalledExactlyOnceWith(16)
    }
    expect(previous.delete).toHaveBeenCalledOnce()
    const shared = mocks.files.at(-1)!
    expect(shared.write).toHaveBeenCalledWith(exported)
    expect(vi.mocked(previous.delete).mock.invocationCallOrder[0]).toBeLessThan(shared.write.mock.invocationCallOrder[0])
    expect(mocks.share).toHaveBeenCalledWith(shared.uri, {
      mimeType: 'application/octet-stream', dialogTitle: 'Save Finpal backup', UTI: 'public.data',
    })
    expect(shared.delete).not.toHaveBeenCalled()
  })

  it.each([
    { mode: 'unencrypted', passphrase: undefined },
    { mode: 'encrypted', passphrase: 'a private passphrase' },
  ])('wipes plaintext export copies if creation fails ($mode)', async ({ passphrase }) => {
    const create = vi.spyOn(format, 'createBackup').mockRejectedValue(new Error('creation failed'))
    await expect(shareBackup({ passphrase })).rejects.toThrow('creation failed')
    expect(safety.every((byte) => byte === 0)).toBe(true)
    expect(create.mock.calls[0][0].dbBytes.every((byte) => byte === 0)).toBe(true)
    expect(mocks.share).not.toHaveBeenCalled()
  })

  it('only cleans up Finpal export files and tolerates listing/deletion errors', () => {
    const old = new File(Paths.cache, 'finpal-backup-old.finpal')
    const undeletable = new File(Paths.cache, 'finpal-backup-busy.finpal')
    vi.mocked(undeletable.delete).mockImplementation(() => { throw new Error('busy') })
    const other = new File(Paths.cache, 'notes.finpal')
    const otherExtension = new File(Paths.cache, 'finpal-backup-notes.txt')
    const directory = { name: 'finpal-backup-folder.finpal', delete: vi.fn() }
    mocks.listCache.mockReturnValue([undeletable, old, other, otherExtension, directory])
    expect(() => cleanupOldBackupFiles()).not.toThrow()
    expect(old.delete).toHaveBeenCalledOnce()
    expect(undeletable.delete).toHaveBeenCalledOnce()
    expect(other.delete).not.toHaveBeenCalled()
    expect(otherExtension.delete).not.toHaveBeenCalled()
    expect(directory.delete).not.toHaveBeenCalled()
    mocks.listCache.mockImplementation(() => { throw new Error('unavailable') })
    expect(() => cleanupOldBackupFiles()).not.toThrow()
  })
})

describe('saveBackupToFolder', () => {
  it.each([undefined, 'a private passphrase'])('writes once into the picked folder and wipes the bytes (passphrase: %s)', async (passphrase) => {
    const bytes = new Uint8Array([7, 8, 9])
    const create = vi.spyOn(format, 'createBackup').mockResolvedValue(bytes)
    const written: Uint8Array[] = []
    const file = { write: vi.fn((value: Uint8Array) => { written.push(value.slice()) }) }
    const dir = { name: 'Documents', createFile: vi.fn().mockReturnValue(file) }
    mocks.pickDirectory.mockResolvedValue(dir)
    const onProgress = vi.fn()

    const result = await saveBackupToFolder({ passphrase, onProgress })

    expect(result).toEqual({ name: expect.stringMatching(/^finpal-backup-.*\.finpal$/), folderName: 'Documents' })
    expect(mocks.pickDirectory).toHaveBeenCalledExactlyOnceWith()
    expect(mocks.pickDirectory.mock.invocationCallOrder[0]).toBeLessThan(main.serializeAsync.mock.invocationCallOrder[0])
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ passphrase, onProgress }))
    expect(dir.createFile).toHaveBeenCalledExactlyOnceWith(result!.name, 'application/octet-stream')
    expect(file.write).toHaveBeenCalledExactlyOnceWith(bytes)
    expect(written).toEqual([new Uint8Array([7, 8, 9])])
    expect(bytes.every((byte) => byte === 0)).toBe(true)
    expect(mocks.listCache).not.toHaveBeenCalled()
    expect(mocks.files).toHaveLength(0)
    expect(mocks.share).not.toHaveBeenCalled()
  })

  it.each(['null', 'undefined', 'rejects', 'throws'])('returns null without building a backup when the picker cancels (%s)', async (cancellation) => {
    const create = vi.spyOn(format, 'createBackup')
    const error = Object.assign(new Error('The file picker was cancelled by the user'), { code: 'ERR_PICKER_CANCELLED' })
    if (cancellation === 'rejects') mocks.pickDirectory.mockRejectedValue(error)
    else if (cancellation === 'throws') mocks.pickDirectory.mockImplementation(() => { throw error })
    else mocks.pickDirectory.mockResolvedValue(cancellation === 'null' ? null : undefined)

    await expect(saveBackupToFolder({ passphrase: 'a private passphrase' })).resolves.toBeNull()

    expect(mocks.getDb).not.toHaveBeenCalled()
    expect(main.serializeAsync).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(mocks.files).toHaveLength(0)
    expect(mocks.share).not.toHaveBeenCalled()
  })

  it('surfaces picker errors other than cancellation', async () => {
    const failure = new Error('picker unavailable')
    mocks.pickDirectory.mockRejectedValue(failure)
    await expect(saveBackupToFolder({})).rejects.toBe(failure)
    expect(main.serializeAsync).not.toHaveBeenCalled()
  })

  it.each(['create', 'write'])('surfaces %s failures and still wipes the backup bytes', async (operation) => {
    const bytes = new Uint8Array([7, 8, 9])
    vi.spyOn(format, 'createBackup').mockResolvedValue(bytes)
    const failure = new Error(`${operation} failed`)
    const file = { write: vi.fn() }
    const dir = { name: 'Documents', createFile: vi.fn().mockReturnValue(file) }
    if (operation === 'create') dir.createFile.mockImplementation(() => { throw failure })
    else file.write.mockImplementation(() => { throw failure })
    mocks.pickDirectory.mockResolvedValue(dir)

    await expect(saveBackupToFolder({})).rejects.toBe(failure)

    expect(dir.createFile).toHaveBeenCalledOnce()
    expect(file.write).toHaveBeenCalledTimes(operation === 'write' ? 1 : 0)
    expect(bytes.every((byte) => byte === 0)).toBe(true)
    expect(mocks.share).not.toHaveBeenCalled()
  })
})

describe('pickBackupFile', () => {
  it('returns null when cancelled', async () => {
    mocks.pick.mockResolvedValue({ canceled: true })
    expect(await pickBackupFile()).toBeNull()
    expect(mocks.pick).toHaveBeenCalledWith({ type: '*/*', copyToCacheDirectory: true })
    expect(mocks.files).toHaveLength(0)
  })

  it('reads the picked copy and deletes it afterwards', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    mocks.pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/picked.finpal', name: 'backup.finpal' }] })
    mocks.readFile.mockResolvedValue(bytes)
    expect(await pickBackupFile()).toEqual({ name: 'backup.finpal', bytes })
    expect(mocks.files[0].delete).toHaveBeenCalledOnce()
  })

  it('deletes the picked copy even if reading fails', async () => {
    mocks.pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/picked.finpal', name: 'backup.finpal' }] })
    mocks.readFile.mockRejectedValue(new Error('read failed'))
    await expect(pickBackupFile()).rejects.toThrow('read failed')
    expect(mocks.files[0].delete).toHaveBeenCalledOnce()
  })

  it('rejects a known oversized file without reading its bytes', async () => {
    mocks.pick.mockResolvedValue({ canceled: false, assets: [{
      uri: 'file:///cache/large.finpal', name: 'large.finpal', size: MAX_BACKUP_FILE_BYTES + 1,
    }] })
    await expect(pickBackupFile()).rejects.toMatchObject({
      code: 'not-a-backup', message: 'This file is too large to be a Finpal backup.',
    })
    expect(mocks.readFile).not.toHaveBeenCalled()
    expect(mocks.files[0].delete).toHaveBeenCalledOnce()
  })

  it.each([undefined, 10])('rejects oversized read bytes even when the asset size is %s', async (size) => {
    mocks.pick.mockResolvedValue({ canceled: false, assets: [{
      uri: 'file:///cache/large.finpal', name: 'large.finpal', size,
    }] })
    mocks.readFile.mockResolvedValue(new Uint8Array(MAX_BACKUP_FILE_BYTES + 1))
    await expect(pickBackupFile()).rejects.toMatchObject({
      code: 'not-a-backup', message: 'This file is too large to be a Finpal backup.',
    })
    expect(mocks.readFile).toHaveBeenCalledOnce()
    expect(mocks.files[0].delete).toHaveBeenCalledOnce()
  })

  it('allows an asset whose size is exactly the limit', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    mocks.pick.mockResolvedValue({ canceled: false, assets: [{
      uri: 'file:///cache/backup.finpal', name: 'backup.finpal', size: MAX_BACKUP_FILE_BYTES,
    }] })
    mocks.readFile.mockResolvedValue(bytes)
    expect(await pickBackupFile()).toEqual({ name: 'backup.finpal', bytes })
  })
})

describe('previewBackup', () => {
  it.each([
    { mode: 'unencrypted', passphrase: undefined },
    { mode: 'encrypted', passphrase: 'a private passphrase' },
  ])('handles older schemas with missing tables and keeps the preview bytes until discarded ($mode)', async ({ passphrase }) => {
    const header = { createdAt: '2026-10-19T12:00:00.000Z' } as format.BackupHeader
    const open = vi.spyOn(format, 'openBackup').mockResolvedValue({ header, contents })
    mem.getFirstAsync.mockImplementation(async (sql: string, table?: string) => {
      if (sql === 'PRAGMA integrity_check') return { integrity_check: 'ok' }
      if (sql === 'PRAGMA user_version') return { user_version: 14 }
      if (sql.includes('name IN')) return { n: 3 }
      if (sql.includes('sqlite_master')) return ['transactions', 'accounts', 'categories', 'sms_messages'].includes(table!) ? { exists: 1 } : null
      if (sql.includes('COUNT(*)')) return { n: 2 }
      return { firstDate: '2026-10-01', lastDate: '2026-10-19' }
    })
    const original = contents.dbBytes.slice()
    const file = new Uint8Array()
    const onProgress = vi.fn()
    const result = await previewBackup(file, passphrase, onProgress)
    expect(open).toHaveBeenCalledExactlyOnceWith({ file, passphrase, maxSchemaVersion: SCHEMA_VERSION, onProgress })
    expect(result).toEqual({
      header, contents,
      preview: {
        counts: { transactions: 2, accounts: 2, categories: 2, budgets: 0, labels: 0, sms_events: 2 },
        firstDate: '2026-10-01', lastDate: '2026-10-19',
      },
    })
    expect(contents.dbBytes).toEqual(original)
    expect(Array.from(deserialized[0].subarray(18, 20))).toEqual([1, 1])
    expect(mocks.deserialize.mock.calls[0][0].every((byte: number) => byte === 0)).toBe(true)
    expect(mem.closeAsync).toHaveBeenCalledOnce()
    expect(mocks.migrate).not.toHaveBeenCalled()
  })

  it('wipes decrypted contents if previewing fails', async () => {
    vi.spyOn(format, 'openBackup').mockResolvedValue({ header: {} as format.BackupHeader, contents })
    mem.getFirstAsync.mockRejectedValue(new Error('invalid table'))
    await expect(previewBackup(new Uint8Array(), 'a private passphrase')).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt',
    })
    expect(contents.dbBytes.every((byte) => byte === 0)).toBe(true)
    expect(mem.closeAsync).toHaveBeenCalledOnce()
  })

  it('counts event-only bank texts without double-counting sms_messages', async () => {
    const { sqlite } = sqliteDatabase()
    sqlite.exec(SCHEMA_SQL)
    sqlite.exec(`PRAGMA user_version = ${SCHEMA_VERSION};
      INSERT INTO transactions (id, amount_paise, direction, kind, origin, received_at, created_at, updated_at)
      VALUES ('tx:1', 100, 'debit', 'spend', 'sms', '2026-10-19', '2026-10-19', '2026-10-19');
      INSERT INTO sms_messages (message_id, transaction_id, sender, body, received_at)
      VALUES ('sms:1', 'tx:1', 'VM-BANK', 'Rs.1 debited', 1);
      INSERT INTO sms_events (message_id, sender, body, received_at, outcome) VALUES
      ('sms:1', 'VM-BANK', 'Rs.1 debited', 1, 'parsed'),
      ('sms:2', 'VM-BANK', 'Rs.1 reversed', 2, 'reversal'),
      ('sms:3', 'VM-BANK', 'Review this bank text', 3, 'review');`)
    vi.spyOn(format, 'openBackup').mockResolvedValue({ header: {} as format.BackupHeader, contents })
    const result = await previewBackup(new Uint8Array(), 'a private passphrase')
    expect(result.preview.counts.sms_events).toBe(3)
    expect(result.preview.counts.transactions).toBe(1)
  })
})

describe.each(['restore', 'preview'])('%s ledger validation', (operation) => {
  it.each(['transactions', 'accounts', 'categories', 'version-zero', 'version-newer'])(
    'rejects an invalid ledger (%s) without touching the main database', async (failure) => {
      const { sqlite } = sqliteDatabase()
      sqlite.exec(SCHEMA_SQL)
      sqlite.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      if (failure === 'version-zero') sqlite.exec('PRAGMA user_version = 0')
      else if (failure === 'version-newer') sqlite.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`)
      else sqlite.exec(`DROP TABLE ${failure}`)
      vi.spyOn(format, 'openBackup').mockResolvedValue({ header: {} as format.BackupHeader, contents })

      await expect(operation === 'restore' ? restoreBackup(contents) : previewBackup(new Uint8Array(), 'passphrase'))
        .rejects.toMatchObject({
          code: 'wrong-passphrase-or-corrupt', message: 'This backup does not contain a Finpal ledger.',
        })
      expect(mocks.migrate).not.toHaveBeenCalled()
      expect(mocks.getDb).not.toHaveBeenCalled()
      expect(main.serializeAsync).not.toHaveBeenCalled()
      expect(mocks.beginRestore).not.toHaveBeenCalled()
      expect(mocks.backup).not.toHaveBeenCalled()
      expect(mocks.saveSettings).not.toHaveBeenCalled()
      expect(mocks.reload).not.toHaveBeenCalled()
      expect(sqlite.isOpen).toBe(false)
    },
  )
})

it('migrates an older budget schema in memory before replacing the ledger', async () => {
  const { sqlite, db } = sqliteDatabase()
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec(`DROP TABLE budgets;
    CREATE TABLE budgets (
      id TEXT PRIMARY KEY NOT NULL, category_id TEXT REFERENCES categories(id),
      amount_paise INTEGER NOT NULL, repeat TEXT NOT NULL, starts_at DATETIME NOT NULL,
      ends_at DATETIME, color TEXT NOT NULL, display_order INTEGER,
      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
    );
    INSERT INTO budgets (id, amount_paise, repeat, starts_at, color, display_order, created_at, updated_at)
    VALUES ('budget:1', 50000, 'monthly', '2026-08-12T12:00:00.000Z', '#0369a1', 1, '2026-08-12', '2026-08-12');
    INSERT INTO labels (id, name, created_at, updated_at) VALUES ('label:1', 'cafe', '2026-08-12', '2026-08-12');
    INSERT INTO budget_labels (budget_id, label_id) VALUES ('budget:1', 'label:1');
    PRAGMA user_version = 14;`)
  const { migrate } = await vi.importActual<typeof import('../db/client')>('../db/client')
  mocks.migrate.mockImplementation(migrate)
  mocks.backup.mockImplementation(async ({ sourceDatabase, destDatabase }) => {
    expect(sourceDatabase).toBe(db)
    expect(destDatabase).toBe(main)
    expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: SCHEMA_VERSION })
    expect(sqlite.prepare('SELECT id, amount_paise, repeats, every FROM budgets').get()).toEqual({
      id: 'budget:1', amount_paise: 50000, repeats: 1, every: 'month',
    })
    expect(sqlite.prepare('SELECT * FROM budget_labels').get()).toEqual({ budget_id: 'budget:1', label_id: 'label:1' })
    expect(sqlite.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
  })

  await restoreBackup(contents)

  expect(mocks.migrate).toHaveBeenCalledExactlyOnceWith(db)
  expect(mocks.migrate.mock.invocationCallOrder[0]).toBeLessThan(mocks.getDb.mock.invocationCallOrder[0])
  expect(mocks.backup).toHaveBeenCalledOnce()
  expect(mocks.reload).toHaveBeenCalledOnce()
})
