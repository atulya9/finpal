/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BASELINE_SCHEMA_VERSION, SCHEMA_VERSION } from './schema'
import { MIGRATIONS, migrate } from './client'

vi.mock('expo-sqlite', () => ({ openDatabaseAsync: vi.fn() }))

// Build version v from an empty database: the baseline fast path, then the first
// `v - BASELINE_SCHEMA_VERSION` steps. Adding a migration only needs a seed for
// that version in `seeds` — this loop runs it and checks those rows survive.
const seeds: Partial<Record<number, (db: SQLiteDatabase) => Promise<void>>> = {
  20: seedV20,
  21: seedV21,
  22: seedV22,
  23: seedV23,
  24: seedV24,
  25: seedV25,
  26: seedV26,
  27: seedV27,
  28: seedV28,
  29: seedV29,
  30: seedV30,
  31: seedV31,
  32: seedV32,
}

type Row = Record<string, unknown>
type TableSnapshot = { name: string; rows: Row[] }

let directory: string
let databases: DatabaseSync[]

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'finpal-upgrade-'))
  databases = []
})
afterEach(() => {
  for (const sqlite of databases) if (sqlite.isOpen) sqlite.close()
  rmSync(directory, { recursive: true, force: true })
})

function openDatabase(): SQLiteDatabase {
  const sqlite = new DatabaseSync(join(directory, `ledger-${databases.length}.db`))
  sqlite.exec('PRAGMA foreign_keys = ON')
  databases.push(sqlite)
  const db = {
    execAsync: async (sql: string) => {
      sqlite.exec(sql)
    },
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) => {
      sqlite.prepare(sql).run(...params)
    },
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN')
      try {
        await task()
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
    closeAsync: async () => {
      sqlite.close()
    },
  }
  return db as unknown as SQLiteDatabase
}

async function userVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  return row?.user_version ?? -1
}

async function snapshot(db: SQLiteDatabase): Promise<TableSnapshot[]> {
  const tables = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name != 'sqlite_sequence' ORDER BY name",
  )
  const result: TableSnapshot[] = []
  for (const { name } of tables) {
    const rows = await db.getAllAsync<Row>(
      `SELECT * FROM "${name.replaceAll('"', '""')}" ORDER BY rowid`,
    )
    result.push({ name, rows })
  }
  return result
}

function project(rows: Row[], columns: string[]): Row[] {
  return rows.map((row) => Object.fromEntries(columns.map((column) => [column, row[column]])))
}

