/**
 * Byte helpers that need no DOM or Node globals: Hermes may lack `TextDecoder`, and the
 * shared package's TypeScript lib has neither `TextEncoder` nor `atob`.
 */

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/** Code point at `i`, with lone surrogates replaced by U+FFFD as TextEncoder does. */
function codePointAt(value: string, i: number): number {
  const code = value.charCodeAt(i)
  if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
    const next = value.charCodeAt(i + 1)
    if (next >= 0xdc00 && next <= 0xdfff) return 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
  }
  return code >= 0xd800 && code <= 0xdfff ? 0xfffd : code
}

export function encodeUtf8(value: string): Uint8Array {
  let length = 0
  for (let i = 0; i < value.length; i++) {
    const code = codePointAt(value, i)
    if (code >= 0x10000) i++
    length += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }
  const out = new Uint8Array(length)
  let j = 0
  for (let i = 0; i < value.length; i++) {
    const code = codePointAt(value, i)
    if (code < 0x80) {
      out[j++] = code
    } else if (code < 0x800) {
      out[j++] = 0xc0 | (code >> 6)
      out[j++] = 0x80 | (code & 63)
    } else if (code < 0x10000) {
      out[j++] = 0xe0 | (code >> 12)
      out[j++] = 0x80 | ((code >> 6) & 63)
      out[j++] = 0x80 | (code & 63)
    } else {
      i++
      out[j++] = 0xf0 | (code >> 18)
      out[j++] = 0x80 | ((code >> 12) & 63)
      out[j++] = 0x80 | ((code >> 6) & 63)
      out[j++] = 0x80 | (code & 63)
    }
  }
  return out
}

/** Strict UTF-8 decoder; throws on malformed input. */
export function decodeUtf8(bytes: Uint8Array): string {
  const parts: string[] = []
  let chunk: number[] = []
  const flush = () => {
    parts.push(String.fromCodePoint(...chunk))
    chunk = []
  }
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++]!
    let codePoint: number
    if (first < 0x80) {
      codePoint = first
    } else {
      const length =
        first >= 0xc2 && first <= 0xdf
          ? 2
          : first >= 0xe0 && first <= 0xef
            ? 3
            : first >= 0xf0 && first <= 0xf4
              ? 4
              : 0
      if (length === 0 || i + length - 1 > bytes.length) throw new Error('Invalid UTF-8.')
      codePoint = first & (0x7f >> length)
      for (let j = 1; j < length; j++) {
        const next = bytes[i++]!
        if ((next & 0xc0) !== 0x80) throw new Error('Invalid UTF-8.')
        codePoint = (codePoint << 6) | (next & 0x3f)
      }
      const minimum = length === 2 ? 0x80 : length === 3 ? 0x800 : 0x10000
      if (
        codePoint < minimum ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff) ||
        codePoint > 0x10ffff
      ) {
        throw new Error('Invalid UTF-8.')
      }
    }
    chunk.push(codePoint)
    if (chunk.length >= 4096) flush()
  }
  flush()
  return parts.join('')
}

export function encodeBase64(bytes: Uint8Array): string {
  let result = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const word = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    result += BASE64[(word >>> 18) & 63]! + BASE64[(word >>> 12) & 63]!
    result += i + 1 < bytes.length ? BASE64[(word >>> 6) & 63] : '='
    result += i + 2 < bytes.length ? BASE64[word & 63] : '='
  }
  return result
}

/** Canonical base64 of exactly `length` bytes, or null. */
export function decodeBase64(value: string, length: number): Uint8Array | null {
  if (value.length !== Math.ceil(length / 3) * 4 || !BASE64_PATTERN.test(value)) return null
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  if ((value.length / 4) * 3 - padding !== length) return null
  const bytes = new Uint8Array(length)
  for (let i = 0, j = 0; i < value.length; i += 4) {
    const word =
      (BASE64.indexOf(value[i]!) << 18) |
      (BASE64.indexOf(value[i + 1]!) << 12) |
      ((BASE64.indexOf(value[i + 2]!) & 63) << 6) |
      (BASE64.indexOf(value[i + 3]!) & 63)
    bytes[j++] = word >>> 16
    if (j < length) bytes[j++] = word >>> 8
    if (j < length) bytes[j++] = word
  }
  return encodeBase64(bytes) === value ? bytes : null
}
