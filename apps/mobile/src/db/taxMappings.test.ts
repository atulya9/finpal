/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_TAX_PROFILE } from '../tax/types'
import { createSavedFilter, deleteSavedFilter } from './savedFilters'
import { CURRENT_SCHEMA_SQL } from './schema'
import {
  deleteTaxMapping,
  loadTaxMappings,
  loadTaxOverview,
  loadTaxProfile,
  MAX_MANUAL_AMOUNT_PAISE,
  rolloverTaxMappings,
  saveTaxMapping,
  saveTaxProfile,
} from './taxMappings'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({
  getDb: async () => state.db,
  trackDbWork: <T>(fn: () => Promise<T>) => fn(),
}))

let sqlite: DatabaseSync

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  const db = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
    withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN')
      try {
        await task(db as unknown as SQLiteDatabase)
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  state.db = db
})

afterEach(() => sqlite.close())

function rows(sql: string) {
  return sqlite.prepare(sql).all()
}

function insertTx(
  id: string,
  receivedAt: Date,
  over: { kind?: string; direction?: string; amount?: number; ignored?: boolean } = {},
) {
  sqlite
    .prepare(
      `INSERT INTO transactions
        (id, amount_paise, direction, kind, origin, received_at, created_at, updated_at, confirmed_at, ignored_at)
       VALUES (?, ?, ?, ?, 'manual', ?, '2026-10-01', '2026-10-01', '2026-10-01', ?)`,
    )
    .run(
      id,
      over.amount ?? 100_000,
      over.direction ?? 'debit',
      over.kind ?? 'spend',
      receivedAt.toISOString(),
      over.ignored ? '2026-10-02' : null,
    )
}

function labelTx(txId: string, labelId: string) {
  sqlite
    .prepare('INSERT INTO transaction_labels (transaction_id, label_id) VALUES (?, ?)')
    .run(txId, labelId)
}

describe('tax profile', () => {
  it('starts from the seeded defaults', async () => {
    expect(
      rows(
        'SELECT id, age_band, parents_age_band, metro, regime_intent, rollover_year FROM tax_profile',
      ),
    ).toEqual([
      {
        id: 1,
        age_band: 'under60',
        parents_age_band: 'none',
        metro: null,
        regime_intent: 'undecided',
        rollover_year: null,
      },
    ])
    expect(await loadTaxProfile()).toEqual(DEFAULT_TAX_PROFILE)
  })

  it('merges a patch and round-trips every field', async () => {
    await saveTaxProfile({ ageBand: '60to80', metro: true })
    const saved = await saveTaxProfile({ parentsAgeBand: 'over60', regimeIntent: 'old' })
    expect(saved).toEqual({
      ageBand: '60to80',
      parentsAgeBand: 'over60',
      metro: true,
      regimeIntent: 'old',
    })
    expect(await loadTaxProfile()).toEqual(saved)
    await saveTaxProfile({ metro: false })
    expect((await loadTaxProfile()).metro).toBe(false)
    await saveTaxProfile({ metro: null })
    expect((await loadTaxProfile()).metro).toBeNull()
    expect(rows('SELECT COUNT(*) AS n FROM tax_profile')).toEqual([{ n: 1 }])
  })

  it('rejects bad values without writing, and the table refuses a second row', async () => {
    await expect(saveTaxProfile({ ageBand: 'teen' as never })).rejects.toThrow('Invalid age band')
    await expect(saveTaxProfile({ regimeIntent: 'both' as never })).rejects.toThrow()
    expect(await loadTaxProfile()).toEqual(DEFAULT_TAX_PROFILE)
    expect(() =>
      sqlite.exec("INSERT INTO tax_profile (id, updated_at) VALUES (2, '2026-11-01')"),
    ).toThrow()
  })

  it('recreates a missing row and falls back on unknown stored values', async () => {
    sqlite.exec('DELETE FROM tax_profile')
    expect(await loadTaxProfile()).toEqual(DEFAULT_TAX_PROFILE)
    await saveTaxProfile({ regimeIntent: 'new' })
    expect((await loadTaxProfile()).regimeIntent).toBe('new')
  })
})

