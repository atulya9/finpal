import { gcm } from '@noble/ciphers/aes.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { decodeUtf8 } from './utf8'

export const BACKUP_FORMAT_VERSION = 1
export const BACKUP_FILE_EXTENSION = '.finpal'
export const MIN_PASSPHRASE_LENGTH = 8
export const MAX_BACKUP_FILE_BYTES = 100 * 1024 * 1024

export type BackupHeader = {
  format: 1
  app: 'finpal'
  schemaVersion: number
  createdAt: string
} & (
  | {
      encryption: 'scrypt-aes-256-gcm'
      kdf: { name: 'scrypt'; N: number; r: number; p: number; dkLen: 32 }
      salt: string
      nonce: string
    }
  | {
      encryption: 'none'
      sha256: string
    }
)

export type BackupContents = {
  dbBytes: Uint8Array
  /** Untrusted shape; validate (e.g. with parseAppSettings) before applying. */
  settings: unknown
}

export const PRE_RELEASE_BACKUP_MESSAGE =
  "This backup is from a pre-release build of Finpal and can't be restored."

export class BackupError extends Error {
  constructor(
    readonly code:
      | 'not-a-backup'
      | 'unsupported-format'
      | 'newer-schema'
      | 'pre-release'
      | 'migration-failed'
      | 'wrong-passphrase-or-corrupt'
      | 'weak-passphrase'
      | 'passphrase-required',
    message: string,
  ) {
    super(message)
    this.name = 'BackupError'
  }
}

const MAGIC = new Uint8Array([70, 73, 78, 80, 65, 76, 66, 75]) // FINPALBK
const PREFIX_LENGTH = MAGIC.length + 4
const MAX_HEADER_LENGTH = 4096
const MAX_KDF_MEMORY = 64 * 1024 * 1024
const DEFAULT_KDF = { N: 2 ** 15, r: 8, p: 1 }
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function invalidBackup(): BackupError {
  return new BackupError('not-a-backup', 'This is not a valid Finpal backup.')
}

function unsupportedBackup(): BackupError {
  return new BackupError('unsupported-format', 'This backup format is not supported.')
}

function corruptBackup(encrypted = true): BackupError {
  return new BackupError(
    'wrong-passphrase-or-corrupt',
    encrypted ? 'Incorrect passphrase or damaged backup.' : 'This backup is damaged.',
  )
}

function encodeBase64(bytes: Uint8Array): string {
  let result = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const word = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    result += BASE64[(word >>> 18) & 63] + BASE64[(word >>> 12) & 63]
    result += i + 1 < bytes.length ? BASE64[(word >>> 6) & 63] : '='
    result += i + 2 < bytes.length ? BASE64[word & 63] : '='
  }
  return result
}

function decodeBase64(value: string, length: number): Uint8Array {
  if (
    value.length !== Math.ceil(length / 3) * 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  ) {
    throw invalidBackup()
  }
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  if ((value.length / 4) * 3 - padding !== length) throw invalidBackup()
  const bytes = new Uint8Array(length)
  for (let i = 0, j = 0; i < value.length; i += 4) {
    const word =
      (BASE64.indexOf(value[i]) << 18) |
      (BASE64.indexOf(value[i + 1]) << 12) |
      ((BASE64.indexOf(value[i + 2]) & 63) << 6) |
      (BASE64.indexOf(value[i + 3]) & 63)
    bytes[j++] = word >>> 16
    if (j < length) bytes[j++] = word >>> 8
    if (j < length) bytes[j++] = word
  }
  if (encodeBase64(bytes) !== value) throw invalidBackup()
  return bytes
}

function hasKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  )
}

function isValidCreatedAt(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && !Number.isNaN(Date.parse(value))
}

function isValidKdfParams({ N, r, p }: { N: number; r: number; p: number }): boolean {
  return (
    Number.isSafeInteger(N) &&
    N >= 2 ** 10 &&
    N <= 2 ** 16 &&
    (N & (N - 1)) === 0 &&
    Number.isSafeInteger(r) &&
    r >= 1 &&
    r <= 8 &&
    Number.isSafeInteger(p) &&
    p >= 1 &&
    p <= 2 &&
    128 * N * r <= MAX_KDF_MEMORY
  )
}

