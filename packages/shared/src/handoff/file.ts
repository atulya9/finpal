import { Gunzip, gzipSync } from 'fflate'
import { crc32, decodeUtf8, encodeUtf8 } from './bytes'
import { HandoffError } from './errors'
import { parseHandoffPayload } from './payload'
import type { HandoffPayload } from './types'

/**
 * The `.finpal-handoff` file (#119 §6 fallback, #245): the app writes it, finpal.site
 * reads it, nothing travels over a network.
 *
 *   "FINPALHO" | u32 big-endian header length | header JSON | gzip(payload JSON)
 *
 * Not encrypted: this is a stopgap until a direct handoff (#246), and a code short enough
 * to type could be guessed in minutes by anyone holding the file, so it would only add a
 * step. Anyone with a copy of the file can read it; the app says so and asks the person to
 * delete it after importing. gzip's CRC-32 (checked here) catches a damaged file. The header carries the
 * container version, so a later format (encrypted or not) can be told apart.
 */

export const HANDOFF_FILE_EXTENSION = '.finpal-handoff'
export const HANDOFF_FILE_FORMAT = 1
/** Largest file the website will read. */
export const MAX_HANDOFF_FILE_BYTES = 16 * 1024 * 1024
/** Largest payload JSON after decompression. */
export const MAX_HANDOFF_JSON_BYTES = 32 * 1024 * 1024

type HandoffHeader = { format: 1; app: 'finpal-handoff' }

const MAGIC = Uint8Array.from([70, 73, 78, 80, 65, 76, 72, 79]) // FINPALHO
const PREFIX_LENGTH = MAGIC.length + 4
const MAX_HEADER_LENGTH = 1024
const INFLATE_CHUNK = 4096

function notAHandoff(detail: string): HandoffError {
  return new HandoffError('not-a-handoff', detail)
}

function uint32(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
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
  return { format: 1, app: 'finpal-handoff' }
}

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
  return { header: validateHeader(value), end }
}

/**
 * gunzip with a hard output cap, fed in small chunks so a bomb fails before it allocates.
 * fflate does not check gzip's trailer, so the CRC-32 and length are checked here.
 */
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
  if (data.length < 8) throw new Error('truncated gzip')
  const trailer = new DataView(data.buffer, data.byteOffset + data.length - 8, 8)
  if (trailer.getUint32(0, true) !== crc32(out) || trailer.getUint32(4, true) !== total >>> 0) {
    throw new Error('gzip checksum mismatch')
  }
  return out
}

/** Validates the payload and writes `.finpal-handoff` bytes. */
export function createHandoffFile(payload: HandoffPayload): Uint8Array {
  const json = encodeUtf8(JSON.stringify(parseHandoffPayload(payload)))
  if (json.length > MAX_HANDOFF_JSON_BYTES) throw new HandoffError('too-large', 'payload json')
  const body = gzipSync(json, { level: 9, mtime: 0 })
  const header: HandoffHeader = { format: HANDOFF_FILE_FORMAT, app: 'finpal-handoff' }
  const headerBytes = encodeUtf8(JSON.stringify(header))
  const file = new Uint8Array(PREFIX_LENGTH + headerBytes.length + body.length)
  file.set(MAGIC)
  uint32(file).setUint32(MAGIC.length, headerBytes.length, false)
  file.set(headerBytes, PREFIX_LENGTH)
  file.set(body, PREFIX_LENGTH + headerBytes.length)
  if (file.length > MAX_HANDOFF_FILE_BYTES) throw new HandoffError('too-large', 'file')
  return file
}

/**
 * Reads and validates a `.finpal-handoff` file. Throws `HandoffError` for every failure
 * the person can act on: not a handoff, too large, newer version, damaged, invalid data.
 */
export function openHandoffFile(file: Uint8Array): HandoffPayload {
  const { end } = readHeader(file)
  let json: Uint8Array
  try {
    json = gunzipCapped(file.subarray(end), MAX_HANDOFF_JSON_BYTES)
  } catch (error) {
    if (error instanceof HandoffError) throw error
    throw new HandoffError('damaged', 'gzip')
  }
  let value: unknown
  try {
    value = JSON.parse(decodeUtf8(json))
  } catch {
    throw new HandoffError('invalid-payload', 'not json')
  }
  return parseHandoffPayload(value)
}

/** `finpal-2026-27.finpal-handoff`. */
export function handoffFileName(taxYear: string): string {
  return `finpal-${taxYear}${HANDOFF_FILE_EXTENSION}`
}