describe('tax mappings', () => {
  it('creates, updates in place and loads by year', async () => {
    const filter = await createSavedFilter('80C', { version: 1, labelIds: ['l:80c'] })
    await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      savedFilterId: filter.id,
    })
    const updated = await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      manualAmountPaise: 2_160_000,
      manualNote: '  EPF  ',
    })
    expect(updated).toMatchObject({
      savedFilterId: filter.id,
      manualAmountPaise: 2_160_000,
      manualNote: 'EPF',
    })
    expect(await loadTaxMappings('2026-27')).toEqual([updated])
    expect(await loadTaxMappings('2027-28')).toEqual([])
    expect(await loadTaxMappings()).toEqual([updated])

    const cleared = await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      savedFilterId: null,
      manualNote: '',
    })
    expect(cleared).toMatchObject({
      savedFilterId: null,
      manualAmountPaise: 2_160_000,
      manualNote: null,
    })

    await deleteTaxMapping('deduction.investments', '2026-27')
    expect(await loadTaxMappings()).toEqual([])
  })

  it('rejects unknown concepts, bad years, bad amounts and missing filters', async () => {
    await expect(
      saveTaxMapping({ conceptId: 'deduction.nope', taxYear: '2026-27' }),
    ).rejects.toThrow('Unknown tax concept')
    await expect(
      saveTaxMapping({ conceptId: 'deduction.investments', taxYear: '2025-26' }),
    ).rejects.toThrow('Unknown tax concept')
    await expect(
      saveTaxMapping({ conceptId: 'deduction.investments', taxYear: '2026-28' as never }),
    ).rejects.toThrow('Invalid tax year')
    for (const bad of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(
        saveTaxMapping({
          conceptId: 'deduction.investments',
          taxYear: '2026-27',
          manualAmountPaise: bad,
        }),
      ).rejects.toThrow('Manual amount')
    }
    await expect(
      saveTaxMapping({
        conceptId: 'deduction.investments',
        taxYear: '2026-27',
        manualAmountPaise: MAX_MANUAL_AMOUNT_PAISE + 1,
      }),
    ).rejects.toThrow('₹1,000 crore or less')
    await expect(
      saveTaxMapping({
        conceptId: 'deduction.investments',
        taxYear: '2026-27',
        savedFilterId: 'missing',
      }),
    ).rejects.toThrow('Saved filter not found')
    expect(rows('SELECT * FROM tax_mappings')).toEqual([])
    expect(() =>
      sqlite.exec(
        "INSERT INTO tax_mappings (concept_id, tax_year, manual_amount_paise, updated_at) VALUES ('x', '2026-27', -5, 'now')",
      ),
    ).toThrow()
    // The cap is in the schema too, so a restored database can't carry a larger amount.
    expect(() =>
      sqlite.exec(
        "INSERT INTO tax_mappings (concept_id, tax_year, manual_amount_paise, updated_at) VALUES ('x', '2026-27', 1000000000001, 'now')",
      ),
    ).toThrow()
  })

  it('becomes not mapped when its saved filter is deleted', async () => {
    const filter = await createSavedFilter('80C', { version: 1, labelIds: ['l:80c'] })
    await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      savedFilterId: filter.id,
    })
    await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2027-28',
      savedFilterId: filter.id,
      manualAmountPaise: 500,
    })
    await deleteSavedFilter(filter.id)
    expect(
      (await loadTaxMappings()).map((m) => [m.taxYear, m.savedFilterId, m.manualAmountPaise]),
    ).toEqual([
      ['2026-27', null, 0],
      ['2027-28', null, 500],
    ])
    const overview = await loadTaxOverview('2026-27')
    expect(overview.concepts.find((c) => c.conceptId === 'deduction.investments')?.status).toBe(
      'not-mapped',
    )
  })
})

