/// <reference types="node" />
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BACKUP_FILE_EXTENSION,
  BACKUP_FORMAT_VERSION,
  MIN_PASSPHRASE_LENGTH,
  BackupError,
  backupFileName,
  createBackup,
  isEncrypted,
  openBackup,
  readBackupHeader,
  type BackupHeader,
} from './index'

vi.mock('@noble/hashes/scrypt.js', { spy: true })
vi.mock('@noble/hashes/sha2.js', { spy: true })

const PASSPHRASE = 'a private ledger passphrase'
const KDF = { N: 2 ** 10, r: 8, p: 1 }
const DB_BYTES = Uint8Array.from({ length: 256 }, (_, index) => index)
const SETTINGS = {
  appearance: 'dark',
  amoled: true,
  extra: { text: 'खर्च café 🧾', values: [null, false, 42] },
}
const CREATED_AT = '2026-10-19T12:34:56.000Z'

function create(overrides: Partial<Parameters<typeof createBackup>[0]> = {}) {
  return createBackup({
    dbBytes: DB_BYTES,
    settings: SETTINGS,
    schemaVersion: 19,
    passphrase: PASSPHRASE,
    createdAt: CREATED_AT,
    randomBytes,
    kdfParams: KDF,
    ...overrides,
  })
}

function open(file: Uint8Array, passphrase = PASSPHRASE) {
  return openBackup({ file, passphrase, maxSchemaVersion: 19 })
}

function cipherOffset(file: Uint8Array): number {
  return 12 + new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(8, false)
}

function pack(headerBytes: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  const prefix = Buffer.alloc(12)
  prefix.write('FINPALBK', 0, 'ascii')
  prefix.writeUInt32BE(headerBytes.length, 8)
  return new Uint8Array(Buffer.concat([prefix, headerBytes, ciphertext]))
}

let file: Uint8Array
let header: Extract<BackupHeader, { encryption: 'scrypt-aes-256-gcm' }>
let unencryptedFile: Uint8Array
let unencryptedHeader: Extract<BackupHeader, { encryption: 'none' }>

function readEncryptedHeader(bytes: Uint8Array) {
  const value = readBackupHeader(bytes)
  if (value.encryption !== 'scrypt-aes-256-gcm') throw new Error('Expected an encrypted backup.')
  return value
}

beforeAll(async () => {
  file = await create()
  header = readEncryptedHeader(file)
  unencryptedFile = await create({ passphrase: undefined, randomBytes: undefined })
  const value = readBackupHeader(unencryptedFile)
  if (value.encryption !== 'none') throw new Error('Expected an unencrypted backup.')
  unencryptedHeader = value
})
beforeEach(() => vi.clearAllMocks())

function withHeader(value: unknown): Uint8Array {
  return pack(Buffer.from(JSON.stringify(value), 'utf8'), file.subarray(cipherOffset(file)))
}

// Independently wrap payloads, including malformed ones, with Node crypto.
function withPayload(payload: Uint8Array, mode = 'encrypted'): Uint8Array {
  if (mode === 'unencrypted') {
    return pack(
      Buffer.from(
        JSON.stringify({
          ...unencryptedHeader,
          sha256: createHash('sha256').update(payload).digest('hex'),
        }),
      ),
      payload,
    )
  }
  const aad = file.subarray(0, cipherOffset(file))
  const key = scryptSync(PASSPHRASE, Buffer.from(header.salt, 'base64'), 32, KDF)
  const cipher = createCipheriv('aes-256-gcm', key, Buffer.from(header.nonce, 'base64'))
  cipher.setAAD(aad)
  return new Uint8Array(
    Buffer.concat([aad, cipher.update(payload), cipher.final(), cipher.getAuthTag()]),
  )
}

function expectCode(action: () => unknown, code: BackupError['code']) {
  expect(action).toThrow(BackupError)
  expect(action).toThrow(expect.objectContaining({ code }))
}

