/** Decodes UTF-8 strictly, without relying on TextDecoder being available on Hermes. */
export function decodeUtf8(bytes: Uint8Array): string {
  let result = ''
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++]
    if (first < 0x80) {
      result += String.fromCharCode(first)
      continue
    }
    const length =
      first >= 0xc2 && first <= 0xdf
        ? 2
        : first >= 0xe0 && first <= 0xef
          ? 3
          : first >= 0xf0 && first <= 0xf4
            ? 4
            : 0
    if (length === 0 || i + length - 1 > bytes.length) throw new Error('Invalid UTF-8.')
    let codePoint = first & (0x7f >> length)
    for (let j = 1; j < length; j++) {
      const next = bytes[i++]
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
    result += String.fromCodePoint(codePoint)
  }
  return result
}