describe('loadTaxOverview', () => {
  it('totals the ledger for the tax year and warns about an excluded transfer', async () => {
    sqlite.exec(
      `INSERT INTO labels (id, name, created_at, updated_at) VALUES ('l:80c', '80C', '2026-10-01', '2026-10-01')`,
    )
    insertTx('lic', new Date(2026, 5, 1, 10), { amount: 1_200_000 })
    insertTx('ppf', new Date(2026, 6, 1, 10), { amount: 5_000_000, kind: 'transfer' })
    insertTx('march', new Date(2027, 2, 31, 22), { amount: 300_000 })
    insertTx('april', new Date(2027, 3, 1, 0, 30), { amount: 999_900 })
    insertTx('ignored', new Date(2026, 7, 1), { amount: 7, ignored: true })
    for (const id of ['lic', 'ppf', 'march', 'april', 'ignored']) labelTx(id, 'l:80c')
    const filter = await createSavedFilter('80C', {
      version: 1,
      labelIds: ['l:80c'],
      date: { preset: 'month' },
    })
    await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      savedFilterId: filter.id,
      manualAmountPaise: 1_000,
    })
    await saveTaxProfile({ regimeIntent: 'old' })

    const overview = await loadTaxOverview('2026-27')
    const investments = overview.concepts.find((c) => c.conceptId === 'deduction.investments')!
    expect(investments).toMatchObject({
      status: 'mapped',
      matchedPaise: 1_500_000,
      totalPaise: 1_501_000,
      transfersExcluded: { transactionIds: ['ppf'], paise: 5_000_000 },
    })
    expect(new Set(investments.transactionIds)).toEqual(new Set(['lic', 'march']))
    expect(overview.warnings).toEqual([
      {
        kind: 'transfer-excluded',
        conceptId: 'deduction.investments',
        transactionIds: ['ppf'],
        paise: 5_000_000,
      },
    ])
  })
})

