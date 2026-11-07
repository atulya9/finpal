/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { BackupError } from './format'
import { toRollbackJournalImage } from './sqliteImage'

function image(writeVersion = 2, readVersion = 2): Uint8Array {
  const bytes = new Uint8Array(100)
  bytes.set(new TextEncoder().encode('SQLite format 3\0'))
  bytes[18] = writeVersion
  bytes[19] = readVersion
  bytes[50] = 123
  return bytes
}

describe('rollback-journal SQLite images', () => {
  it.each([
    [2, 2],
    [2, 1],
    [1, 2],
    [1, 1],
    [0, 3],
  ])('only patches WAL versions (%i, %i)', (write, read) => {
    const bytes = image(write, read)
    const expected = new Uint8Array(bytes)
    expected[18] = write === 2 ? 1 : write
    expected[19] = read === 2 ? 1 : read
    expect(toRollbackJournalImage(bytes)).toEqual(expected)
  })

  it('returns an independent copy without mutating an offset view or its backing buffer', () => {
    const storage = new Uint8Array(150).fill(99)
    storage.set(image(), 25)
    const original = storage.slice()
    const view = storage.subarray(25, 125)
    const patched = toRollbackJournalImage(view)
    expect(patched.buffer).not.toBe(storage.buffer)
    patched[50] = 0
    expect(storage).toEqual(original)
    expect(view[18]).toBe(2)
    expect(view[19]).toBe(2)
  })

  it('copies even an image that needs no patch', () => {
    const bytes = image(1, 1)
    const patched = toRollbackJournalImage(bytes)
    expect(patched).toEqual(bytes)
    expect(patched).not.toBe(bytes)
  })

  it('rejects bad magic (including its terminator) and truncated headers', () => {
    const badMagic = image()
    badMagic[0] ^= 1
    const badTerminator = image()
    badTerminator[15] = 1
    for (const bytes of [badMagic, badTerminator, new Uint8Array(), image().subarray(0, 19)]) {
      expect(() => toRollbackJournalImage(bytes)).toThrow(BackupError)
      expect(() => toRollbackJournalImage(bytes)).toThrow(
        expect.objectContaining({ code: 'wrong-passphrase-or-corrupt' }),
      )
    }
  })

  it('opens a patched WAL file image and preserves its rows', () => {
    const directory = mkdtempSync(join(tmpdir(), 'finpal-sqlite-image-'))
    let source: DatabaseSync | undefined
    let restored: DatabaseSync | undefined
    try {
      const sourcePath = join(directory, 'wal.db')
      source = new DatabaseSync(sourcePath)
      source.exec(`PRAGMA journal_mode = WAL;
        CREATE TABLE ledger (id INTEGER PRIMARY KEY, note TEXT);
        INSERT INTO ledger VALUES (1, 'खर्च'), (2, 'café');
        PRAGMA wal_checkpoint(TRUNCATE);`)
      source.close()
      source = undefined

      const bytes = new Uint8Array(readFileSync(sourcePath))
      expect(Array.from(bytes.subarray(18, 20))).toEqual([2, 2])
      const restoredPath = join(directory, 'restored.db')
      writeFileSync(restoredPath, toRollbackJournalImage(bytes))
      restored = new DatabaseSync(restoredPath)
      expect(restored.prepare('SELECT * FROM ledger ORDER BY id').all()).toEqual([
        { id: 1, note: 'खर्च' },
        { id: 2, note: 'café' },
      ])
      expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    } finally {
      source?.close()
      restored?.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
