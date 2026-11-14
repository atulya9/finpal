import { gcm } from '@noble/ciphers/aes.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { Gunzip, gzipSync } from 'fflate'
import { decodeBase64, decodeUtf8, encodeBase64, encodeUtf8 } from './bytes'
import { HandoffError } from './errors'
import { parseHandoffPayload } from './payload'
import type { HandoffPayload } from './types'

/**
 * The `.finpal-handoff` file (#119 §6 fallback, #245): the app writes it, finpal.site
 * reads it, nothing travels over a network.
 *
 *   "FINPALHO" | u32 big-endian header length | header JSON | AES-256-GCM(gzip(payload JSON))
 *
 * The header (magic, length and JSON) is the GCM additional data, so it cannot be edited
 * without the code. The key is scrypt over the six-digit code with a fresh random salt;
 * the nonce is fresh per file. Same primitives as the app's `.finpal` backup
 * (`apps/mobile/src/backup/format.ts`), but a separate format: the backup is unchanged.
 *
 * ## Why these scrypt settings, and what a six-digit code buys
 *
 * A six-digit code has only 10^6 values, so anyone holding the file can try them all
 * offline. scrypt only sets the price of each guess; it cannot make the code strong.
 *
 * Default: N = 2^12, r = 8, p = 1 (4 MiB). Measured on an Apple M4 Pro with
 * `@noble/hashes` 2.x: 6.5 ms per guess in Node with the JIT, 670 ms with `--jitless`.
 * Hermes runs the same code without a JIT; a mid-range Android phone is roughly 3–4x
 * slower than an M4 Pro on one core, so the phone's one derivation is expected to take
 * about 1–2.5 s, inside the 1–2 s budget at the fast end. (N = 2^15, the backup's
 * setting, would be about 8x that: too slow for a one-off export.) The app logs the real
 * time in development builds so it can be re-tuned; the settings travel in the header, so
 * changing them needs no format change.
 *
 * Brute force: 10^6 × 6.5 ms ≈ 1.8 CPU-hours in JavaScript, so about 8 minutes on a
 * 14-core laptop (4 on average, since the code is found halfway through), and less with
 * native or GPU scrypt. The code therefore keeps out someone who glances at the file, not
 * someone determined who has it. The protection that matters is keeping the file short-lived
 * and off shared storage: the app asks the person to delete it after importing.
 */

export const HANDOFF_FILE_EXTENSION = '.finpal-handoff'
export const HANDOFF_FILE_FORMAT = 1
export const HANDOFF_CODE_LENGTH = 6
/** Largest file the website will read. */
export const MAX_HANDOFF_FILE_BYTES = 16 * 1024 * 1024
/** Largest payload JSON after decompression. */
export const MAX_HANDOFF_JSON_BYTES = 32 * 1024 * 1024
export const DEFAULT_HANDOFF_KDF = { N: 2 ** 12, r: 8, p: 1 } as const

export type HandoffKdfParams = { N: number; r: number; p: number }

type HandoffHeader = {
  format: 1
  app: 'finpal-handoff'
  kdf: { name: 'scrypt'; N: number; r: number; p: number; dkLen: 32 }
  salt: string
  nonce: string
}

const MAGIC = Uint8Array.from([70, 73, 78, 80, 65, 76, 72, 79]) // FINPALHO
const PREFIX_LENGTH = MAGIC.length + 4
const MAX_HEADER_LENGTH = 1024
const MAX_KDF_MEMORY = 64 * 1024 * 1024
const GCM_TAG_LENGTH = 16
const INFLATE_CHUNK = 4096

export type RandomBytes = (length: number) => Uint8Array

function notAHandoff(detail: string): HandoffError {
  return new HandoffError('not-a-handoff', detail)
}

function isValidKdf({ N, r, p }: HandoffKdfParams): boolean {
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

/** Digits only, spaces and dashes ignored: `123 456` → `123456`. Null when not six digits. */
export function normalizeHandoffCode(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '')
  return new RegExp(`^\\d{${HANDOFF_CODE_LENGTH}}$`).test(digits) ? digits : null
}