async function seedV20(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      INSERT INTO categories (id, name, emoji, kind, created_at, updated_at) VALUES
        ('cat:salary', 'वेतन', NULL, 'income', '2026-10-01', '2026-10-19');
      INSERT INTO accounts (id, name, type, institution, last4, emoji, created_at, updated_at) VALUES
        ('acct:bank', 'बैंक', 'bank', 'My bank', '1234', '🏦', '2026-10-01', '2026-10-19');
      INSERT INTO labels (id, name, created_at, updated_at) VALUES
        ('label:family', 'परिवार', '2026-10-01', '2026-10-19'),
        ('label:trip', '旅 🧳', '2026-10-01', '2026-10-19');
      INSERT INTO transactions (
        id, amount_paise, direction, kind, origin, origin_ref, received_at, created_at, updated_at,
        account_id, counterparty_account_id, category_id, merchant, note, instrument,
        balance_after_paise, confirmed_at, ignored_at
      ) VALUES
        ('tx:food', 12345, 'debit', 'spend', 'sms', 'sms:1',
          '2026-10-19T12:00:00.000Z', '2026-10-19', '2026-10-19',
          'acct:bank', NULL, 'cat:food', 'Café नमस्ते', 'Lunch with family', 'upi', 500000, '2026-10-19', NULL),
        ('tx:income', 5000000, 'credit', 'income', 'sms', 'sms:2',
          '2026-10-19T12:00:00.000Z', '2026-10-19', '2026-10-19',
          'acct:bank', NULL, 'cat:salary', NULL, NULL, 'neft', 5500000, NULL, NULL),
        ('tx:transfer', 50000, 'debit', 'transfer', 'manual', NULL,
          '2026-10-19T12:00:00.000Z', '2026-10-19', '2026-10-19',
          'acct:bank', 'acct:cash', NULL, NULL, 'ATM to cash', 'cash', NULL, NULL, NULL);
      INSERT INTO transaction_labels (transaction_id, label_id) VALUES
        ('tx:food', 'label:family'), ('tx:food', 'label:trip'), ('tx:transfer', 'label:trip');
      INSERT INTO budgets (
        id, category_id, amount_paise, starts_at, ends_at, repeats, every, active_from,
        until_at, color, display_order, created_at, updated_at
      ) VALUES
        ('budget:food', 'cat:food', 500000, '2026-10-01', '2026-10-31', 1, 'month',
          '2026-10-01', NULL, '#0369a1', 1, '2026-10-01', '2026-10-19'),
        ('budget:all', NULL, 900000, '2026-10-01', '2026-12-31', 0, 'span',
          NULL, NULL, '#7c3aed', NULL, '2026-10-01', '2026-10-19');
      INSERT INTO budget_labels (budget_id, label_id) VALUES ('budget:food', 'label:family');
      INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at) VALUES
        ('rule:1', 0, '{"sender":"VM-BANK"}', '{"note":"बैंक"}', '2026-10-01', '2026-10-19');
      INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome, parsed_json, parser_version) VALUES
        ('sms:1', 'VM-BANK', 'debited at Café नमस्ते', 1792411200000, 'inbox', 'parsed', '{"amount":12345}', 20),
        ('sms:2', 'VM-BANK', 'salary credited', 1792411201000, 'inbox', 'parsed', NULL, 20),
        ('sms:reversal', 'VM-BANK', 'reversed', 1792411202000, 'inbox', 'reversal', NULL, 20);
      INSERT INTO sms_messages (message_id, transaction_id) VALUES
        ('sms:1', 'tx:food'),
        ('sms:2', 'tx:income');
      INSERT INTO sms_reversal_links (event_id, transaction_id, amount_paise, original_amount_paise)
        VALUES ('sms:reversal', 'tx:food', 100, 12445);
      INSERT INTO merchant_category_mappings (category_key, category_id) VALUES ('food', 'cat:food');
      INSERT INTO merchant_preference_revisions (
        merchant_key, direction, applies_from, display_name, category_id, kind, ignored, created_at
      ) VALUES ('cafe-namaste', 'debit', 1792411200000, 'Café नमस्ते', 'cat:food', 'spend', 0, '2026-10-19');
      INSERT INTO merchant_preference_revision_labels (revision_id, label_id)
        VALUES (last_insert_rowid(), 'label:family');
      INSERT INTO sms_enrichments (
        message_id, merchant_key, result_json, applied_note, applied_category_id, base_kind, updated_at
      ) VALUES ('sms:1', 'cafe-namaste', '{"merchant":"Café नमस्ते"}', 'Lunch', 'cat:food', 'spend', '2026-10-19');
    `)
  })
}

async function seedV21(db: SQLiteDatabase): Promise<void> {
  await seedV20(db)
  const food = {
    version: 1,
    kinds: ['spend'],
    ignored: ['active'],
    review: ['confirmed'],
    categoryIds: ['cat:food'],
    labelIds: ['label:family'],
  }
  const overall = {
    version: 1,
    kinds: ['spend'],
    ignored: ['active'],
    review: ['confirmed'],
  }
  await db.runAsync(
    'UPDATE budgets SET filter_json = ? WHERE id = ?',
    JSON.stringify(food),
    'budget:food',
  )
  await db.runAsync(
    'UPDATE budgets SET filter_json = ? WHERE id = ?',
    JSON.stringify(overall),
    'budget:all',
  )
  await db.runAsync(
    `INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at)
     VALUES (?, ?, ?, 0, '2026-10-01', '2026-10-19')`,
    'filter:food',
    'खाना',
    JSON.stringify({ version: 1, kinds: ['spend'], categoryIds: ['cat:food'] }),
  )
}

async function seedV22(db: SQLiteDatabase): Promise<void> {
  await seedV21(db)
  await db.execAsync('UPDATE budgets SET pin_order = display_order')
}

async function seedV23(db: SQLiteDatabase): Promise<void> {
  await seedV22(db)
  await db.execAsync(
    "UPDATE budgets SET name = 'Needs' WHERE rowid = (SELECT MIN(rowid) FROM budgets)",
  )
}

async function seedV24(db: SQLiteDatabase): Promise<void> {
  await seedV23(db)
  await db.execAsync(
    `UPDATE merchant_preference_revisions SET fields_json = '["category"]'
     WHERE rowid = (SELECT MIN(rowid) FROM merchant_preference_revisions)`,
  )
}

async function seedV25(db: SQLiteDatabase): Promise<void> {
  await seedV24(db)
  await db.execAsync(
    `UPDATE sms_rules SET applies_from = 1792411200000
     WHERE rowid = (SELECT MIN(rowid) FROM sms_rules)`,
  )
}

async function seedV26(db: SQLiteDatabase): Promise<void> {
  await seedV25(db)
  await db.execAsync(
    `UPDATE sms_rules SET applies_until = 1792414800000
     WHERE rowid = (SELECT MIN(rowid) FROM sms_rules)`,
  )
}

async function seedV27(db: SQLiteDatabase): Promise<void> {
  await seedV26(db)
  await db.execAsync(
    `UPDATE sms_events SET deleted_at = '2026-10-20T00:00:00.000Z' WHERE message_id = 'sms:reversal'`,
  )
}

async function seedV28(db: SQLiteDatabase): Promise<void> {
  await seedV27(db)
}

async function seedV29(db: SQLiteDatabase): Promise<void> {
  await seedV28(db)
  await db.execAsync(`
    INSERT INTO tax_mappings
      (concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at)
    VALUES
      ('deduction.investments', '2026-27', 'filter:food', 2160000, 'EPF वेतन से', '2026-10-19'),
      ('deduction.donations', '2026-27', NULL, 500000, NULL, '2026-10-19');
    UPDATE tax_profile SET age_band = '60to80', parents_age_band = 'over60', metro = 1,
      regime_intent = 'old', rollover_year = '2026-27', updated_at = '2026-10-19';
  `)
}

async function seedV30(db: SQLiteDatabase): Promise<void> {
  await seedV29(db)
  await db.execAsync(`
    INSERT INTO recurring_series
      (id, name, merchant_key, direction, kind, account_id, category_id, cadence, every,
       starts_on, amount_mode, amount_paise, remind_days_json, created_at, updated_at)
    VALUES
      ('rec:rent', 'किराया', NULL, 'debit', 'spend', 'acct:cash', 'cat:bills', 'month', 1,
       '2026-01-05', 'fixed', 2500000, '[2,0]', '2026-10-19', '2026-10-19');
    INSERT INTO recurring_marks (series_id, due_on, status, created_at)
      VALUES ('rec:rent', '2026-10-05', 'paid', '2026-10-19');
    INSERT INTO recurring_links (series_id, ref, linked, created_at)
      VALUES ('rec:rent', 'sms:reversal', 0, '2026-10-19');
  `)
}

async function seedV31(db: SQLiteDatabase): Promise<void> {
  await seedV30(db)
  await db.execAsync(`
    UPDATE accounts
    SET opening_balance_paise = -125050, opening_balance_at = '2026-10-01T00:00:00.000Z',
        credit_limit_paise = 20000000
    WHERE id = 'acct:cash';
  `)
}

async function seedV32(db: SQLiteDatabase): Promise<void> {
  await seedV31(db)
  await db.execAsync(`
    INSERT INTO activity_cards
      (id, type, position, pinned, saved_filter_id, period, options_json, created_at, updated_at)
    VALUES
      ('card:budgets', 'budgets', 0, 1, 'filter:food', 'year', '{"top":3}', '2026-11-14', '2026-11-14');
  `)
}

it('drops the balance an SMS transfer may have taken from its credit text (v31)', async () => {
  const db = openDatabase()
  await migrate(db, {}, [])
  await migrate(db, {}, MIGRATIONS.slice(0, 30 - BASELINE_SCHEMA_VERSION))
  await seedV30(db)
  await db.execAsync(`
    INSERT INTO transactions (
      id, amount_paise, direction, kind, origin, origin_ref, received_at, created_at, updated_at,
      account_id, counterparty_account_id, balance_after_paise
    ) VALUES ('tx:sms-transfer', 100, 'debit', 'transfer', 'sms', 'sms:t',
      '2026-10-20T00:00:00.000Z', '2026-10-20', '2026-10-20', 'acct:bank', 'acct:cash', 777);
  `)
  await migrate(db)
  const rows = await db.getAllAsync<{ id: string; balance_after_paise: number | null }>(
    `SELECT id, balance_after_paise FROM transactions
     WHERE id IN ('tx:sms-transfer', 'tx:food') ORDER BY id`,
  )
  expect(rows).toEqual([
    { id: 'tx:food', balance_after_paise: 500000 },
    { id: 'tx:sms-transfer', balance_after_paise: null },
  ])
})

for (let version = BASELINE_SCHEMA_VERSION; version <= SCHEMA_VERSION; version += 1) {
  it(`keeps a seeded v${version} ledger intact when upgrading to v${SCHEMA_VERSION}`, async () => {
    const seed = seeds[version]
    if (!seed) throw new Error(`Add a seed for schema v${version}`)
    const db = openDatabase()
    await migrate(db, {}, [])
    const pending = MIGRATIONS.slice(0, version - BASELINE_SCHEMA_VERSION)
    if (pending.length > 0) await migrate(db, {}, pending)
    expect(await userVersion(db)).toBe(version)

    await seed(db)
    const before = await snapshot(db)
    const seeded = before.filter((table) => table.rows.length > 0).map((table) => table.name)
    expect(seeded).toEqual(
      expect.arrayContaining([
        'accounts',
        'categories',
        'labels',
        'transactions',
        'transaction_labels',
        'sms_events',
        'sms_messages',
        'sms_enrichments',
        'sms_reversal_links',
        'budgets',
        'budget_labels',
        'merchant_preference_revisions',
        'merchant_preference_revision_labels',
        'sms_rules',
        'merchant_category_mappings',
        ...(version >= 21 ? ['saved_filters'] : []),
        ...(version >= 29 ? ['tax_mappings', 'tax_profile'] : []),
        ...(version >= 30 ? ['recurring_series', 'recurring_marks', 'recurring_links'] : []),
        ...(version >= 32 ? ['activity_cards'] : []),
      ]),
    )

    await migrate(db)
    const after = await snapshot(db)
    for (const table of before) {
      const found = after.find((entry) => entry.name === table.name)
      expect(found, table.name).toBeDefined()
      const columns = table.rows[0] ? Object.keys(table.rows[0]) : []
      expect(project(found!.rows, columns), table.name).toEqual(project(table.rows, columns))
    }
    expect(await db.getFirstAsync('PRAGMA integrity_check')).toEqual({ integrity_check: 'ok' })
    expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([])
    expect(await userVersion(db)).toBe(SCHEMA_VERSION)
  })
}

it('upgrades a fresh database through every migration', async () => {
  const db = openDatabase()
  await migrate(db)
  expect(await userVersion(db)).toBe(SCHEMA_VERSION)
  expect(
    await db.getAllAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'saved_filters'",
    ),
  ).toEqual([{ name: 'saved_filters' }])
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(budgets)')
  expect(columns.map((column) => column.name)).toContain('filter_json')
  expect(columns.map((column) => column.name)).toContain('pin_order')
  expect(columns.map((column) => column.name)).toContain('name')
  const accountColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(accounts)')
  expect(accountColumns.map((column) => column.name)).toEqual(
    expect.arrayContaining(['opening_balance_paise', 'opening_balance_at', 'credit_limit_paise']),
  )
  const ruleColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sms_rules)')
  expect(ruleColumns.map((column) => column.name)).toContain('applies_from')
  expect(ruleColumns.map((column) => column.name)).toContain('applies_until')
  expect(
    await db.getAllAsync(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'budgets_display_order'",
    ),
  ).toEqual([])
  expect(
    await db.getAllAsync(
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
  expect(await db.getAllAsync('SELECT * FROM tax_mappings')).toEqual([])
  expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([])
})

it('adds tax tables to a v28 ledger and keeps the saved-filter link working', async () => {
  const db = openDatabase()
  await migrate(db, {}, [])
  await migrate(db, {}, MIGRATIONS.slice(0, 28 - BASELINE_SCHEMA_VERSION))
  await seedV28(db)
  await migrate(db, {}, MIGRATIONS.slice(0, 29 - BASELINE_SCHEMA_VERSION))
  expect(await userVersion(db)).toBe(29)
  await db.execAsync('PRAGMA foreign_keys = ON')
  await db.runAsync(
    `INSERT INTO tax_mappings (concept_id, tax_year, saved_filter_id, updated_at)
     VALUES ('deduction.investments', '2026-27', 'filter:food', '2026-11-08')`,
  )
  await db.runAsync("DELETE FROM saved_filters WHERE id = 'filter:food'")
  expect(await db.getAllAsync('SELECT concept_id, saved_filter_id FROM tax_mappings')).toEqual([
    { concept_id: 'deduction.investments', saved_filter_id: null },
  ])
  expect(await db.getAllAsync('SELECT COUNT(*) AS n FROM tax_profile')).toEqual([{ n: 1 }])
})

it('backfills v20 budget scopes into filter_json', async () => {
  const db = openDatabase()
  await migrate(db, {}, [])
  expect(await userVersion(db)).toBe(BASELINE_SCHEMA_VERSION)
  await db.execAsync(`
    INSERT INTO labels (id, name, sort_order, created_at, updated_at) VALUES
      ('lab:gamma', 'gamma', 0, '2026-10-01', '2026-10-01'),
      ('lab:alpha', 'alpha', 1, '2026-10-01', '2026-10-01'),
      ('lab:beta', 'beta', 2, '2026-10-01', '2026-10-01');
    INSERT INTO budgets (
      id, category_id, amount_paise, starts_at, ends_at, repeats, every, color, created_at, updated_at
    ) VALUES
      ('b:cat', 'cat:food', 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', '2026-10-01', '2026-10-01'),
      ('b:lab', NULL, 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', '2026-10-02', '2026-10-02'),
      ('b:both', 'cat:travel', 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', '2026-10-03', '2026-10-03'),
      ('b:all', NULL, 1, '2026-10-01', '2026-12-31', 0, 'span', '#7c3aed', '2026-10-04', '2026-10-04');
    INSERT INTO budget_labels (budget_id, label_id) VALUES
      ('b:lab', 'lab:beta'),
      ('b:lab', 'lab:alpha'),
      ('b:lab', 'lab:gamma'),
      ('b:both', 'lab:alpha'),
      ('b:both', 'lab:gamma');
  `)
  const legacyLabels = await db.getAllAsync(
    'SELECT budget_id, label_id FROM budget_labels ORDER BY budget_id, label_id',
  )
  await migrate(db)
  expect(await userVersion(db)).toBe(SCHEMA_VERSION)

  const rows = await db.getAllAsync<{
    id: string
    category_id: string | null
    filter_json: string
  }>('SELECT id, category_id, filter_json FROM budgets ORDER BY id')
  const filters = Object.fromEntries(rows.map((row) => [row.id, JSON.parse(row.filter_json)]))
  const base = { version: 1, kinds: ['spend'], ignored: ['active'], review: ['confirmed'] }
  expect(filters['b:all']).toEqual(base)
  expect(filters['b:cat']).toEqual({ ...base, categoryIds: ['cat:food'] })
  expect(filters['b:lab']).toEqual({ ...base, labelIds: ['lab:gamma', 'lab:alpha', 'lab:beta'] })
  expect(filters['b:both']).toEqual({
    ...base,
    categoryIds: ['cat:travel'],
    labelIds: ['lab:gamma', 'lab:alpha'],
  })
  expect(rows.map((row) => [row.id, row.category_id])).toEqual([
    ['b:all', null],
    ['b:both', 'cat:travel'],
    ['b:cat', 'cat:food'],
    ['b:lab', null],
  ])
  expect(
    await db.getAllAsync(
      'SELECT budget_id, label_id FROM budget_labels ORDER BY budget_id, label_id',
    ),
  ).toEqual(legacyLabels)
  expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([])
})

it('copies v21 display_order 1, 2, 3, and NULL into pin_order', async () => {
  const db = openDatabase()
  await migrate(db, {}, MIGRATIONS.slice(0, 1))
  expect(await userVersion(db)).toBe(21)
  await db.execAsync(`
    INSERT INTO budgets (
      id, amount_paise, starts_at, ends_at, repeats, every, color, display_order, created_at, updated_at
    ) VALUES
      ('b:1', 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', 1, '2026-10-01', '2026-10-01'),
      ('b:2', 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', 2, '2026-10-02', '2026-10-02'),
      ('b:3', 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', 3, '2026-10-03', '2026-10-03'),
      ('b:none', 1, '2026-10-01', '2026-10-31', 1, 'month', '#7c3aed', NULL, '2026-10-04', '2026-10-04');
  `)
  await migrate(db)
  expect(await userVersion(db)).toBe(SCHEMA_VERSION)
  expect(
    await db.getAllAsync('SELECT id, display_order, pin_order, name FROM budgets ORDER BY id'),
  ).toEqual([
    { id: 'b:1', display_order: 1, pin_order: 1, name: null },
    { id: 'b:2', display_order: 2, pin_order: 2, name: null },
    { id: 'b:3', display_order: 3, pin_order: 3, name: null },
    { id: 'b:none', display_order: null, pin_order: null, name: null },
  ])
  expect(
    await db.getAllAsync(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'budgets_display_order'",
    ),
  ).toEqual([])
  expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([])
})
