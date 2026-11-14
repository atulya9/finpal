import { gzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { decodeBase64, decodeUtf8, encodeBase64, encodeUtf8 } from './bytes'
import {
  DEFAULT_HANDOFF_KDF,
  HANDOFF_FILE_EXTENSION,
  HandoffError,
  HANDOFF_LIMITS,
  HANDOFF_PAYLOAD_VERSION,
  MAX_HANDOFF_FILE_BYTES,
  buildHandoffPayload,
  createHandoffFile,
  generateHandoffCode,
  handoffFileName,
  inspectHandoffFile,
  normalizeHandoffCode,
  openHandoffFile,
  parseHandoffPayload,
  sanitizeHandoffText,
  type BuildHandoffInput,
  type HandoffErrorCode,
} from './index'
import { gcm } from '@noble/ciphers/aes.js'
import { scrypt } from '@noble/hashes/scrypt.js'

/** Fast KDF for tests; the minimum the reader accepts. */
const FAST_KDF = { N: 2 ** 10, r: 8, p: 1 }

function counterRandom(seed = 1): (n: number) => Uint8Array {
  let next = seed
  return (n) => Uint8Array.from({ length: n }, () => (next = (next * 73 + 41) % 256))
}

/**
 * A v1 payload exactly as the first app release writes it. Frozen: never edit. Every
 * future reader must keep accepting it (upgrading it if the shape moves on).
 */
const FROZEN_V1 = {
  v: 1,
  createdAt: '2026-11-15T10:30:00.000Z',
  app: { version: '0.7.0', schemaVersion: 29 },
  taxYear: '2026-27',
  include: 'transactions',
  profile: { ageBand: 'under60', parentsAgeBand: 'over60', metro: true, regimeIntent: 'old' },
  concepts: [
    {
      id: 'deduction.investments',
      mapped: true,
      totalPaise: 15_000_000,
      manualPaise: 5_000_000,
      manualNote: 'PPF from the branch',
      transactionCount: 2,
      transactionIds: ['t1', 't2'],
    },
    {
      id: 'exemption.hra-rent',
      mapped: true,
      totalPaise: 3_000_000,
      manualPaise: 0,
      transactionCount: 1,
      transactionIds: ['t3'],
    },
    {
      id: 'income.dividends',
      mapped: false,
      totalPaise: 0,
      manualPaise: 0,
      transactionCount: 0,
      transactionIds: [],
    },
  ],
  transactions: [
    {
      id: 't1',
      date: '2026-05-04',
      amountPaise: 5_000_000,
      direction: 'debit',
      kind: 'spend',
      merchant: 'LIC',
      category: 'Insurance',
      labels: ['80C'],
      account: 'HDFC Savings',
    },
    { id: 't2', date: '2026-09-10', amountPaise: 5_000_000, direction: 'debit', kind: 'spend' },
    {
      id: 't3',
      date: '2026-06-01',
      amountPaise: 3_000_000,
      direction: 'debit',
      kind: 'spend',
      merchant: 'Landlord',
      labels: ['rent'],
    },
  ],
  monthlySpend: [
    { month: '2026-04', spendPaise: 4_500_000 },
    { month: '2026-05', spendPaise: 9_800_000 },
  ],
}

/**
 * `FROZEN_V1` encrypted with code 042917 by the first release's writer (N = 2^10 so the
 * test is fast). Frozen: if this stops opening, the file format broke.
 */
const FROZEN_V1_FILE_BASE64 = [
  'RklOUEFMSE8AAACYeyJmb3JtYXQiOjEsImFwcCI6ImZpbnBhbC1oYW5kb2ZmIiwia2RmIjp7Im5hbWUiOiJzY3J5cH',
  'QiLCJOIjoxMDI0LCJyIjo4LCJwIjoxLCJka0xlbiI6MzJ9LCJzYWx0IjoicGdPYTN5NmJZamMyczZvUHZrdHladz09',
  'Iiwibm9uY2UiOiJ4bU82UDA3N2dwZFdFOHB2In1UyWzhOUMZ3Ls9kU9qbIucW/VnyMtkAFbZSbg8pESkpbqRjx1H7d',
  'q1GsOXmRtIdfNCofYmSr+2unCp4p0zeagodnEPsqPBaO3QGT5+matBwm1fkPRKOzaP/LsDFghB+Gi07LOHrSNi8cYn',
  'nCchnYS5+IQF8TEOo1UhFxa8z68IHlVXEeDGce4PEVvlnJSUkuJ+MNJkiydxC7T4qoOPsvrDtNjSIrREfNpHd2JMGP',
  'Ma02u4qCHBQoSAR4VMFCEa/qy0I14FaNrzTaEnyBPyWxLBAQi6CNVCTC6kNeaouWPkFjCzEXu5D3TR2yJ0P5yVj8tQ',
  'NcYcyK9uxar1UWdDi8Q0ZYenvTg2+txOcSB2QVbEvxNHN3aHU3/T6XBd8ZLlMlij4e8jCD2UngZFR7GEuZjLJ8PNqU',
  'te5l8OEWuFk2ddzSlVXb+7FBJFn+5v7y8ZIopXYRGYen60MFxI9IpU8D3S+RDvBg1wLMCiYl3cKB6g4Tehzvpyfb08',
  'tcuDW0XkLNW5k4eeG7hHNdMv/bB1T7mc+0tH5N8UnXgSZSLBDmppntWn3zc+u0je3tok4m4+fo7T523wlGnhTwWOh4',
  '7CI+vtYZ7ru4wKiDbdvd8Lek8FHy76bmIEmC6g3vfZLiMoXeoBLNea9MToXzuaToStRLW053G74wvttV46qW5Gteqz',
  'er6Kk0nPlFevcaTJ39OX',
].join('')

function totalsInput(): BuildHandoffInput {
  return {
    createdAt: '2026-11-15T10:30:00.000Z',
    app: { version: '0.7.0', schemaVersion: 29 },
    taxYear: '2026-27',
    include: 'totals',
    profile: { ageBand: '60to80', parentsAgeBand: 'none', metro: null, regimeIntent: 'undecided' },
    concepts: [
      {
        id: 'deduction.investments',
        mapped: true,
        totalPaise: 12_000_000,
        manualPaise: 0,
        transactionCount: 4,
        transactionIds: [],
      },
    ],
    transactions: [],
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function codeOf(fn: () => unknown): HandoffErrorCode | 'none' | 'other' {
  try {
    fn()
    return 'none'
  } catch (error) {
    return error instanceof HandoffError ? error.code : 'other'
  }
}

async function asyncCodeOf(
  promise: Promise<unknown>,
): Promise<HandoffErrorCode | 'none' | 'other'> {
  try {
    await promise
    return 'none'
  } catch (error) {
    return error instanceof HandoffError ? error.code : 'other'
  }
}

describe('handoff payload', () => {
  it('parses the frozen v1 payload unchanged', () => {
    expect(parseHandoffPayload(clone(FROZEN_V1))).toEqual(FROZEN_V1)
  })

  it('builds totals-only payloads with v set', () => {
    const payload = buildHandoffPayload(totalsInput())
    expect(payload.v).toBe(HANDOFF_PAYLOAD_VERSION)
    expect(payload.transactions).toEqual([])
    expect(payload.monthlySpend).toBeUndefined()
  })

  it('rejects newer payload versions with a clear message', () => {
    const newer = { ...clone(FROZEN_V1), v: HANDOFF_PAYLOAD_VERSION + 1 }
    expect(codeOf(() => parseHandoffPayload(newer))).toBe('newer-version')
    try {
      parseHandoffPayload(newer)
    } catch (error) {
      expect((error as Error).message).toMatch(/newer version of the Finpal app/)
    }
  })

  it('rejects missing, zero and non-integer versions as invalid', () => {
    for (const v of [undefined, 0, -1, 1.5, '1', null]) {
      expect(codeOf(() => parseHandoffPayload({ ...clone(FROZEN_V1), v }))).toBe('invalid-payload')
    }
    expect(codeOf(() => parseHandoffPayload(null))).toBe('invalid-payload')
    expect(codeOf(() => parseHandoffPayload([]))).toBe('invalid-payload')
  })

  it('drops unknown fields instead of copying them', () => {
    const extra = clone(FROZEN_V1) as Record<string, unknown>
    extra.smsBody = 'Rs 500 debited'
    ;(extra.transactions as Record<string, unknown>[])[0]!.upiRef = '412345678901'
    const parsed = parseHandoffPayload(extra) as unknown as Record<string, unknown>
    expect(parsed.smsBody).toBeUndefined()
    expect((parsed.transactions as Record<string, unknown>[])[0]!.upiRef).toBeUndefined()
  })

  it.each([
    ['bad tax year', (p: any) => (p.taxYear = '2026-28')],
    ['bad include', (p: any) => (p.include = 'everything')],
    ['bad age band', (p: any) => (p.profile.ageBand = 'teen')],
    ['metro as string', (p: any) => (p.profile.metro = 'yes')],
    ['negative paise', (p: any) => (p.concepts[0].totalPaise = -1)],
    ['fractional paise', (p: any) => (p.transactions[0].amountPaise = 10.5)],
    ['huge paise', (p: any) => (p.transactions[0].amountPaise = HANDOFF_LIMITS.maxPaise + 1)],
    ['manual above total', (p: any) => (p.concepts[0].manualPaise = p.concepts[0].totalPaise + 1)],
    ['bad concept id', (p: any) => (p.concepts[0].id = '80C <script>')],
    ['duplicate concept', (p: any) => p.concepts.push(clone(p.concepts[0]))],
    ['duplicate row', (p: any) => p.transactions.push(clone(p.transactions[0]))],
    ['bad date', (p: any) => (p.transactions[0].date = '2026-02-30')],
    ['bad direction', (p: any) => (p.transactions[0].direction = 'up')],
    ['bad kind', (p: any) => (p.transactions[0].kind = 'unknown')],
    ['long merchant', (p: any) => (p.transactions[0].merchant = 'x'.repeat(81))],
    ['labels not a list', (p: any) => (p.transactions[0].labels = 'rent')],
    ['missing row', (p: any) => p.concepts[0].transactionIds.push('t9')],
    ['count mismatch', (p: any) => (p.concepts[0].transactionCount = 5)],
    ['unreferenced row', (p: any) => p.transactions.push({ ...p.transactions[1], id: 't4' })],
    ['bad month', (p: any) => (p.monthlySpend[0].month = '2026-13')],
    ['duplicate month', (p: any) => p.monthlySpend.push(clone(p.monthlySpend[0]))],
    ['bad createdAt', (p: any) => (p.createdAt = 'yesterday')],
  ])('rejects %s', (_name, mutate) => {
    const payload = clone(FROZEN_V1)
    mutate(payload)
    expect(codeOf(() => parseHandoffPayload(payload))).toBe('invalid-payload')
  })

  it('rejects totals-only files that carry rows or ids', () => {
    const withRows = { ...clone(FROZEN_V1), include: 'totals' }
    expect(codeOf(() => parseHandoffPayload(withRows))).toBe('invalid-payload')
    const withIds = clone(totalsInput())
    withIds.concepts[0]!.transactionIds = ['t1']
    expect(codeOf(() => buildHandoffPayload(withIds))).toBe('invalid-payload')
  })

  it('enforces list size limits', () => {
    const many = clone(totalsInput())
    many.concepts = Array.from({ length: HANDOFF_LIMITS.concepts + 1 }, (_, i) => ({
      ...many.concepts[0]!,
      id: `deduction.c${i}`,
    }))
    expect(codeOf(() => buildHandoffPayload(many))).toBe('too-large')
    const rows = { ...clone(FROZEN_V1), transactions: { length: HANDOFF_LIMITS.transactions + 1 } }
    rows.transactions = Array.from({ length: HANDOFF_LIMITS.transactions + 1 }, () => null) as never
    expect(codeOf(() => parseHandoffPayload(rows))).toBe('too-large')
  })

  it('accepts concept ids a newer concept list may add', () => {
    const input = clone(totalsInput())
    input.concepts[0]!.id = 'deduction.something-new'
    expect(buildHandoffPayload(input).concepts[0]!.id).toBe('deduction.something-new')
  })
})

describe('sanitizeHandoffText', () => {
  it.each([
    ['UPI/ramesh.k@okhdfcbank/Rent', 'UPI/ /Rent'],
    ['Paid to 9876543210@ybl', 'Paid to'],
    ['HDFC A/c XX1234', 'HDFC A/c'],
    ['Card ••••4321', 'Card'],
    ['Ref 412345678901 Swiggy', 'Ref Swiggy'],
    ['Swiggy', 'Swiggy'],
    ['  ', undefined],
    [null, undefined],
    ['123456', undefined],
  ])('%s → %s', (input, expected) => {
    const result = sanitizeHandoffText(input)
    if (expected === undefined) expect(result).toBeUndefined()
    else expect(result?.replace(/\s+/g, ' ')).toBe(expected.replace(/\s+/g, ' '))
  })

  it('keeps short numbers such as years and amounts', () => {
    expect(sanitizeHandoffText('Rent 2026')).toBe('Rent 2026')
  })

  it('caps the length', () => {
    expect(sanitizeHandoffText('a'.repeat(200))).toHaveLength(HANDOFF_LIMITS.nameLength)
  })
})

describe('handoff code', () => {
  it('generates six digits, keeping leading zeros', () => {
    expect(generateHandoffCode(() => Uint8Array.from([0, 0, 0, 7]))).toBe('000007')
    const random = counterRandom(9)
    for (let i = 0; i < 200; i++) expect(generateHandoffCode(random)).toMatch(/^\d{6}$/)
  })

  it('rejects biased draws and retries', () => {
    const draws = [Uint8Array.from([255, 255, 255, 255]), Uint8Array.from([0, 0, 0, 42])]
    expect(generateHandoffCode(() => draws.shift()!)).toBe('000042')
  })

  it('throws when randomness is broken', () => {
    expect(() => generateHandoffCode(() => new Uint8Array(0))).toThrow()
  })

  it('normalizes spaces and dashes', () => {
    expect(normalizeHandoffCode(' 123 456 ')).toBe('123456')
    expect(normalizeHandoffCode('123-456')).toBe('123456')
    expect(normalizeHandoffCode('12345')).toBeNull()
    expect(normalizeHandoffCode('12345a')).toBeNull()
    expect(normalizeHandoffCode('١٢٣٤٥٦')).toBeNull()
  })
})

describe('handoff file', () => {
  async function makeFile(code = '123456', payload = buildHandoffPayload(totalsInput())) {
    return createHandoffFile({ payload, code, randomBytes: counterRandom(), kdf: FAST_KDF })
  }

  it('round-trips a payload with the right code', async () => {
    const payload = parseHandoffPayload(clone(FROZEN_V1))
    const file = await createHandoffFile({
      payload,
      code: '042917',
      randomBytes: counterRandom(3),
      kdf: FAST_KDF,
    })
    expect(await openHandoffFile({ file, code: '042 917' })).toEqual(payload)
  })

  it('opens the frozen v1 file', async () => {
    const base64 = FROZEN_V1_FILE_BASE64
    const file = decodeBase64(
      base64,
      (base64.length / 4) * 3 - (base64.match(/=+$/)?.[0].length ?? 0),
    )!
    expect(await openHandoffFile({ file, code: '042917' })).toEqual(FROZEN_V1)
  })

  it('uses the default KDF settings when none are given', async () => {
    const file = await createHandoffFile({
      payload: buildHandoffPayload(totalsInput()),
      code: '000000',
      randomBytes: counterRandom(),
    })
    const headerLength = new DataView(file.buffer).getUint32(8, false)
    const header = JSON.parse(decodeUtf8(file.subarray(12, 12 + headerLength)))
    expect(header.kdf).toEqual({ name: 'scrypt', ...DEFAULT_HANDOFF_KDF, dkLen: 32 })
    expect(header.format).toBe(1)
    expect(Object.keys(header).sort()).toEqual(['app', 'format', 'kdf', 'nonce', 'salt'])
  })

  it('does not leak payload text in the file bytes', async () => {
    const file = await makeFile('123456', parseHandoffPayload(clone(FROZEN_V1)))
    const asText = Array.from(file, (b) => String.fromCharCode(b)).join('')
    for (const needle of ['Landlord', 'investments', '2026-27', 'HDFC']) {
      expect(asText).not.toContain(needle)
    }
  })

  it('rejects the wrong code', async () => {
    const file = await makeFile('123456')
    expect(await asyncCodeOf(openHandoffFile({ file, code: '123457' }))).toBe(
      'wrong-code-or-damaged',
    )
  })

  it('rejects a code that is not six digits before running the KDF', async () => {
    const file = await makeFile()
    expect(await asyncCodeOf(openHandoffFile({ file, code: '12345' }))).toBe('invalid-code')
    expect(
      await asyncCodeOf(
        createHandoffFile({
          payload: buildHandoffPayload(totalsInput()),
          code: 'abcdef',
          randomBytes: counterRandom(),
        }),
      ),
    ).toBe('invalid-code')
  })

  it('detects a changed header or body', async () => {
    const file = await makeFile()
    const body = new Uint8Array(file)
    body[body.length - 1]! ^= 1
    expect(await asyncCodeOf(openHandoffFile({ file: body, code: '123456' }))).toBe(
      'wrong-code-or-damaged',
    )
    // Re-encode the header with another (valid) nonce: the AAD no longer matches.
    const headerLength = new DataView(file.buffer).getUint32(8, false)
    const header = JSON.parse(decodeUtf8(file.subarray(12, 12 + headerLength)))
    header.nonce = encodeBase64(new Uint8Array(12))
    const newHeader = encodeUtf8(JSON.stringify(header))
    const swapped = new Uint8Array(12 + newHeader.length + file.length - 12 - headerLength)
    swapped.set(file.subarray(0, 12))
    new DataView(swapped.buffer).setUint32(8, newHeader.length, false)
    swapped.set(newHeader, 12)
    swapped.set(file.subarray(12 + headerLength), 12 + newHeader.length)
    expect(await asyncCodeOf(openHandoffFile({ file: swapped, code: '123456' }))).toBe(
      'wrong-code-or-damaged',
    )
  })

  it('rejects files that are not handoffs', async () => {
    expect(codeOf(() => inspectHandoffFile(new Uint8Array(0)))).toBe('not-a-handoff')
    expect(codeOf(() => inspectHandoffFile(encodeUtf8('{"v":1}')))).toBe('not-a-handoff')
    // A Finpal backup has a different magic.
    expect(codeOf(() => inspectHandoffFile(encodeUtf8('FINPALBK\0\0\0\x02{}')))).toBe(
      'not-a-handoff',
    )
    const file = await makeFile()
    expect(codeOf(() => inspectHandoffFile(file.subarray(0, 20)))).toBe('not-a-handoff')
    expect(inspectHandoffFile(file)).toEqual({ format: 1 })
  })

  function withHeader(file: Uint8Array, edit: (header: Record<string, any>) => void): Uint8Array {
    const headerLength = new DataView(file.buffer).getUint32(8, false)
    const header = JSON.parse(decodeUtf8(file.subarray(12, 12 + headerLength)))
    edit(header)
    const bytes = encodeUtf8(JSON.stringify(header))
    const out = new Uint8Array(12 + bytes.length + file.length - 12 - headerLength)
    out.set(file.subarray(0, 8))
    new DataView(out.buffer).setUint32(8, bytes.length, false)
    out.set(bytes, 12)
    out.set(file.subarray(12 + headerLength), 12 + bytes.length)
    return out
  }

  it('rejects newer file formats with a clear message before asking for the code', async () => {
    const newer = withHeader(await makeFile(), (h) => (h.format = 2))
    expect(codeOf(() => inspectHandoffFile(newer))).toBe('newer-version')
  })

  it.each([
    ['N too large', (h: any) => (h.kdf.N = 2 ** 17)],
    ['N too small', (h: any) => (h.kdf.N = 2 ** 9)],
    ['N not a power of two', (h: any) => (h.kdf.N = 3000)],
    ['other KDF', (h: any) => (h.kdf.name = 'pbkdf2')],
    ['short salt', (h: any) => (h.salt = 'AAAA')],
    ['other app', (h: any) => (h.app = 'finpal')],
  ])('rejects a header with %s', async (_name, edit) => {
    const file = withHeader(await makeFile(), edit)
    expect(codeOf(() => inspectHandoffFile(file))).toBe('not-a-handoff')
  })

  it('rejects oversized files before reading them', () => {
    const big = new Uint8Array(MAX_HANDOFF_FILE_BYTES + 1)
    expect(codeOf(() => inspectHandoffFile(big))).toBe('too-large')
  })

  /** Encrypts arbitrary bytes the way the writer does, to test what the reader does after decrypting. */
  function sealRaw(plain: Uint8Array, code = '123456'): Uint8Array {
    const header = {
      format: 1,
      app: 'finpal-handoff',
      kdf: { name: 'scrypt', ...FAST_KDF, dkLen: 32 },
      salt: encodeBase64(new Uint8Array(16)),
      nonce: encodeBase64(new Uint8Array(12)),
    }
    const headerBytes = encodeUtf8(JSON.stringify(header))
    const aad = new Uint8Array(12 + headerBytes.length)
    aad.set(encodeUtf8('FINPALHO'))
    new DataView(aad.buffer).setUint32(8, headerBytes.length, false)
    aad.set(headerBytes, 12)
    const key = scrypt(encodeUtf8(code), new Uint8Array(16), { ...FAST_KDF, dkLen: 32 })
    const body = gcm(key, new Uint8Array(12), aad).encrypt(plain)
    const file = new Uint8Array(aad.length + body.length)
    file.set(aad)
    file.set(body, aad.length)
    return file
  }

  it('stops a decompression bomb at the size limit', async () => {
    // 40 MiB of zeros gzips to ~40 KiB; the cap is 32 MiB.
    const bomb = gzipSync(new Uint8Array(40 * 1024 * 1024))
    expect(await asyncCodeOf(openHandoffFile({ file: sealRaw(bomb), code: '123456' }))).toBe(
      'too-large',
    )
  })

  it('rejects a well-encrypted body that is not gzip JSON', async () => {
    const notGzip = sealRaw(encodeUtf8('{"v":1}'))
    expect(await asyncCodeOf(openHandoffFile({ file: notGzip, code: '123456' }))).toBe(
      'invalid-payload',
    )
    const newer = sealRaw(gzipSync(encodeUtf8(JSON.stringify({ ...FROZEN_V1, v: 2 }))))
    expect(await asyncCodeOf(openHandoffFile({ file: newer, code: '123456' }))).toBe(
      'newer-version',
    )
  })

  it('names files by tax year', () => {
    expect(handoffFileName('2026-27')).toBe(`finpal-2026-27${HANDOFF_FILE_EXTENSION}`)
  })
})

describe('bytes', () => {
  it('round-trips UTF-8, including emoji and Devanagari', () => {
    const text = 'Rent ₹ किराया 🏠 é'
    expect(decodeUtf8(encodeUtf8(text))).toBe(text)
  })

  it('rejects malformed UTF-8', () => {
    expect(() => decodeUtf8(Uint8Array.from([0xc3]))).toThrow()
    expect(() => decodeUtf8(Uint8Array.from([0xed, 0xa0, 0x80]))).toThrow()
  })

  it('round-trips canonical base64 only', () => {
    const bytes = Uint8Array.from([1, 2, 3, 4, 5])
    const encoded = encodeBase64(bytes)
    expect(decodeBase64(encoded, 5)).toEqual(bytes)
    expect(decodeBase64(encoded, 4)).toBeNull()
    expect(decodeBase64('AQIDBAU=', 5)).toEqual(bytes)
    expect(decodeBase64('AQIDBAV=', 5)).toBeNull()
  })
})