function validateHeader(input: unknown): BackupHeader {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw invalidBackup()
  const value = input as Record<string, unknown>
  if (typeof value.encryption !== 'string') throw invalidBackup()
  if (value.encryption !== 'none' && value.encryption !== 'scrypt-aes-256-gcm')
    throw unsupportedBackup()
  const keys = ['format', 'app', 'encryption', 'schemaVersion', 'createdAt']
  if (
    !hasKeys(value, [
      ...keys,
      ...(value.encryption === 'none' ? ['sha256'] : ['kdf', 'salt', 'nonce']),
    ]) ||
    typeof value.format !== 'number' ||
    typeof value.app !== 'string' ||
    typeof value.schemaVersion !== 'number' ||
    !Number.isSafeInteger(value.schemaVersion) ||
    value.schemaVersion < 0 ||
    !isValidCreatedAt(value.createdAt)
  )
    throw invalidBackup()
  if (value.format !== BACKUP_FORMAT_VERSION || value.app !== 'finpal') throw unsupportedBackup()
  if (value.encryption === 'none') {
    if (typeof value.sha256 !== 'string') throw invalidBackup()
    return value as BackupHeader
  }
  if (
    typeof value.salt !== 'string' ||
    typeof value.nonce !== 'string' ||
    !hasKeys(value.kdf, ['name', 'N', 'r', 'p', 'dkLen']) ||
    typeof value.kdf.name !== 'string' ||
    typeof value.kdf.N !== 'number' ||
    typeof value.kdf.r !== 'number' ||
    typeof value.kdf.p !== 'number' ||
    typeof value.kdf.dkLen !== 'number'
  ) {
    throw invalidBackup()
  }
  const { name, N, r, p, dkLen } = value.kdf
  if (name !== 'scrypt' || dkLen !== 32 || !isValidKdfParams({ N, r, p })) {
    throw unsupportedBackup()
  }
  decodeBase64(value.salt, 16)
  decodeBase64(value.nonce, 12)
  return value as BackupHeader
}

