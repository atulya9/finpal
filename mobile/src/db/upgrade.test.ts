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
// `v - BASELINE_SCHEMA_VERSION` steps. Adding migration 21 only needs a seed for
// 21 in `seeds` — this loop runs it and checks those rows survive the upgrade.
const seeds: Partial<Record<number, (db: SQLiteDatabase) => Promise<void>>> = {
  20: seedV20,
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
    execAsync: async (sql: string) => { sqlite.exec(sql) },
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
    closeAsync: async () => { sqlite.close() },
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
    const rows = await db.getAllAsync<Row>(`SELECT * FROM "${name.replaceAll('"', '""')}" ORDER BY rowid`)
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
    expect(seeded).toEqual(expect.arrayContaining([
      'accounts', 'categories', 'labels', 'transactions', 'transaction_labels',
      'sms_events', 'sms_messages', 'sms_enrichments', 'sms_reversal_links',
      'budgets', 'budget_labels', 'merchant_preference_revisions', 'merchant_preference_revision_labels',
      'sms_rules', 'merchant_category_mappings',
    ]))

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