describe('backup container', () => {
  it('round-trips arbitrary bytes and opaque settings with the specified header', async () => {
    const result = await open(file)
    expect(result.header).toEqual(header)
    expect(header).toEqual({
      format: BACKUP_FORMAT_VERSION,
      app: 'finpal',
      encryption: 'scrypt-aes-256-gcm',
      schemaVersion: 19,
      createdAt: CREATED_AT,
      kdf: { name: 'scrypt', ...KDF, dkLen: 32 },
      salt: expect.any(String),
      nonce: expect.any(String),
    })
    expect(Buffer.from(header.salt, 'base64')).toHaveLength(16)
    expect(Buffer.from(header.nonce, 'base64')).toHaveLength(12)
    expect(result.contents).toEqual({ dbBytes: DB_BYTES, settings: SETTINGS })
    expect(isEncrypted(header)).toBe(true)
    expect(DB_BYTES).toEqual(Uint8Array.from({ length: 256 }, (_, index) => index))
  })

  it('uses the exact prefix and header bytes as AAD and the specified payload layout', () => {
    expect(Buffer.from(file.subarray(0, 8)).toString('ascii')).toBe('FINPALBK')
    const end = cipherOffset(file)
    expect(Buffer.from(file.subarray(12, end)).toString('utf8')).toBe(JSON.stringify(header))
    const key = scryptSync(PASSPHRASE, Buffer.from(header.salt, 'base64'), 32, KDF)
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(header.nonce, 'base64'))
    decipher.setAAD(file.subarray(0, end))
    decipher.setAuthTag(file.subarray(-16))
    const payload = Buffer.concat([decipher.update(file.subarray(end, -16)), decipher.final()])
    const length = payload.readUInt32BE(0)
    expect(length).toBe(Buffer.byteLength(JSON.stringify(SETTINGS), 'utf8'))
    expect(payload.subarray(4, 4 + length).toString('utf8')).toBe(JSON.stringify(SETTINGS))
    expect(new Uint8Array(payload.subarray(4 + length))).toEqual(DB_BYTES)
  })

  it('rejects a wrong passphrase with a user-facing BackupError', async () => {
    await expect(open(file, 'the wrong passphrase')).rejects.toMatchObject({
      name: 'BackupError',
      code: 'wrong-passphrase-or-corrupt',
      message: expect.any(String),
    })
    await expect(open(file, '')).rejects.toMatchObject({ code: 'wrong-passphrase-or-corrupt' })
  })

  it('requires a passphrase for an encrypted backup before deriving a key', async () => {
    await expect(openBackup({ file, maxSchemaVersion: 19 })).rejects.toMatchObject({
      code: 'passphrase-required',
      message: 'Enter the passphrase for this backup.',
    })
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each(['header', 'ciphertext', 'tag'] as const)(
    'rejects a flipped byte in the %s',
    async (part) => {
      const damaged = file.slice()
      const index =
        part === 'header'
          ? Buffer.from(file).indexOf(Buffer.from(CREATED_AT)) + 3
          : part === 'ciphertext'
            ? cipherOffset(file)
            : file.length - 1
      damaged[index] ^= 1
      await expect(open(damaged)).rejects.toMatchObject({ code: 'wrong-passphrase-or-corrupt' })
    },
  )

  it('authenticates the exact header encoding, not re-serialized JSON', async () => {
    const reordered = { ...header, createdAt: header.createdAt }
    const changed = pack(
      Buffer.from(JSON.stringify(reordered, null, 2)),
      file.subarray(cipherOffset(file)),
    )
    expect(readBackupHeader(changed)).toEqual(header)
    await expect(open(changed)).rejects.toMatchObject({ code: 'wrong-passphrase-or-corrupt' })
  })

  it('rejects appended and truncated ciphertext', async () => {
    const appended = new Uint8Array(file.length + 1)
    appended.set(file)
    for (const damaged of [appended, file.subarray(0, -1)]) {
      await expect(open(damaged)).rejects.toMatchObject({ code: 'wrong-passphrase-or-corrupt' })
    }
  })

  it('rejects a newer schema before scrypt, even with a high-cost header', async () => {
    const newer = withHeader({ ...header, schemaVersion: 20, kdf: { ...header.kdf, N: 2 ** 16 } })
    const onProgress = vi.fn()
    await expect(
      openBackup({ file: newer, passphrase: PASSPHRASE, maxSchemaVersion: 19, onProgress }),
    ).rejects.toMatchObject({ code: 'newer-schema' })
    expect(scryptAsync).not.toHaveBeenCalled()
    expect(onProgress).not.toHaveBeenCalled()
  })

  it('rejects a pre-release schema before scrypt', async () => {
    const older = withHeader({ ...header, schemaVersion: 19 })
    const onProgress = vi.fn()
    await expect(
      openBackup({
        file: older,
        passphrase: PASSPHRASE,
        maxSchemaVersion: 20,
        minSchemaVersion: 20,
        onProgress,
      }),
    ).rejects.toMatchObject({
      code: 'pre-release',
      message: "This backup is from a pre-release build of Finpal and can't be restored.",
    })
    expect(scryptAsync).not.toHaveBeenCalled()
    expect(onProgress).not.toHaveBeenCalled()
  })

  it('can open older schemas without changing the database bytes', async () => {
    const older = await create({ schemaVersion: 0 })
    expect((await open(older)).header.schemaVersion).toBe(0)
    expect((await open(older)).contents.dbBytes).toEqual(DB_BYTES)
  })

  it('passes progress callbacks through to asynchronous scrypt on create and open', async () => {
    const onCreateProgress = vi.fn()
    const created = await create({ onProgress: onCreateProgress })
    const onOpenProgress = vi.fn()
    await openBackup({
      file: created,
      passphrase: PASSPHRASE,
      maxSchemaVersion: 19,
      onProgress: onOpenProgress,
    })
    for (const callback of [onCreateProgress, onOpenProgress]) {
      expect(callback).toHaveBeenCalled()
      expect(callback).toHaveBeenLastCalledWith(1)
      expect(callback.mock.calls.every(([fraction]) => fraction >= 0 && fraction <= 1)).toBe(true)
    }
    expect(vi.mocked(scryptAsync).mock.calls.map((call) => call[2].onProgress)).toEqual([
      onCreateProgress,
      onOpenProgress,
    ])
  })

  it('uses the production KDF defaults', async () => {
    const created = await create({ kdfParams: undefined })
    expect(readEncryptedHeader(created).kdf).toEqual({
      name: 'scrypt',
      N: 2 ** 15,
      r: 8,
      p: 1,
      dkLen: 32,
    })
    expect((await open(created)).contents.dbBytes).toEqual(DB_BYTES)
  })

  it('round-trips at the 64 MiB KDF boundary with a derived workspace allowance', async () => {
    const kdf = { N: 2 ** 16, r: 8, p: 1 }
    const created = await create({ kdfParams: kdf })
    expect((await open(created)).contents).toEqual({ dbBytes: DB_BYTES, settings: SETTINGS })
    for (const [, , options] of vi.mocked(scryptAsync).mock.calls) {
      expect(options.maxmem).toBe(128 * kdf.r * (kdf.N + kdf.p + 1))
    }
  })

  it('creates and opens backups without a global TextDecoder', async () => {
    vi.stubGlobal('TextDecoder', undefined)
    try {
      const created = await create()
      expect(readBackupHeader(created).createdAt).toBe(CREATED_AT)
      expect((await open(created)).contents).toEqual({ dbBytes: DB_BYTES, settings: SETTINGS })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('uses fresh salt and nonce for each backup', async () => {
    const another = await create()
    const next = readEncryptedHeader(another)
    expect(another).not.toEqual(file)
    expect(next.salt).not.toBe(header.salt)
    expect(next.nonce).not.toBe(header.nonce)
  })

  it('uses only injected randomness, with standard base64 encoding', async () => {
    const random = vi.fn((length: number) => Uint8Array.from({ length }, (_, index) => 255 - index))
    const created = await create({ randomBytes: random })
    const next = readEncryptedHeader(created)
    expect(random.mock.calls).toEqual([[16], [12]])
    expect(next.salt).toBe(Buffer.from(random.mock.results[0].value).toString('base64'))
    expect(next.nonce).toBe(Buffer.from(random.mock.results[1].value).toString('base64'))
    expect((await open(created)).contents.settings).toEqual(SETTINGS)
  })

  it('handles a byte view at a nonzero offset without changing the input', async () => {
    const storage = new Uint8Array(file.length + 27)
    storage.set(file, 13)
    const view = storage.subarray(13, 13 + file.length)
    expect(readBackupHeader(view)).toEqual(header)
    expect((await open(view)).contents.dbBytes).toEqual(DB_BYTES)
    expect(view).toEqual(file)
  })

  it.each([null, [], 'opaque settings', 7, false])(
    'accepts JSON settings %j and an empty database',
    async (settings) => {
      const created = await create({ settings, dbBytes: new Uint8Array() })
      expect((await open(created)).contents).toEqual({ settings, dbBytes: new Uint8Array() })
    },
  )

  it('rejects non-serializable settings rather than emitting an unreadable backup', async () => {
    await expect(create({ settings: undefined })).rejects.toThrow(
      'Backup settings must be valid JSON.',
    )
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('rejects a random source that returns the wrong number of bytes', async () => {
    await expect(create({ randomBytes: () => new Uint8Array(1) })).rejects.toThrow(
      'Could not generate backup randomness.',
    )
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('requires injected randomness when encrypting', async () => {
    await expect(create({ randomBytes: undefined })).rejects.toThrow(
      'Could not generate backup randomness.',
    )
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each([
    { schemaVersion: -1 },
    { schemaVersion: 1.5 },
    { schemaVersion: Number.MAX_SAFE_INTEGER + 1 },
    { schemaVersion: NaN },
    { schemaVersion: Infinity },
    { createdAt: '' },
    { createdAt: 'not a date' },
    { createdAt: '2026-10-19'.padEnd(65, ' ') },
    { kdfParams: { ...KDF, N: 2 ** 9 } },
    { kdfParams: { ...KDF, N: 2 ** 17 } },
    { kdfParams: { ...KDF, N: 1025 } },
    { kdfParams: { ...KDF, r: 16 } },
    { kdfParams: { ...KDF, p: 4 } },
  ])(
    'rejects invalid caller metadata %j with a plain Error before randomness or scrypt',
    async (overrides) => {
      const random = vi.fn((length: number) => randomBytes(length))
      const result = create({ ...overrides, randomBytes: random })
      await expect(result).rejects.toBeInstanceOf(Error)
      await expect(result).rejects.not.toBeInstanceOf(BackupError)
      expect(random).not.toHaveBeenCalled()
      expect(scryptAsync).not.toHaveBeenCalled()
    },
  )
})

describe('unencrypted backups', () => {
  it('round-trips identical bytes and settings without randomness or key derivation', async () => {
    const random = vi.fn()
    const created = await create({ passphrase: undefined, randomBytes: random })
    const original = created.slice()
    const result = await openBackup({ file: created, maxSchemaVersion: 19 })
    const payload = created.subarray(cipherOffset(created))
    expect(result.header).toEqual({
      format: BACKUP_FORMAT_VERSION,
      app: 'finpal',
      encryption: 'none',
      schemaVersion: 19,
      createdAt: CREATED_AT,
      sha256: createHash('sha256').update(payload).digest('hex'),
    })
    for (const key of ['kdf', 'salt', 'nonce']) expect(result.header).not.toHaveProperty(key)
    expect(isEncrypted(result.header)).toBe(false)
    expect(result.contents).toEqual({ dbBytes: DB_BYTES, settings: SETTINGS })
    const settingsLength = new DataView(
      payload.buffer,
      payload.byteOffset,
      payload.byteLength,
    ).getUint32(0, false)
    expect(settingsLength).toBe(Buffer.byteLength(JSON.stringify(SETTINGS)))
    expect(Buffer.from(payload.subarray(4, 4 + settingsLength)).toString('utf8')).toBe(
      JSON.stringify(SETTINGS),
    )
    expect(payload.subarray(4 + settingsLength)).toEqual(DB_BYTES)
    result.contents.dbBytes.fill(0)
    expect(created).toEqual(original)
    expect(random).not.toHaveBeenCalled()
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('ignores a supplied passphrase when opening an unencrypted backup', async () => {
    expect((await open(unencryptedFile, 'ignored passphrase')).contents).toEqual({
      dbBytes: DB_BYTES,
      settings: SETTINGS,
    })
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each(['Uint8Array', 'Buffer'])(
    'does not mutate an input %s view when wiping plaintext',
    async (type) => {
      const storage =
        type === 'Buffer'
          ? Buffer.alloc(unencryptedFile.length + 27, 99)
          : new Uint8Array(unencryptedFile.length + 27).fill(99)
      storage.set(unencryptedFile, 13)
      const original = new Uint8Array(storage)
      const view = storage.subarray(13, 13 + unencryptedFile.length)
      expect((await openBackup({ file: view, maxSchemaVersion: 19 })).contents).toEqual({
        dbBytes: DB_BYTES,
        settings: SETTINGS,
      })
      expect(new Uint8Array(storage)).toEqual(original)
    },
  )

  it.each(['payload', 'header'] as const)('rejects a flipped %s byte', async (part) => {
    const damaged = unencryptedFile.slice()
    const index =
      part === 'payload'
        ? damaged.length - 1
        : Buffer.from(damaged).indexOf(Buffer.from(unencryptedHeader.sha256))
    damaged[index] ^= 1
    await expect(openBackup({ file: damaged, maxSchemaVersion: 19 })).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt',
      message: 'This backup is damaged.',
    })
  })

  it.each([
    '',
    'g'.repeat(64),
    'A'.repeat(64),
    '0'.repeat(63),
    '0'.repeat(65),
    '0'.repeat(64) + '\n',
  ])('rejects malformed checksum hex %j', async (checksum) => {
    const damaged = pack(
      Buffer.from(JSON.stringify({ ...unencryptedHeader, sha256: checksum })),
      unencryptedFile.subarray(cipherOffset(unencryptedFile)),
    )
    await expect(openBackup({ file: damaged, maxSchemaVersion: 19 })).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt',
      message: 'This backup is damaged.',
    })
  })

  it('checks newer schemas before hashing the payload or checking the checksum', async () => {
    const newer = pack(
      Buffer.from(JSON.stringify({ ...unencryptedHeader, schemaVersion: 20, sha256: 'bad hex' })),
      new Uint8Array(),
    )
    await expect(openBackup({ file: newer, maxSchemaVersion: 19 })).rejects.toMatchObject({
      code: 'newer-schema',
    })
    expect(sha256).not.toHaveBeenCalled()
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each(['kdf', 'salt', 'nonce', 'extra'])('rejects an unexpected %s key', (key) => {
    expectCode(
      () => readBackupHeader(withHeader({ ...unencryptedHeader, [key]: true })),
      'not-a-backup',
    )
  })

  it.each(['format', 'app', 'encryption', 'schemaVersion', 'createdAt', 'sha256'])(
    'rejects a missing %s key',
    (key) => {
      const invalid: Record<string, unknown> = { ...unencryptedHeader }
      delete invalid[key]
      expectCode(() => readBackupHeader(withHeader(invalid)), 'not-a-backup')
    },
  )
})

describe('header validation without a passphrase', () => {
  it('reads a header without a ciphertext or key derivation', () => {
    expect(readBackupHeader(file.subarray(0, cipherOffset(file)))).toEqual(header)
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('rejects empty, short, random, wrong-magic, and truncated files', async () => {
    const badMagic = file.slice()
    badMagic[0] ^= 1
    const invalidFiles: Uint8Array[] = [new Uint8Array(), randomBytes(50), badMagic]
    for (const length of [1, 7, 8, 11, 12, cipherOffset(file) - 1])
      invalidFiles.push(file.subarray(0, length))
    for (const invalid of invalidFiles) {
      expectCode(() => readBackupHeader(invalid), 'not-a-backup')
      await expect(open(invalid)).rejects.toMatchObject({ code: 'not-a-backup' })
    }
    await expect(open(file.subarray(0, cipherOffset(file) + 15))).rejects.toMatchObject({
      code: 'not-a-backup',
    })
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each([0, 0x7fffffff, 0xffffffff])('rejects an invalid header length %i', (length) => {
    const invalid = file.slice()
    new DataView(invalid.buffer).setUint32(8, length, false)
    expectCode(() => readBackupHeader(invalid), 'not-a-backup')
  })

  it('accepts a 4096-byte header but rejects a larger valid JSON header before parsing', () => {
    const json = JSON.stringify(header)
    expect(readBackupHeader(pack(Buffer.from(json.padEnd(4096, ' ')), new Uint8Array()))).toEqual(
      header,
    )
    const oversized = pack(Buffer.from(json.padEnd(4097, ' ')), new Uint8Array())
    const parse = vi.spyOn(JSON, 'parse')
    try {
      expectCode(() => readBackupHeader(oversized), 'not-a-backup')
      expect(parse).not.toHaveBeenCalled()
    } finally {
      parse.mockRestore()
    }
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('rejects invalid JSON and invalid UTF-8', () => {
    const invalidUtf8 = Buffer.from(JSON.stringify(header))
    invalidUtf8[invalidUtf8.indexOf('finpal')] = 0xff
    for (const bytes of [
      Buffer.from('{'),
      Buffer.from([0xff]),
      Buffer.from('null'),
      Buffer.from('[]'),
      invalidUtf8,
    ]) {
      expectCode(() => readBackupHeader(pack(bytes, new Uint8Array())), 'not-a-backup')
    }
  })

  it.each(['format', 'app', 'encryption', 'schemaVersion', 'createdAt', 'kdf', 'salt', 'nonce'])(
    'rejects a missing %s',
    (field) => {
      const invalid: Record<string, unknown> = { ...header }
      delete invalid[field]
      expectCode(() => readBackupHeader(withHeader(invalid)), 'not-a-backup')
    },
  )

  it.each([
    ['format', '1'],
    ['app', 1],
    ['encryption', null],
    ['schemaVersion', '19'],
    ['schemaVersion', -1],
    ['schemaVersion', 1.5],
    ['schemaVersion', Number.MAX_SAFE_INTEGER + 1],
    ['createdAt', null],
    ['createdAt', ''],
    ['createdAt', 'not a date'],
    ['salt', []],
    ['nonce', 12],
    ['kdf', null],
    ['kdf', []],
  ])('rejects a mistyped or invalid %s (%j)', (field, value) => {
    expectCode(
      () => readBackupHeader(withHeader({ ...header, [field as string]: value })),
      'not-a-backup',
    )
  })

  it('limits createdAt to 64 characters even when a longer date is parseable', async () => {
    const createdAt = '2026-10-19'.padEnd(64, ' ')
    expect(readBackupHeader(withHeader({ ...header, createdAt })).createdAt).toBe(createdAt)
    const tooLong = `${createdAt} `
    expect(Number.isNaN(Date.parse(tooLong))).toBe(false)
    const invalid = withHeader({ ...header, createdAt: tooLong })
    expectCode(() => readBackupHeader(invalid), 'not-a-backup')
    await expect(open(invalid)).rejects.toMatchObject({ code: 'not-a-backup' })
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each(['name', 'N', 'r', 'p', 'dkLen'])('rejects missing and mistyped kdf.%s', (field) => {
    const kdf: Record<string, unknown> = { ...header.kdf }
    delete kdf[field]
    expectCode(() => readBackupHeader(withHeader({ ...header, kdf })), 'not-a-backup')
    kdf[field] = field === 'name' ? 1 : '8'
    expectCode(() => readBackupHeader(withHeader({ ...header, kdf })), 'not-a-backup')
  })

  it('rejects extra header or KDF keys', () => {
    expectCode(() => readBackupHeader(withHeader({ ...header, extra: true })), 'not-a-backup')
    expectCode(
      () => readBackupHeader(withHeader({ ...header, kdf: { ...header.kdf, extra: true } })),
      'not-a-backup',
    )
  })

  it.each([{ format: 0 }, { format: 2 }, { app: 'other' }, { encryption: 'unknown' }])(
    'rejects an unsupported container %j',
    async (fields) => {
      const invalid = withHeader({ ...header, ...fields })
      expectCode(() => readBackupHeader(invalid), 'unsupported-format')
      await expect(open(invalid)).rejects.toMatchObject({ code: 'unsupported-format' })
      expect(scryptAsync).not.toHaveBeenCalled()
    },
  )

  it.each([
    { name: 'pbkdf2' },
    { N: 2 ** 24 },
    { N: 2 ** 32 + 2 },
    { N: 1025 },
    { N: 2 ** 17 },
    { N: 2 ** 9 },
    { N: 0 },
    { N: 1 },
    { N: -2 },
    { N: 2.5 },
    { r: 16 },
    { r: 9 },
    { r: 0 },
    { r: -1 },
    { r: 1.5 },
    { p: 4 },
    { p: 3 },
    { p: 0 },
    { p: -1 },
    { p: 1.5 },
    { dkLen: 16 },
  ])('rejects unsupported or hostile KDF parameters %j before scrypt', async (fields) => {
    const invalid = withHeader({ ...header, kdf: { ...header.kdf, ...fields } })
    expectCode(() => readBackupHeader(invalid), 'unsupported-format')
    await expect(open(invalid)).rejects.toMatchObject({ code: 'unsupported-format' })
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('accepts N=2^16, r=8, p=1 when reading metadata, without deriving a key', () => {
    const boundary = { ...header.kdf, N: 2 ** 16, r: 8, p: 1 }
    expect(readEncryptedHeader(withHeader({ ...header, kdf: boundary })).kdf).toEqual(boundary)
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it.each(['salt', 'nonce'] as const)(
    'rejects malformed, noncanonical, and wrong-length base64 %s',
    (field) => {
      const length = field === 'salt' ? 16 : 12
      const invalid = [
        '',
        '!!!!',
        header[field] + '\n',
        header[field].slice(0, -1),
        Buffer.alloc(length - 1).toString('base64'),
        Buffer.alloc(length + 1).toString('base64'),
      ]
      if (field === 'salt') invalid.push('AAAAAAAAAAAAAAAAAAAAAB==') // Nonzero unused padding bits.
      for (const value of invalid) {
        expectCode(
          () => readBackupHeader(withHeader({ ...header, [field]: value })),
          'not-a-backup',
        )
      }
    },
  )
})

describe.each(['encrypted', 'unencrypted'])('%s payload validation', (mode) => {
  it.each([0, 1, 2, 3])('rejects a payload with only %i bytes', async (length) => {
    await expect(open(withPayload(new Uint8Array(length), mode))).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt',
    })
  })

  it.each([1, 100, 0xffffffff])('rejects an out-of-bounds settings length %i', async (length) => {
    const payload = Buffer.alloc(4)
    payload.writeUInt32BE(length)
    await expect(open(withPayload(payload, mode))).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt',
    })
  })

  it.each([
    Buffer.from(''),
    Buffer.from('{'),
    Buffer.from([0xff]),
    Buffer.from('undefined'),
    Buffer.from([0x22, 0xc0, 0x80, 0x22]), // Invalid UTF-8 inside otherwise valid JSON quotes.
  ])('rejects invalid settings JSON %j', async (settings) => {
    const prefix = Buffer.alloc(4)
    prefix.writeUInt32BE(settings.length)
    await expect(
      open(withPayload(Buffer.concat([prefix, settings, DB_BYTES]), mode)),
    ).rejects.toMatchObject({ code: 'wrong-passphrase-or-corrupt' })
  })
})

describe('passphrases and file names', () => {
  it.each([
    '',
    'short',
    'a'.repeat(MIN_PASSPHRASE_LENGTH - 1),
    ' '.repeat(20),
    '\t\n \u00a0'.repeat(4),
  ])('rejects a weak passphrase %j before deriving a key', async (passphrase) => {
    await expect(create({ passphrase })).rejects.toMatchObject({ code: 'weak-passphrase' })
    expect(scryptAsync).not.toHaveBeenCalled()
  })

  it('accepts the minimum length and does not trim meaningful spaces', async () => {
    const passphrase = ' abcdef '
    const created = await create({ passphrase })
    expect((await open(created, passphrase)).contents.settings).toEqual(SETTINGS)
    await expect(open(created, passphrase.trim())).rejects.toMatchObject({
      code: 'wrong-passphrase-or-corrupt',
    })
  })

  it('normalizes NFC and NFD passphrases consistently in both directions', async () => {
    const nfc = 'é'.repeat(MIN_PASSPHRASE_LENGTH)
    const nfd = nfc.normalize('NFD')
    for (const [createdWith, openedWith] of [
      [nfc, nfd],
      [nfd, nfc],
    ]) {
      const created = await create({ passphrase: createdWith })
      expect((await open(created, openedWith)).contents.dbBytes).toEqual(DB_BYTES)
    }
  })

  it('uses NFKC, not only canonical normalization', async () => {
    const created = await create({ passphrase: 'ｐａｓｓｗｏｒｄ１２３' })
    expect((await open(created, 'password123')).contents.settings).toEqual(SETTINGS)
  })

  it('formats a local date and time with zero-padding', () => {
    expect(BACKUP_FILE_EXTENSION).toBe('.finpal')
    expect(backupFileName(new Date(2026, 0, 2, 3, 4, 59))).toBe(
      'finpal-backup-2026-01-02-0304.finpal',
    )
    expect(backupFileName(new Date(2026, 9, 19, 23, 58))).toBe(
      'finpal-backup-2026-10-19-2358.finpal',
    )
  })
})