/** A uniformly random six-digit code (leading zeros allowed). */
export function generateHandoffCode(randomBytes: RandomBytes): string {
  const space = 10 ** HANDOFF_CODE_LENGTH
  const limit = Math.floor(2 ** 32 / space) * space
  for (let attempt = 0; attempt < 64; attempt++) {
    const bytes = randomBytes(4)
    if (bytes.length !== 4) break
    const value = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0
    if (value < limit) return String(value % space).padStart(HANDOFF_CODE_LENGTH, '0')
  }
  throw new Error('Could not generate a handoff code.')
}

function uint32(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

async function deriveKey(
  code: string,
  salt: Uint8Array,
  kdf: HandoffKdfParams,
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array> {
  const password = encodeUtf8(code)
  try {
    return await scryptAsync(password, salt, {
      N: kdf.N,
      r: kdf.r,
      p: kdf.p,
      dkLen: 32,
      maxmem: 128 * kdf.r * (kdf.N + kdf.p + 1),
      onProgress,
    })
  } finally {
    password.fill(0)
  }
}

function validateHeader(input: unknown): HandoffHeader {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw notAHandoff('header is not an object')
  }
  const h = input as Record<string, unknown>
  if (h.app !== 'finpal-handoff') throw notAHandoff('header app')
  if (typeof h.format !== 'number' || !Number.isSafeInteger(h.format) || h.format < 1) {
    throw notAHandoff('header format')
  }
  if (h.format > HANDOFF_FILE_FORMAT) {
    throw new HandoffError('newer-version', `file format ${h.format}`)
  }
  const kdf = h.kdf as Record<string, unknown> | null
  if (
    kdf === null ||
    typeof kdf !== 'object' ||
    kdf.name !== 'scrypt' ||
    kdf.dkLen !== 32 ||
    typeof kdf.N !== 'number' ||
    typeof kdf.r !== 'number' ||
    typeof kdf.p !== 'number' ||
    !isValidKdf({ N: kdf.N, r: kdf.r, p: kdf.p })
  ) {
    throw notAHandoff('header kdf')
  }
  if (typeof h.salt !== 'string' || !decodeBase64(h.salt, 16)) throw notAHandoff('header salt')
  if (typeof h.nonce !== 'string' || !decodeBase64(h.nonce, 12)) throw notAHandoff('header nonce')
  return h as HandoffHeader
}

/** Reads the unauthenticated header; `openHandoffFile` authenticates it. */
function readHeader(file: Uint8Array): { header: HandoffHeader; end: number } {
  if (file.length > MAX_HANDOFF_FILE_BYTES) throw new HandoffError('too-large', 'file')
  if (file.length < PREFIX_LENGTH || !MAGIC.every((byte, i) => file[i] === byte)) {
    throw notAHandoff('magic')
  }
  const length = uint32(file).getUint32(MAGIC.length, false)
  const end = PREFIX_LENGTH + length
  if (length > MAX_HEADER_LENGTH || end > file.length) throw notAHandoff('header length')
  let value: unknown
  try {
    value = JSON.parse(decodeUtf8(file.subarray(PREFIX_LENGTH, end)))
  } catch {
    throw notAHandoff('header json')
  }
  const header = validateHeader(value)
  if (file.length - end < GCM_TAG_LENGTH) throw notAHandoff('body')
  return { header, end }
}

/** gunzip with a hard output cap, fed in small chunks so a bomb fails before it allocates. */
function gunzipCapped(data: Uint8Array, max: number): Uint8Array {
  const chunks: Uint8Array[] = []
  let total = 0
  let done = false
  const inflater = new Gunzip((chunk, final) => {
    total += chunk.length
    if (total > max) throw new HandoffError('too-large', 'decompressed size')
    chunks.push(chunk)
    if (final) done = true
  })
  for (let i = 0; i < data.length; i += INFLATE_CHUNK) {
    const end = Math.min(i + INFLATE_CHUNK, data.length)
    inflater.push(data.subarray(i, end), end === data.length)
  }
  if (!done) throw new Error('truncated gzip')
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

/**
 * Encrypts a payload into `.finpal-handoff` bytes. The caller validates the payload first
 * (`buildHandoffPayload`) and supplies cryptographic randomness.
 */
export async function createHandoffFile(input: {
  payload: HandoffPayload
  code: string
  randomBytes: RandomBytes
  kdf?: HandoffKdfParams
  onProgress?: (fraction: number) => void
}): Promise<Uint8Array> {
  const code = normalizeHandoffCode(input.code)
  if (code === null) throw new HandoffError('invalid-code')
  const kdf = input.kdf ?? DEFAULT_HANDOFF_KDF
  if (!isValidKdf(kdf)) throw new Error('Handoff key settings are not supported.')
  // Copy injected bytes: the caller may reuse its buffer.
  const salt = new Uint8Array(input.randomBytes(16))
  const nonce = new Uint8Array(input.randomBytes(12))
  if (salt.length !== 16 || nonce.length !== 12) throw new Error('Could not generate randomness.')

  const json = encodeUtf8(JSON.stringify(parseHandoffPayload(input.payload)))
  if (json.length > MAX_HANDOFF_JSON_BYTES) throw new HandoffError('too-large', 'payload json')
  const compressed = gzipSync(json, { level: 9, mtime: 0 })
  json.fill(0)

  const header: HandoffHeader = {
    format: HANDOFF_FILE_FORMAT,
    app: 'finpal-handoff',
    kdf: { name: 'scrypt', N: kdf.N, r: kdf.r, p: kdf.p, dkLen: 32 },
    salt: encodeBase64(salt),
    nonce: encodeBase64(nonce),
  }
  const headerBytes = encodeUtf8(JSON.stringify(header))
  const aad = new Uint8Array(PREFIX_LENGTH + headerBytes.length)
  aad.set(MAGIC)
  uint32(aad).setUint32(MAGIC.length, headerBytes.length, false)
  aad.set(headerBytes, PREFIX_LENGTH)

  const key = await deriveKey(code, salt, kdf, input.onProgress)
  try {
    const body = gcm(key, nonce, aad).encrypt(compressed)
    const file = new Uint8Array(aad.length + body.length)
    file.set(aad)
    file.set(body, aad.length)
    if (file.length > MAX_HANDOFF_FILE_BYTES) throw new HandoffError('too-large', 'file')
    return file
  } finally {
    key.fill(0)
    compressed.fill(0)
  }
}

/**
 * Checks the outer structure without the code: magic, header, version. Use it to reject a
 * wrong or newer file before asking for the code. Throws `HandoffError`.
 */
export function inspectHandoffFile(file: Uint8Array): { format: number } {
  return { format: readHeader(file).header.format }
}

/**
 * Decrypts, decompresses and validates a `.finpal-handoff` file. Throws `HandoffError`
 * for every failure the person can act on.
 */
export async function openHandoffFile(input: {
  file: Uint8Array
  code: string
  onProgress?: (fraction: number) => void
}): Promise<HandoffPayload> {
  const { file } = input
  const { header, end } = readHeader(file)
  const code = normalizeHandoffCode(input.code)
  if (code === null) throw new HandoffError('invalid-code')

  const key = await deriveKey(code, decodeBase64(header.salt, 16)!, header.kdf, input.onProgress)
  let compressed: Uint8Array
  try {
    compressed = gcm(key, decodeBase64(header.nonce, 12)!, file.subarray(0, end)).decrypt(
      file.subarray(end),
    )
  } catch {
    throw new HandoffError('wrong-code-or-damaged')
  } finally {
    key.fill(0)
  }

  let value: unknown
  try {
    value = JSON.parse(decodeUtf8(gunzipCapped(compressed, MAX_HANDOFF_JSON_BYTES)))
  } catch (error) {
    if (error instanceof HandoffError) throw error
    throw new HandoffError('invalid-payload', 'not gzip json')
  } finally {
    compressed.fill(0)
  }
  return parseHandoffPayload(value)
}

/** `finpal-2026-27.finpal-handoff`. */
export function handoffFileName(taxYear: string): string {
  return `finpal-${taxYear}${HANDOFF_FILE_EXTENSION}`
}