function uint32(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function headerEnd(file: Uint8Array): number {
  return PREFIX_LENGTH + uint32(file).getUint32(MAGIC.length, false)
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  kdf: Extract<BackupHeader, { encryption: 'scrypt-aes-256-gcm' }>['kdf'],
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array> {
  const password = new TextEncoder().encode(passphrase.normalize('NFKC'))
  try {
    return await scryptAsync(password, salt, {
      N: kdf.N,
      r: kdf.r,
      p: kdf.p,
      dkLen: 32,
      // Cover all validated parameters, including noble's scratch/workspace allocation.
      maxmem: 128 * kdf.r * (kdf.N + kdf.p + 1),
      onProgress,
    })
  } finally {
    password.fill(0)
  }
}

export function backupFileName(createdAt: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const day = `${String(createdAt.getFullYear()).padStart(4, '0')}-${pad(createdAt.getMonth() + 1)}-${pad(createdAt.getDate())}`
  return `finpal-backup-${day}-${pad(createdAt.getHours())}${pad(createdAt.getMinutes())}${BACKUP_FILE_EXTENSION}`
}

export function isEncrypted(header: BackupHeader): boolean {
  return header.encryption === 'scrypt-aes-256-gcm'
}

export async function createBackup(input: {
  dbBytes: Uint8Array
  settings: unknown
  schemaVersion: number
  passphrase?: string
  createdAt: string
  randomBytes?: (n: number) => Uint8Array
  kdfParams?: { N: number; r: number; p: number }
  onProgress?: (fraction: number) => void
}): Promise<Uint8Array> {
  const passphrase = input.passphrase?.normalize('NFKC')
  if (
    passphrase !== undefined &&
    (!passphrase.trim() || Array.from(passphrase).length < MIN_PASSPHRASE_LENGTH)
  ) {
    throw new BackupError(
      'weak-passphrase',
      `Use a passphrase with at least ${MIN_PASSPHRASE_LENGTH} characters.`,
    )
  }
  if (!Number.isSafeInteger(input.schemaVersion) || input.schemaVersion < 0) {
    throw new Error('Backup schema version is invalid.')
  }
  if (!isValidCreatedAt(input.createdAt)) throw new Error('Backup creation date is invalid.')
  const encoder = new TextEncoder()
  const settingsJson = JSON.stringify(input.settings)
  if (settingsJson === undefined) throw new Error('Backup settings must be valid JSON.')
  const settingsBytes = encoder.encode(settingsJson)
  const payload = new Uint8Array(4 + settingsBytes.length + input.dbBytes.length)
  uint32(payload).setUint32(0, settingsBytes.length, false)
  payload.set(settingsBytes, 4)
  payload.set(input.dbBytes, 4 + settingsBytes.length)
  let key: Uint8Array | undefined
  try {
    const metadata = {
      format: BACKUP_FORMAT_VERSION,
      app: 'finpal',
      schemaVersion: input.schemaVersion,
      createdAt: input.createdAt,
    } as const
    let header: BackupHeader
    if (passphrase === undefined) {
      header = { ...metadata, encryption: 'none', sha256: bytesToHex(sha256(payload)) }
    } else {
      const { N, r, p } = input.kdfParams ?? DEFAULT_KDF
      if (!isValidKdfParams({ N, r, p })) throw new Error('Backup key settings are not supported.')
      if (!input.randomBytes) throw new Error('Could not generate backup randomness.')
      // Copy injected bytes: the caller may reuse its random-byte buffer.
      const salt = new Uint8Array(input.randomBytes(16))
      const nonce = new Uint8Array(input.randomBytes(12))
      if (salt.length !== 16 || nonce.length !== 12)
        throw new Error('Could not generate backup randomness.')
      header = {
        ...metadata,
        encryption: 'scrypt-aes-256-gcm',
        kdf: { name: 'scrypt', N, r, p, dkLen: 32 },
        salt: encodeBase64(salt),
        nonce: encodeBase64(nonce),
      }
      key = await deriveKey(passphrase, salt, header.kdf, input.onProgress)
    }
    const headerBytes = encoder.encode(JSON.stringify(header))
    const aad = new Uint8Array(PREFIX_LENGTH + headerBytes.length)
    aad.set(MAGIC)
    uint32(aad).setUint32(MAGIC.length, headerBytes.length, false)
    aad.set(headerBytes, PREFIX_LENGTH)
    const body =
      header.encryption === 'none'
        ? payload
        : gcm(key!, decodeBase64(header.nonce, 12), aad).encrypt(payload)
    const file = new Uint8Array(aad.length + body.length)
    file.set(aad)
    file.set(body, aad.length)
    return file
  } finally {
    key?.fill(0)
    payload.fill(0)
  }
}

/** Parses untrusted metadata only; openBackup authenticates encrypted headers. */
export function readBackupHeader(file: Uint8Array): BackupHeader {
  if (file.length < PREFIX_LENGTH || !MAGIC.every((byte, index) => file[index] === byte))
    throw invalidBackup()
  const end = headerEnd(file)
  if (end - PREFIX_LENGTH > MAX_HEADER_LENGTH || end > file.length) throw invalidBackup()
  let value: unknown
  try {
    value = JSON.parse(decodeUtf8(file.subarray(PREFIX_LENGTH, end)))
  } catch {
    throw invalidBackup()
  }
  return validateHeader(value)
}

export async function openBackup(input: {
  file: Uint8Array
  passphrase?: string
  maxSchemaVersion: number
  /** Refuse headers older than this. Omit to accept any non-negative schema the container can read. */
  minSchemaVersion?: number
  onProgress?: (fraction: number) => void
}): Promise<{ header: BackupHeader; contents: BackupContents }> {
  const { file } = input
  const header = readBackupHeader(file)
  if (input.minSchemaVersion !== undefined && header.schemaVersion < input.minSchemaVersion) {
    throw new BackupError('pre-release', PRE_RELEASE_BACKUP_MESSAGE)
  }
  if (header.schemaVersion > input.maxSchemaVersion) {
    throw new BackupError('newer-schema', 'Update Finpal to restore this backup.')
  }
  const end = headerEnd(file)
  let key: Uint8Array | undefined
  if (header.encryption === 'scrypt-aes-256-gcm') {
    if (input.passphrase === undefined) {
      throw new BackupError('passphrase-required', 'Enter the passphrase for this backup.')
    }
    if (file.length - end < gcm.tagLength) throw invalidBackup()
    key = await deriveKey(
      input.passphrase,
      decodeBase64(header.salt, 16),
      header.kdf,
      input.onProgress,
    )
  }
  let payload: Uint8Array | undefined
  try {
    payload =
      header.encryption === 'none'
        ? new Uint8Array(file.subarray(end))
        : gcm(key!, decodeBase64(header.nonce, 12), file.subarray(0, end)).decrypt(
            file.subarray(end),
          )
    if (
      header.encryption === 'none' &&
      (!/^[0-9a-f]{64}$/.test(header.sha256) || bytesToHex(sha256(payload)) !== header.sha256)
    ) {
      throw corruptBackup(false)
    }
    if (payload.length < 4) throw corruptBackup()
    const settingsEnd = 4 + uint32(payload).getUint32(0, false)
    if (settingsEnd > payload.length) throw corruptBackup()
    const settings: unknown = JSON.parse(decodeUtf8(payload.subarray(4, settingsEnd)))
    return { header, contents: { settings, dbBytes: payload.slice(settingsEnd) } }
  } catch {
    throw corruptBackup(isEncrypted(header))
  } finally {
    key?.fill(0)
    payload?.fill(0)
  }
}
