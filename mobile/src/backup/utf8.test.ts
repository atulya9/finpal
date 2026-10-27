import { describe, expect, it } from 'vitest'
import { decodeUtf8 } from './utf8'

describe('strict UTF-8 decoding', () => {
  it.each([
    '',
    'ASCII text\0\n',
    'नमस्ते दुनिया',
    '😀🧾',
    '₹123.45',
    'café खर्च ₹ 🥗',
    '\u007f\u0080\u07ff\u0800\ud7ff\ue000\uffff\u{10000}\u{10ffff}',
  ])('round-trips TextEncoder output for %j', (text) => {
    const bytes = new TextEncoder().encode(text)
    expect(decodeUtf8(bytes)).toBe(text)
    expect(new TextEncoder().encode(decodeUtf8(bytes))).toEqual(bytes)
  })

  it('decodes a view at a nonzero offset without reading surrounding bytes', () => {
    const bytes = new Uint8Array([0xff, 0xe2, 0x82, 0xb9, 0xff])
    expect(decodeUtf8(bytes.subarray(1, 4))).toBe('₹')
  })

  it.each([
    [0xc0, 0x80],
    [0xc1, 0xbf],
    [0xe0, 0x80, 0x80],
    [0xe0, 0x9f, 0xbf],
    [0xf0, 0x80, 0x80, 0x80],
    [0xf0, 0x8f, 0xbf, 0xbf],
  ])('rejects overlong encodings %j', (...bytes) => {
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
  })

  it.each([
    [0xed, 0xa0, 0x80],
    [0xed, 0xaf, 0xbf],
    [0xed, 0xb0, 0x80],
    [0xed, 0xbf, 0xbf],
  ])('rejects UTF-16 surrogates %j', (...bytes) => {
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
  })

  it.each([
    [0xf4, 0x90, 0x80, 0x80],
    [0xf4, 0xbf, 0xbf, 0xbf],
    [0xf5, 0x80, 0x80, 0x80],
  ])('rejects code points above U+10FFFF %j', (...bytes) => {
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
  })

  it.each([[0xc2], [0xe2], [0xe2, 0x82], [0xf0], [0xf0, 0x9f], [0xf0, 0x9f, 0x98]])(
    'rejects truncated sequences %j',
    (...bytes) => {
      expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
    },
  )

  it.each([[0x80], [0xbf], [0x61, 0x80]])('rejects stray continuation bytes %j', (...bytes) => {
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
  })

  it.each([
    [0xc2, 0x20],
    [0xe2, 0x28, 0xa1],
    [0xe2, 0x82, 0x7f],
    [0xf0, 0x28, 0x8c, 0xbc],
    [0xf0, 0x90, 0x28, 0xbc],
    [0xf0, 0x90, 0x80, 0xff],
  ])('rejects invalid continuation bytes %j', (...bytes) => {
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
  })

  it.each([[0xf8], [0xfe], [0xff]])('rejects invalid leading bytes %j', (...bytes) => {
    expect(() => decodeUtf8(new Uint8Array(bytes))).toThrow('Invalid UTF-8.')
  })
})
