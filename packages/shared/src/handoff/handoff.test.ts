import { gzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { crc32, decodeUtf8, encodeUtf8 } from './bytes'
import {
  HANDOFF_FILE_EXTENSION,
  HandoffError,
  HANDOFF_LIMITS,
  HANDOFF_PAYLOAD_VERSION,
  MAX_HANDOFF_FILE_BYTES,
  buildHandoffPayload,
  createHandoffFile,
  handoffFileName,
  openHandoffFile,
  parseHandoffPayload,
  sanitizeHandoffText,
  type BuildHandoffInput,
  type HandoffErrorCode,
} from './index'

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
 * `FROZEN_V1` as the first release's writer stores it, in hex. Frozen: if this stops
 * opening, the file format broke.
 */
const FROZEN_V1_FILE_HEX = [
  '46494e50414c484f000000237b22666f726d6174223a312c22617070223a2266696e70616c2d68616e646f66',
  '66227d1f8b08000000000002039d53616bdb3010fd2b419f63233b4ddbf85b9751161823d031d8463e28d225',
  '16b32523c9a125e4bfef4e6e9cda84b136e4d3ddd3bb77ef9d8fecc08a6ccaa40311403d0456b09ce7b74996',
  '25d9fc7bc68b192f384f39e7bfd89489a66105be01e7b53588e5e95dcab1e16509b5f871aee78bd39405f1fc',
  '13843b33e67788d34656ad02ac05278c173220de63a37176a72b6c1c99d8c3276114625aa3c0dd127f231c98',
  'e01ffa96450db15343709615c1b530650ef6ba869509082650a5180a91d648688267c5ef23d3f45a816ae3e8',
  '549b03f850133991e18280808e2dd820aab5d01e656573b4007f84316d5feeab6fd659da96a6e783e24ad178',
  '16329c1272b639f37cb381dc58af1f273b67eb492861b2c567b244e5af6ae119ea26aa2d9d48c8887f4a9d5d',
  '557a5523267f45e38c6dfad91898ad2155faa01518045c26ef44e547a3ff6be8b0d80ddd9cd091c149f45945',
  'cb145ee7f990f83ce137748c35f18d8350da41a488316f3579f547c79bf10d6e104fc6c952c40bf9ba5a6241',
  '22fbdeba172cac8c6fc97ea00152768ad997cf8fcbc9933868b327072ab1852a7a75cf976fccc26047521749',
  '4647fa41a917e2d99818ffe4cb80b80ffe9d1ee017555947d5cb62f1ca622ab535a1ac5e9ee2434a25167a21',
  '9444247d1571d3ad47d287c0f908b8b8ef809bd35fee9667a385040000',
].join('')

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16))
}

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

  it('rejects totals-only files that carry rows, ids or monthly spend', () => {
    const withRows = { ...clone(FROZEN_V1), include: 'totals' }
    expect(codeOf(() => parseHandoffPayload(withRows))).toBe('invalid-payload')
    const withIds = clone(totalsInput())
    withIds.concepts[0]!.transactionIds = ['t1']
    expect(codeOf(() => buildHandoffPayload(withIds))).toBe('invalid-payload')
    const withSpend = { ...totalsInput(), monthlySpend: [{ month: '2026-04', spendPaise: 100 }] }
    expect(codeOf(() => buildHandoffPayload(withSpend))).toBe('invalid-payload')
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

describe('handoff file', () => {
  function makeFile(payload = buildHandoffPayload(totalsInput())): Uint8Array {
    return createHandoffFile(payload)
  }

  function headerOf(file: Uint8Array): Record<string, unknown> {
    const length = new DataView(file.buffer, file.byteOffset).getUint32(8, false)
    return JSON.parse(decodeUtf8(file.subarray(12, 12 + length)))
  }

  /** A file with the given header and body, built the way the writer does. */
  function rawFile(header: unknown, body: Uint8Array): Uint8Array {
    const headerBytes = encodeUtf8(JSON.stringify(header))
    const file = new Uint8Array(12 + headerBytes.length + body.length)
    file.set(encodeUtf8('FINPALHO'))
    new DataView(file.buffer).setUint32(8, headerBytes.length, false)
    file.set(headerBytes, 12)
    file.set(body, 12 + headerBytes.length)
    return file
  }

  const HEADER = { format: 1, app: 'finpal-handoff' }

  it('round-trips a payload', () => {
    const payload = parseHandoffPayload(clone(FROZEN_V1))
    expect(openHandoffFile(createHandoffFile(payload))).toEqual(payload)
  })

  it('opens the frozen v1 file', () => {
    expect(openHandoffFile(fromHex(FROZEN_V1_FILE_HEX))).toEqual(FROZEN_V1)
  })

  it('writes a minimal header', () => {
    expect(headerOf(makeFile())).toEqual(HEADER)
  })

  it('validates the payload before writing', () => {
    const bad = { ...buildHandoffPayload(totalsInput()), taxYear: 'soon' }
    expect(codeOf(() => createHandoffFile(bad as never))).toBe('invalid-payload')
  })

  it('rejects files that are not handoffs', () => {
    expect(codeOf(() => openHandoffFile(new Uint8Array(0)))).toBe('not-a-handoff')
    expect(codeOf(() => openHandoffFile(encodeUtf8('{"v":1}')))).toBe('not-a-handoff')
    // A Finpal backup has a different magic.
    expect(codeOf(() => openHandoffFile(encodeUtf8('FINPALBK\0\0\0\x02{}')))).toBe('not-a-handoff')
    expect(codeOf(() => openHandoffFile(makeFile().subarray(0, 14)))).toBe('not-a-handoff')
    expect(
      codeOf(() => openHandoffFile(rawFile({ ...HEADER, app: 'finpal' }, new Uint8Array()))),
    ).toBe('not-a-handoff')
  })

  it('rejects newer file formats with a clear message', () => {
    const newer = rawFile({ ...HEADER, format: 2 }, new Uint8Array())
    expect(codeOf(() => openHandoffFile(newer))).toBe('newer-version')
  })

  it('reports a cut-off or corrupted file as damaged', () => {
    const file = makeFile()
    expect(codeOf(() => openHandoffFile(file.subarray(0, file.length - 6)))).toBe('damaged')
    const flipped = new Uint8Array(file)
    flipped[flipped.length - 1]! ^= 1
    expect(codeOf(() => openHandoffFile(flipped))).toBe('damaged')
  })

  it('rejects oversized files before reading them', () => {
    expect(codeOf(() => openHandoffFile(new Uint8Array(MAX_HANDOFF_FILE_BYTES + 1)))).toBe(
      'too-large',
    )
  })

  it('stops a decompression bomb at the size limit', () => {
    // 40 MiB of zeros gzips to ~40 KiB; the cap is 32 MiB.
    const bomb = rawFile(HEADER, gzipSync(new Uint8Array(40 * 1024 * 1024)))
    expect(codeOf(() => openHandoffFile(bomb))).toBe('too-large')
  })

  it('rejects a body that is not JSON, and newer payload versions', () => {
    const notJson = rawFile(HEADER, gzipSync(encodeUtf8('not json')))
    expect(codeOf(() => openHandoffFile(notJson))).toBe('invalid-payload')
    const newer = rawFile(HEADER, gzipSync(encodeUtf8(JSON.stringify({ ...FROZEN_V1, v: 2 }))))
    expect(codeOf(() => openHandoffFile(newer))).toBe('newer-version')
  })

  it('names files by tax year', () => {
    expect(handoffFileName('2026-27')).toBe(`finpal-2026-27${HANDOFF_FILE_EXTENSION}`)
  })
})

describe('bytes', () => {
  it('computes gzip CRC-32', () => {
    expect(crc32(encodeUtf8('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array(0))).toBe(0)
  })

  it('round-trips UTF-8, including emoji and Devanagari', () => {
    const text = 'Rent ₹ किराया 🏠 é'
    expect(decodeUtf8(encodeUtf8(text))).toBe(text)
  })

  it('rejects malformed UTF-8', () => {
    expect(() => decodeUtf8(Uint8Array.from([0xc3]))).toThrow()
    expect(() => decodeUtf8(Uint8Array.from([0xed, 0xa0, 0x80]))).toThrow()
  })
})