describe('year rollover', () => {
  async function mapLastYear() {
    const f80c = await createSavedFilter('80C', { version: 1, labelIds: ['l:80c'] })
    const fRent = await createSavedFilter('Rent', { version: 1, labelIds: ['l:rent'] })
    await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      savedFilterId: f80c.id,
      manualAmountPaise: 2_160_000,
      manualNote: 'EPF via salary',
    })
    await saveTaxMapping({
      conceptId: 'exemption.hra-rent',
      taxYear: '2026-27',
      savedFilterId: fRent.id,
    })
    // A concept the 2027-28 list may drop, written directly as an older build would have.
    sqlite.exec(`INSERT INTO tax_mappings (concept_id, tax_year, saved_filter_id, manual_amount_paise, updated_at)
      VALUES ('deduction.retired', '2026-27', NULL, 0, '2026-05-01')`)
    return { f80c, fRent }
  }

  it('records the current year on first run with nothing to copy', async () => {
    expect(await rolloverTaxMappings(new Date(2026, 10, 8))).toEqual({
      taxYear: '2026-27',
      fromYear: null,
      copied: [],
      needsReview: [],
    })
    expect(rows('SELECT rollover_year FROM tax_profile')).toEqual([{ rollover_year: '2026-27' }])
    expect(await rolloverTaxMappings(new Date(2026, 10, 9))).toBeNull()
  })

  it('copies last year on the first open after 1 April, once, and flags missing concepts', async () => {
    const { f80c, fRent } = await mapLastYear()
    expect(await rolloverTaxMappings(new Date(2026, 10, 8))).toMatchObject({ copied: [] })
    // 31 March: still 2026-27.
    expect(await rolloverTaxMappings(new Date(2027, 2, 31, 23, 59))).toBeNull()

    const result = await rolloverTaxMappings(new Date(2027, 3, 1, 0, 1))
    expect(result).toEqual({
      taxYear: '2027-28',
      fromYear: '2026-27',
      copied: ['deduction.investments', 'deduction.retired', 'exemption.hra-rent'],
      needsReview: ['deduction.retired'],
    })
    const next = await loadTaxMappings('2027-28')
    expect(
      next.map((m) => [m.conceptId, m.savedFilterId, m.manualAmountPaise, m.manualNote]),
    ).toEqual([
      ['deduction.investments', f80c.id, 0, 'EPF via salary'],
      ['deduction.retired', null, 0, null],
      ['exemption.hra-rent', fRent.id, 0, null],
    ])
    // Last year is untouched.
    expect(
      (await loadTaxMappings('2026-27')).find((m) => m.conceptId === 'deduction.investments')
        ?.manualAmountPaise,
    ).toBe(2_160_000)

    const overview = await loadTaxOverview('2027-28')
    expect(overview.provisional).toBe(true)
    expect(overview.warnings).toContainEqual({
      kind: 'needs-review',
      conceptIds: ['deduction.retired'],
    })

    // A deletion in the new year sticks: rollover does not run again that year.
    await deleteTaxMapping('exemption.hra-rent', '2027-28')
    expect(await rolloverTaxMappings(new Date(2027, 5, 1))).toBeNull()
    expect((await loadTaxMappings('2027-28')).map((m) => m.conceptId)).not.toContain(
      'exemption.hra-rent',
    )
  })

  it('keeps rows already set for the new year and copies from the newest earlier year', async () => {
    await mapLastYear()
    sqlite.exec(`INSERT INTO tax_mappings (concept_id, tax_year, manual_amount_paise, updated_at) VALUES
      ('income.salary', '2024-25', 0, '2024-05-01'),
      ('income.dividends', '2028-29', 0, '2026-05-01')`)
    await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2027-28',
      manualAmountPaise: 99,
    })
    const result = await rolloverTaxMappings(new Date(2027, 3, 2))
    expect(result?.fromYear).toBe('2026-27')
    expect(result?.copied).toEqual(['deduction.retired', 'exemption.hra-rent'])
    expect(
      (await loadTaxMappings('2027-28')).find((m) => m.conceptId === 'deduction.investments'),
    ).toMatchObject({ manualAmountPaise: 99, savedFilterId: null })
  })

  it('accepts exactly ₹1,000 crore as a manual amount', async () => {
    expect(MAX_MANUAL_AMOUNT_PAISE).toBe(10_000_000_000 * 100)
    const saved = await saveTaxMapping({
      conceptId: 'deduction.investments',
      taxYear: '2026-27',
      manualAmountPaise: MAX_MANUAL_AMOUNT_PAISE,
    })
    expect(saved.manualAmountPaise).toBe(MAX_MANUAL_AMOUNT_PAISE)
  })

  it('keeps a cleared year cleared: older years never come back', async () => {
    await mapLastYear() // 2026-27
    expect((await rolloverTaxMappings(new Date(2027, 3, 1)))?.copied.length).toBe(3)
    for (const m of await loadTaxMappings('2027-28')) {
      await deleteTaxMapping(m.conceptId, '2027-28')
    }
    const result = await rolloverTaxMappings(new Date(2028, 3, 1))
    expect(result).toEqual({ taxYear: '2028-29', fromYear: null, copied: [], needsReview: [] })
    expect(await loadTaxMappings('2028-29')).toEqual([])
    expect(rows('SELECT rollover_year FROM tax_profile')).toEqual([{ rollover_year: '2028-29' }])
  })

  it('keeps last year for someone who upgraded after April and only mapped last year', async () => {
    // First boot on v29 in May 2027: nothing to copy, 2027-28 is never mapped.
    expect(await rolloverTaxMappings(new Date(2027, 4, 10))).toMatchObject({
      taxYear: '2027-28',
      fromYear: null,
      copied: [],
    })
    // Filing season: they set up FY 2026-27 only.
    await mapLastYear()
    const result = await rolloverTaxMappings(new Date(2028, 3, 1))
    expect(result).toMatchObject({ taxYear: '2028-29', fromYear: '2026-27' })
    expect((await loadTaxMappings('2028-29')).map((m) => m.conceptId)).toEqual([
      'deduction.investments',
      'deduction.retired',
      'exemption.hra-rent',
    ])
  })

  it('keeps a year cleared after mapping it by hand, too', async () => {
    await rolloverTaxMappings(new Date(2027, 4, 10)) // 2027-28, nothing copied
    await mapLastYear() // 2026-27
    await saveTaxMapping({ conceptId: 'income.salary', taxYear: '2027-28' })
    await deleteTaxMapping('income.salary', '2027-28')
    expect(await rolloverTaxMappings(new Date(2028, 3, 1))).toMatchObject({
      fromYear: null,
      copied: [],
    })
    expect(await loadTaxMappings('2028-29')).toEqual([])
  })

  it('is safe to call on every foreground: repeat runs change nothing', async () => {
    await mapLastYear()
    await rolloverTaxMappings(new Date(2027, 3, 1))
    const before = rows('SELECT * FROM tax_mappings ORDER BY tax_year, concept_id')
    for (let day = 1; day <= 5; day++) {
      expect(await rolloverTaxMappings(new Date(2027, 3, 1 + day))).toBeNull()
    }
    expect(rows('SELECT * FROM tax_mappings ORDER BY tax_year, concept_id')).toEqual(before)
  })

  it('catches up across a skipped year', async () => {
    await mapLastYear()
    sqlite.exec(`UPDATE tax_profile SET rollover_year = '2026-27'`)
    const result = await rolloverTaxMappings(new Date(2028, 4, 1))
    expect(result).toMatchObject({ taxYear: '2028-29', fromYear: '2026-27' })
    expect(await loadTaxMappings('2027-28')).toEqual([])
    expect((await loadTaxMappings('2028-29')).length).toBe(3)
  })
})
