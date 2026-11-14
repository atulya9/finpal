/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SCHEMA_SQL } from '../db/schema'
import { loadTransactions, loadTransactionsMatching } from '../db/transactions'
import { UNCATEGORIZED_ID, buildFilterSql, emptyFilter, matchesFilter, type Filter } from './index'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../db/client', () => ({ getDb: async () => state.db }))

let sqlite: DatabaseSync

function adapter(): SQLiteDatabase {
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
  return db as unknown as SQLiteDatabase
}

const now = new Date(2026, 7, 15, 14, 0, 0)

function at(year: number, month: number, day: number, hour = 12, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute).toISOString()
}

type Seed = {
  id: string
  at: string
  kind: string
  direction: 'debit' | 'credit'
  amount: number
  category?: string
  labels?: string[]
  account?: string
  counterparty?: string
  merchant?: string | null
  instrument?: string | null
  ignored?: boolean
  confirmed?: boolean
}

function seed(row: Seed) {
  sqlite
    .prepare(
      `INSERT INTO transactions (
        id, amount_paise, direction, kind, origin,
        received_at, created_at, updated_at,
        account_id, counterparty_account_id, category_id,
        merchant, instrument, confirmed_at, ignored_at
      ) VALUES (
        ?, ?, ?, ?, 'manual',
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?
      )`,
    )
    .run(
      row.id,
      row.amount,
      row.direction,
      row.kind,
      row.at,
      row.at,
      row.at,
      row.account ?? null,
      row.counterparty ?? null,
      row.category ?? null,
      row.merchant ?? null,
      row.instrument ?? null,
      row.confirmed === false ? null : row.at,
      row.ignored ? row.at : null,
    )
  for (const label of row.labels ?? []) {
    sqlite
      .prepare('INSERT INTO transaction_labels (transaction_id, label_id) VALUES (?, ?)')
      .run(row.id, label)
  }
}

const ALL = [
  'tx-food',
  'tx-fuel',
  'tx-salary',
  'tx-xfer',
  'tx-unkin',
  'tx-unkout',
  'tx-ignored',
  'tx-pending',
  'tx-both',
  'tx-old',
  'tx-newyear',
  'tx-march',
  'tx-end',
  'tx-aug13',
]

