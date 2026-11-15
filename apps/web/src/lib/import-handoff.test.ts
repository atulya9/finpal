import 'fake-indexeddb/auto'
import {
  HandoffError,
  MAX_HANDOFF_FILE_BYTES,
  buildHandoffPayload,
  createHandoffFile,
  type BuildHandoffInput,
  type HandoffPayload,
} from '@finpal/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  diffHandoffs,
  importErrorMessage,
  previewHandoff,
  profileRows,
  readHandoffFile,
  taxYearLabel,
} from './import-handoff'
import { deleteAllImports, listImports, loadImport, saveImport } from './imported-data'

function input(over: Partial<BuildHandoffInput> = {}): BuildHandoffInput {
  return {
    createdAt: '2026-11-15T10:30:00.000Z',
    app: { version: '0.7.0', schemaVersion: 32 },
    taxYear: '2026-27',
    include: 'transactions',
    profile: { ageBand: 'under60', parentsAgeBand: 'over60', metro: true, regimeIntent: 'old' },
    concepts: [
      {
        id: 'deduction.investments',
        mapped: true,
        totalPaise: 6_000_000,
        manualPaise: 1_000_000,
        transactionCount: 1,
        transactionIds: ['lic'],
      },
      {
        id: 'exemption.hra-rent',
        mapped: true,
        totalPaise: 2_500_000,
        manualPaise: 0,
        transactionCount: 1,
        transactionIds: ['rent'],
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
      { id: 'lic', date: '2026-05-04', amountPaise: 5_000_000, direction: 'debit', kind: 'spend' },
      { id: 'rent', date: '2026-07-01', amountPaise: 2_500_000, direction: 'debit', kind: 'spend' },
    ],
    monthlySpend: [{ month: '2026-04', spendPaise: 1_200_000 }],
    ...over,
  }
}

function fileFor(payload: HandoffPayload): Blob {
  return new Blob([createHandoffFile(payload) as Uint8Array<ArrayBuffer>])
}

/** Every way a page could reach the network, replaced with spies that fail the test if called. */
function blockNetwork() {
  const spies = {
    fetch: vi.fn(() => {
      throw new Error('fetch called')
    }),
    XMLHttpRequest: vi.fn(() => {
      throw new Error('XMLHttpRequest used')
    }),
    WebSocket: vi.fn(() => {
      throw new Error('WebSocket used')
    }),
    EventSource: vi.fn(() => {
      throw new Error('EventSource used')
    }),
    sendBeacon: vi.fn(() => {
      throw new Error('sendBeacon called')
    }),
    Image: vi.fn(() => {
      throw new Error('Image used')
    }),
  }
  vi.stubGlobal('fetch', spies.fetch)
  vi.stubGlobal('XMLHttpRequest', spies.XMLHttpRequest)
  vi.stubGlobal('WebSocket', spies.WebSocket)
  vi.stubGlobal('EventSource', spies.EventSource)
  vi.stubGlobal('Image', spies.Image)
  vi.stubGlobal('navigator', { sendBeacon: spies.sendBeacon })
  return spies
}

beforeEach(async () => {
  await deleteAllImports()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const clone = <T>(value: T): T => structuredClone(value)

describe('import pipeline', () => {
  it('file → preview → IndexedDB → re-import diff → delete, with no network', async () => {
    const spies = blockNetwork()

    const first = buildHandoffPayload(input())
    const opened = await readHandoffFile(fileFor(first))
    expect(opened).toEqual(first)

    expect(await loadImport('2026-27')).toBeNull()
    const saved = await saveImport(opened, new Date('2026-11-15T12:00:00.000Z'))
    expect(saved.importedAt).toBe('2026-11-15T12:00:00.000Z')
    expect(await loadImport('2026-27')).toEqual(saved)

    // Re-import of the same year: show what changed, then replace.
    const second = buildHandoffPayload(
      input({
        include: 'totals',
        concepts: input().concepts.map((c) => ({
          ...c,
          totalPaise: c.id === 'deduction.investments' ? 7_500_000 : c.totalPaise,
          transactionIds: [],
        })),
        transactions: [],
        monthlySpend: undefined,
        profile: { ...input().profile, regimeIntent: 'undecided' },
      }),
    )
    const reopened = await readHandoffFile(fileFor(second))
    const existing = await loadImport(reopened.taxYear)
    expect(diffHandoffs(existing!.payload, reopened)).toEqual([
      {
        kind: 'concept',
        id: 'deduction.investments',
        name: 'Investments',
        beforePaise: 6_000_000,
        afterPaise: 7_500_000,
      },
      { kind: 'profile', label: 'Regime you expect', before: 'Old regime', after: 'Not decided' },
      { kind: 'include', before: 'transactions', after: 'totals' },
      { kind: 'transactions', before: 2, after: 0 },
      { kind: 'monthlySpend', before: 1, after: 0 },
    ])
    await saveImport(reopened)
    const all = await listImports()
    expect(all).toHaveLength(1)
    expect(all[0]!.payload).toEqual(second)

    await deleteAllImports()
    expect(await listImports()).toEqual([])
    expect(await loadImport('2026-27')).toBeNull()
    // Looking again after a delete does not leave an empty database behind.
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain('finpal-imports')

    for (const spy of Object.values(spies)) expect(spy).not.toHaveBeenCalled()
  })

  it('keeps one record per tax year', async () => {
    await saveImport(buildHandoffPayload(input()))
    await saveImport(
      buildHandoffPayload(
        input({ taxYear: '2025-26', transactions: [], concepts: [], monthlySpend: undefined }),
      ),
    )
    expect((await listImports()).map((r) => r.taxYear)).toEqual(['2026-27', '2025-26'])
  })

  it('skips stored records that no longer validate', async () => {
    const tampered = { ...buildHandoffPayload(input()), v: 99 } as unknown as HandoffPayload
    await saveImport(tampered)
    expect(await listImports()).toEqual([])
  })
})

describe('reading files', () => {
  it('rejects a file that is not a handoff', async () => {
    const error = await readHandoffFile(new Blob(['{"v":1}'])).catch((e) => e)
    expect(error).toBeInstanceOf(HandoffError)
    expect((error as HandoffError).code).toBe('not-a-handoff')
  })

  it('rejects an oversized file without reading it', async () => {
    const big = { size: MAX_HANDOFF_FILE_BYTES + 1, arrayBuffer: vi.fn() } as unknown as Blob
    const error = await readHandoffFile(big).catch((e) => e)
    expect((error as HandoffError).code).toBe('too-large')
    expect(big.arrayBuffer).not.toHaveBeenCalled()
  })

  it('explains a damaged file', async () => {
    const bytes = createHandoffFile(buildHandoffPayload(input()))
    const cut = new Blob([bytes.slice(0, bytes.length - 5) as Uint8Array<ArrayBuffer>])
    const error = await readHandoffFile(cut).catch((e) => e)
    expect(importErrorMessage(error)).toMatch(/damaged or incomplete/)
    expect(importErrorMessage(new Error('boom'))).toMatch(/Could not read this file/)
  })
})

describe('preview', () => {
  it('names concepts with old and new section numbers and counts rows', () => {
    const preview = previewHandoff(buildHandoffPayload(input()))
    expect(preview.taxYear).toBe('2026-27')
    expect(preview.transactionCount).toBe(2)
    expect(preview.months).toBe(1)
    expect(preview.mappedCount).toBe(2)
    expect(preview.concepts[0]).toMatchObject({
      name: 'Investments',
      section: '§80C (now s.123)',
      totalPaise: 6_000_000,
    })
    expect(preview.concepts.find((c) => c.id === 'exemption.hra-rent')?.section).toMatch(
      /^§10\(13A\) \(now Sch\. III/,
    )
  })

  it('reports a changed manual amount or monthly spend even when totals match', () => {
    const before = buildHandoffPayload(input())
    const after = clone(before)
    const concept = after.concepts.find((c) => c.manualPaise === 0 && c.transactionCount > 0)!
    concept.mapped = !concept.mapped
    after.monthlySpend![0]!.spendPaise += 100
    expect(diffHandoffs(before, after)).toEqual([
      { kind: 'conceptDetail', id: concept.id, name: expect.any(String) },
      { kind: 'monthlySpend', before: 1, after: 1 },
    ])
    expect(diffHandoffs(before, clone(before))).toEqual([])
  })

  it('names concepts of a later tax year with the newest list this page knows', () => {
    const payload = buildHandoffPayload(
      input({
        taxYear: '2027-28',
        include: 'totals',
        concepts: input().concepts.map((c) => ({ ...c, transactionIds: [] })),
        transactions: [],
        monthlySpend: undefined,
      }),
    )
    expect(previewHandoff(payload).concepts[0]).toMatchObject({ name: 'Investments' })
  })

  it('shows concept ids a newer app knows but this page does not', () => {
    const payload = buildHandoffPayload(
      input({
        include: 'totals',
        transactions: [],
        monthlySpend: undefined,
        concepts: [
          {
            id: 'deduction.future',
            mapped: true,
            totalPaise: 100,
            manualPaise: 0,
            transactionCount: 0,
            transactionIds: [],
          },
        ],
      }),
    )
    expect(previewHandoff(payload).concepts[0]).toMatchObject({
      name: 'deduction.future',
      section: '',
      group: 'other',
    })
  })

  it('labels the profile in plain words', () => {
    expect(profileRows(input().profile).map((r) => r.value)).toEqual([
      'Under 60',
      '60 or older',
      'Yes',
      'Old regime',
    ])
  })

  it('writes tax years with an en dash', () => {
    expect(taxYearLabel('2026-27')).toBe('2026–27')
  })
})

const SOURCES = import.meta.glob(
  [
    '/src/pages/ImportPage.tsx',
    '/src/lib/import-handoff.ts',
    '/src/lib/imported-data.ts',
    '../../../../packages/shared/src/handoff/*.ts',
    '!../../../../packages/shared/src/handoff/*.test.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

describe('no network code', () => {
  it('covers the page, its helpers and the shared handoff code', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThanOrEqual(9)
  })

  it.each(Object.entries(SOURCES))('%s makes no network calls', (_file, source) => {
    expect(source).not.toMatch(
      /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|new Image\b|navigator\.connection|import\(\s*['"]https?:/,
    )
  })
})