function except(ids: string[]): string[] {
  const drop = new Set(ids)
  return ALL.filter((id) => !drop.has(id))
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  state.db = adapter()
  const stamp = at(2026, 1, 1)
  for (const [id, name, type] of [
    ['acct-hdfc', 'HDFC', 'bank'],
    ['acct-cash', 'Cash', 'cash'],
    ['acct-icici', 'ICICI', 'bank'],
  ] as const) {
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, name, type, stamp, stamp)
  }
  for (const [id, name] of [
    ['cat-food', 'Food'],
    ['cat-food-lower', 'food'],
    ['cat-fuel', 'Fuel'],
    ['cat-dining', 'Dining'],
    ['cat-travel', 'Travel'],
    ['cat-groceries', 'Groceries'],
  ] as const) {
    sqlite
      .prepare(
        `INSERT INTO categories (id, name, kind, created_at, updated_at)
         VALUES (?, ?, 'spend', ?, ?)`,
      )
      .run(id, name, stamp, stamp)
  }
  for (const [id, name] of [
    ['lab-weekend', 'weekend'],
    ['lab-work', 'work'],
    ['lab-trip', 'trip'],
  ] as const) {
    sqlite
      .prepare(`INSERT INTO labels (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)`)
      .run(id, name, stamp, stamp)
  }

  seed({
    id: 'tx-food',
    at: at(2026, 8, 15),
    kind: 'spend',
    direction: 'debit',
    amount: 25000,
    category: 'cat-food',
    labels: ['lab-weekend'],
    account: 'acct-hdfc',
    merchant: 'Swiggy',
    instrument: 'upi',
  })
  seed({
    id: 'tx-fuel',
    at: at(2026, 8, 2),
    kind: 'spend',
    direction: 'debit',
    amount: 100000,
    category: 'cat-fuel',
    account: 'acct-cash',
    merchant: 'Indian Oil',
    instrument: 'cash',
  })
  seed({
    id: 'tx-salary',
    at: at(2026, 8, 1),
    kind: 'income',
    direction: 'credit',
    amount: 5000000,
    account: 'acct-hdfc',
    instrument: 'neft',
  })
  seed({
    id: 'tx-xfer',
    at: at(2026, 7, 20),
    kind: 'transfer',
    direction: 'debit',
    amount: 80000,
    account: 'acct-hdfc',
    counterparty: 'acct-icici',
    instrument: 'imps',
  })
  seed({
    id: 'tx-unkin',
    at: at(2026, 6, 15),
    kind: 'unknown',
    direction: 'credit',
    amount: 15000,
    account: 'acct-cash',
    merchant: 'Refund',
    instrument: 'upi',
  })
  seed({
    id: 'tx-unkout',
    at: at(2026, 9, 1),
    kind: 'unknown',
    direction: 'debit',
    amount: 9000,
    category: 'cat-food',
    account: 'acct-icici',
    merchant: 'POS STORE',
    instrument: 'card',
  })
  seed({
    id: 'tx-ignored',
    at: at(2026, 8, 10),
    kind: 'spend',
    direction: 'debit',
    amount: 4000,
    category: 'cat-food',
    labels: ['lab-weekend'],
    account: 'acct-hdfc',
    merchant: 'Swiggy',
    instrument: 'upi',
    ignored: true,
  })
  seed({
    id: 'tx-pending',
    at: at(2026, 8, 11),
    kind: 'spend',
    direction: 'debit',
    amount: 7000,
    category: 'cat-dining',
    labels: ['lab-work'],
    account: 'acct-cash',
    counterparty: 'acct-hdfc',
    merchant: 'Cafe',
    instrument: 'card',
    confirmed: false,
  })
  seed({
    id: 'tx-both',
    at: at(2026, 8, 16),
    kind: 'spend',
    direction: 'debit',
    amount: 50000,
    category: 'cat-dining',
    labels: ['lab-weekend', 'lab-work'],
    account: 'acct-icici',
    merchant: ' swiggy ',
    instrument: 'card',
  })
  seed({
    id: 'tx-old',
    at: at(2025, 12, 31, 23),
    kind: 'spend',
    direction: 'debit',
    amount: 100,
    category: 'cat-travel',
    labels: ['lab-trip'],
    account: 'acct-hdfc',
    merchant: 'IRCTC',
    instrument: 'upi',
  })
  seed({
    id: 'tx-newyear',
    at: at(2026, 1, 1, 0, 30),
    kind: 'income',
    direction: 'credit',
    amount: 0,
    account: 'acct-hdfc',
    merchant: 'Bonus',
    instrument: 'neft',
  })
  seed({
    id: 'tx-march',
    at: at(2026, 3, 15),
    kind: 'spend',
    direction: 'debit',
    amount: 999999,
    category: 'cat-food-lower',
    account: 'acct-cash',
    counterparty: 'acct-icici',
    instrument: 'other',
  })
  seed({
    id: 'tx-end',
    at: at(2026, 8, 12, 23, 30),
    kind: 'spend',
    direction: 'debit',
    amount: 3000,
    category: 'cat-groceries',
    account: 'acct-hdfc',
    merchant: 'BigBazaar',
    instrument: 'upi',
  })
  seed({
    id: 'tx-aug13',
    at: at(2026, 8, 13, 0, 0),
    kind: 'spend',
    direction: 'debit',
    amount: 1111,
    account: 'acct-cash',
    merchant: 'Boundary',
  })
})

afterEach(() => sqlite.close())

function ids(rows: { id: string }[]): string[] {
  return rows.map((row) => row.id).sort()
}

async function expectParity(filter: Filter, expected: string[], clock = now) {
  const loaded = await loadTransactionsMatching(filter, clock)
  const matched = (await loadTransactions()).filter((item) => matchesFilter(item, filter, clock))
  const want = [...expected].sort()
  expect(ids(loaded)).toEqual(want)
  expect(ids(matched)).toEqual(want)
  const { where, params } = buildFilterSql(filter, clock)
  for (const param of params) {
    expect(where).not.toContain(String(param))
  }
}

describe('filter SQL parity', () => {
  const august = [
    'tx-food',
    'tx-fuel',
    'tx-salary',
    'tx-ignored',
    'tx-pending',
    'tx-both',
    'tx-end',
    'tx-aug13',
  ]
  const year2026 = except(['tx-old'])

  const cases: { name: string; filter: Filter; expected: string[]; clock?: Date }[] = [
    { name: 'empty', filter: emptyFilter(), expected: ALL },
    { name: 'this month', filter: { version: 1, date: { preset: 'month' } }, expected: august },
    {
      name: 'last month',
      filter: { version: 1, date: { preset: 'lastMonth' } },
      expected: ['tx-xfer'],
    },
    { name: 'this year', filter: { version: 1, date: { preset: 'year' } }, expected: year2026 },
    {
      name: 'tax year 2026-27',
      filter: { version: 1, date: { preset: 'taxYear', year: '2026-27' } },
      expected: except(['tx-old', 'tx-newyear', 'tx-march']),
    },
    {
      name: 'tax year 2025-26',
      filter: { version: 1, date: { preset: 'taxYear', year: '2025-26' } },
      expected: ['tx-old', 'tx-newyear', 'tx-march'],
    },
    {
      name: 'tax year ignores the clock',
      filter: { version: 1, date: { preset: 'taxYear', year: '2025-26' } },
      clock: new Date(2031, 5, 1),
      expected: ['tx-old', 'tx-newyear', 'tx-march'],
    },
    {
      name: 'tax year with no rows',
      filter: { version: 1, date: { preset: 'taxYear', year: '2024-25' } },
      expected: [],
    },
    {
      name: 'custom inclusive',
      filter: { version: 1, date: { preset: 'custom', from: '2026-08-10', to: '2026-08-12' } },
      expected: ['tx-ignored', 'tx-pending', 'tx-end'],
    },
    {
      name: 'custom reversed',
      filter: { version: 1, date: { preset: 'custom', from: '2026-08-12', to: '2026-08-10' } },
      expected: ['tx-ignored', 'tx-pending', 'tx-end'],
    },
    {
      name: 'spend including unknown debit',
      filter: { version: 1, kinds: ['spend'] },
      expected: [
        'tx-food',
        'tx-fuel',
        'tx-unkout',
        'tx-ignored',
        'tx-pending',
        'tx-both',
        'tx-old',
        'tx-march',
        'tx-end',
        'tx-aug13',
      ],
    },
    {
      name: 'income including unknown credit',
      filter: { version: 1, kinds: ['income'] },
      expected: ['tx-salary', 'tx-unkin', 'tx-newyear'],
    },
    {
      name: 'income or transfer',
      filter: { version: 1, kinds: ['income', 'transfer'] },
      expected: ['tx-salary', 'tx-xfer', 'tx-unkin', 'tx-newyear'],
    },
    { name: 'transfer only', filter: { version: 1, kinds: ['transfer'] }, expected: ['tx-xfer'] },
    {
      // tx-pending is a spend with a leftover counterparty; only transfers match their other side.
      name: 'hdfc account, or either side of a transfer',
      filter: { version: 1, accountIds: ['acct-hdfc'] },
      expected: ['tx-food', 'tx-salary', 'tx-xfer', 'tx-ignored', 'tx-old', 'tx-newyear', 'tx-end'],
    },
    {
      // tx-march is a cash spend with a leftover ICICI counterparty, so it no longer matches.
      name: 'icici account, or either side of a transfer',
      filter: { version: 1, accountIds: ['acct-icici'] },
      expected: ['tx-xfer', 'tx-unkout', 'tx-both'],
    },
    {
      name: 'category id',
      filter: { version: 1, categoryIds: ['cat-food'] },
      expected: ['tx-food', 'tx-unkout', 'tx-ignored'],
    },
    {
      name: 'categories OR',
      filter: { version: 1, categoryIds: ['cat-food', 'cat-fuel'] },
      expected: ['tx-food', 'tx-fuel', 'tx-unkout', 'tx-ignored'],
    },
    {
      name: 'labels OR',
      filter: { version: 1, labelIds: ['lab-weekend', 'lab-trip'] },
      expected: ['tx-food', 'tx-ignored', 'tx-both', 'tx-old'],
    },
    {
      name: 'merchant is swiggy',
      filter: { version: 1, merchants: [{ op: 'is', value: 'swiggy' }] },
      expected: ['tx-food', 'tx-ignored', 'tx-both'],
    },
    {
      name: 'merchant contains oil',
      filter: { version: 1, merchants: [{ op: 'contains', value: 'OIL' }] },
      expected: ['tx-fuel'],
    },
    {
      name: 'merchant is or contains',
      filter: {
        version: 1,
        merchants: [
          { op: 'is', value: 'Bonus' },
          { op: 'contains', value: 'cafe' },
        ],
      },
      expected: ['tx-newyear', 'tx-pending'],
    },
    {
      name: 'merchant miss',
      filter: { version: 1, merchants: [{ op: 'contains', value: 'zzznone' }] },
      expected: [],
    },
    {
      name: 'amount equal',
      filter: { version: 1, amount: { isPaise: 50000 } },
      expected: ['tx-both'],
    },
    {
      name: 'amount min',
      filter: { version: 1, amount: { minPaise: 100000 } },
      expected: ['tx-fuel', 'tx-salary', 'tx-march'],
    },
    {
      name: 'amount max',
      filter: { version: 1, amount: { maxPaise: 100 } },
      expected: ['tx-old', 'tx-newyear'],
    },
    {
      name: 'amount greater and less',
      filter: { version: 1, amount: { greaterThanPaise: 25000, lessThanPaise: 80000 } },
      expected: ['tx-both'],
    },
    {
      name: 'amount impossible',
      filter: { version: 1, amount: { minPaise: 100, maxPaise: 50 } },
      expected: [],
    },
    {
      name: 'card',
      filter: { version: 1, instruments: ['card'] },
      expected: ['tx-unkout', 'tx-pending', 'tx-both'],
    },
    {
      name: 'upi or cash',
      filter: { version: 1, instruments: ['upi', 'cash'] },
      expected: ['tx-food', 'tx-fuel', 'tx-unkin', 'tx-ignored', 'tx-old', 'tx-end'],
    },
    {
      name: 'other instrument',
      filter: { version: 1, instruments: ['other'] },
      expected: ['tx-march'],
    },
    {
      name: 'active',
      filter: { version: 1, ignored: ['active'] },
      expected: except(['tx-ignored']),
    },
    {
      name: 'ignored',
      filter: { version: 1, ignored: ['ignored'] },
      expected: ['tx-ignored'],
    },
    {
      name: 'ignored both',
      filter: { version: 1, ignored: ['active', 'ignored'] },
      expected: ALL,
    },
    {
      name: 'pending review',
      filter: { version: 1, review: ['pending'] },
      expected: ['tx-pending'],
    },
    {
      name: 'confirmed',
      filter: { version: 1, review: ['confirmed'] },
      expected: except(['tx-pending']),
    },
    {
      name: 'review both',
      filter: { version: 1, review: ['confirmed', 'pending'] },
      expected: ALL,
    },
    {
      name: 'and across facets',
      filter: {
        version: 1,
        date: { preset: 'month' },
        kinds: ['spend'],
        categoryIds: ['cat-food'],
        ignored: ['active'],
        review: ['confirmed'],
      },
      expected: ['tx-food'],
    },
    {
      name: 'january month',
      filter: { version: 1, date: { preset: 'month' } },
      clock: new Date(2026, 0, 1, 0, 30),
      expected: ['tx-newyear'],
    },
    {
      name: 'january last month',
      filter: { version: 1, date: { preset: 'lastMonth' } },
      clock: new Date(2026, 0, 1, 0, 30),
      expected: ['tx-old'],
    },
    {
      name: 'january year',
      filter: { version: 1, date: { preset: 'year' } },
      clock: new Date(2026, 0, 1, 0, 30),
      expected: year2026,
    },
    {
      name: 'december month',
      filter: { version: 1, date: { preset: 'month' } },
      clock: new Date(2025, 11, 31, 23),
      expected: ['tx-old'],
    },
    {
      name: 'december last month',
      filter: { version: 1, date: { preset: 'lastMonth' } },
      clock: new Date(2025, 11, 31, 23),
      expected: [],
    },
    {
      name: 'december year',
      filter: { version: 1, date: { preset: 'year' } },
      clock: new Date(2025, 11, 31, 23),
      expected: ['tx-old'],
    },
  ]

  it('agrees with the in-memory evaluator for each filter', async () => {
    expect(cases.length).toBeGreaterThanOrEqual(15)
    const rows = await loadTransactions()
    expect(rows).toHaveLength(ALL.length)
    expect(rows.find((row) => row.id === 'tx-food')?.instrument).toBe('upi')
    expect(rows.find((row) => row.id === 'tx-food')?.categoryId).toBe('cat-food')
    expect(rows.find((row) => row.id === 'tx-food')?.labelIds).toEqual(['lab-weekend'])
    expect(rows.find((row) => row.id === 'tx-both')?.labels).toEqual(['weekend', 'work'])
    expect(rows.find((row) => row.id === 'tx-both')?.labelIds).toEqual(['lab-weekend', 'lab-work'])
    expect(rows.find((row) => row.id === 'tx-salary')?.categoryId).toBeNull()
    expect(rows.find((row) => row.id === 'tx-salary')?.labelIds).toEqual([])
    expect(rows.find((row) => row.id === 'tx-aug13')?.instrument).toBeNull()
    expect(rows.find((row) => row.id === 'tx-march')?.category).toBe('food')
    expect(rows.find((row) => row.id === 'tx-march')?.categoryId).toBe('cat-food-lower')
    for (const item of cases) {
      await expectParity(item.filter, item.expected, item.clock ?? now)
    }
  })

  it('still matches a category after it is renamed', async () => {
    sqlite.prepare('UPDATE categories SET name = ? WHERE id = ?').run('Meals', 'cat-food')
    const filter: Filter = { version: 1, categoryIds: ['cat-food'] }
    await expectParity(filter, ['tx-food', 'tx-unkout', 'tx-ignored'])
    const food = (await loadTransactions()).find((row) => row.id === 'tx-food')
    expect(food?.category).toBe('Meals')
    expect(food?.categoryId).toBe('cat-food')
  })

  it('matches rows with no category, alone or beside a category', async () => {
    const all = await loadTransactions()
    const ids = (filter: Filter) =>
      all.filter((row) => matchesFilter(row, filter, now)).map((row) => row.id)
    const none: Filter = { version: 1, categoryIds: [UNCATEGORIZED_ID] }
    const mixed: Filter = { version: 1, categoryIds: ['cat-food', UNCATEGORIZED_ID] }
    expect(ids(none).length).toBeGreaterThan(0)
    expect(all.filter((row) => ids(none).includes(row.id)).every((row) => !row.categoryId)).toBe(
      true,
    )
    expect(ids(mixed)).toEqual(expect.arrayContaining(['tx-food', ...ids(none)]))
    await expectParity(none, ids(none))
    await expectParity(mixed, ids(mixed))
    expect(buildFilterSql(mixed, now).params).not.toContain(UNCATEGORIZED_ID)
  })

  it('binds values and uses the requested alias', () => {
    expect(buildFilterSql(emptyFilter(), now)).toEqual({ where: '1 = 1', params: [] })
    const built = buildFilterSql(
      { version: 1, accountIds: ['acct-hdfc'], kinds: ['spend'] },
      now,
      'row',
    )
    expect(built.where).toContain('row.account_id')
    expect(built.where).toContain('row.counterparty_account_id')
    expect(built.where).toContain('row.kind')
    expect(built.where).not.toContain('t.kind')
    expect(built.params).toEqual([
      'spend',
      'income',
      'transfer',
      'credit',
      'income',
      'spend',
      'spend',
      'acct-hdfc',
      'transfer',
      'acct-hdfc',
    ])
    expect(built.where).not.toContain('acct-hdfc')
    expect(built.where).not.toContain('spend')
  })

  it('rejects an unsafe alias and skips blank merchant values', () => {
    expect(() => buildFilterSql(emptyFilter(), now, 't; DROP TABLE x')).toThrow()
    expect(
      buildFilterSql({ version: 1, merchants: [{ op: 'contains', value: '  ' }] }, now),
    ).toEqual({ where: '1 = 1', params: [] })
  })
})
