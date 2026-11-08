/// <reference types="node" />
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { CURRENT_SCHEMA_SQL, SCHEMA_VERSION } from '../db/schema'
import { createBackup, openBackup } from './index'

function snapshot(db: DatabaseSync) {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[]
  return {
    userVersion: db.prepare('PRAGMA user_version').get()!.user_version,
    tables: tables.map(({ name }) => {
      const rows = db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}" ORDER BY rowid`)
      // Include SQLite's full integer range, without a lossy conversion to JS numbers.
      rows.setReadBigInts(true)
      return { name, rows: rows.all() }
    }),
  }
}

function seed(db: DatabaseSync) {
  db.exec(`
    INSERT INTO categories (id, name, emoji, kind, created_at, updated_at) VALUES
      ('cat:food', 'खाना & café', '🍛', 'spend', '2026-10-01', '2026-10-19'),
      ('cat:salary', 'वेतन', NULL, 'income', '2026-10-01', '2026-10-19');
    INSERT INTO accounts (id, name, type, institution, last4, emoji, created_at, updated_at) VALUES
      ('acct:bank', 'बैंक', 'bank', 'My bank', '1234', '🏦', '2026-10-01', '2026-10-19'),
      ('acct:cash', 'Cash ₹', 'cash', NULL, NULL, NULL, '2026-10-01', '2026-10-19');
    INSERT INTO labels (id, name, created_at, updated_at) VALUES
      ('label:family', 'परिवार', '2026-10-01', '2026-10-19'),
      ('label:trip', '旅 🧳', '2026-10-01', '2026-10-19');
  `)
  const transaction = db.prepare(`
    INSERT INTO transactions (
      id, amount_paise, direction, kind, origin, origin_ref, received_at, created_at, updated_at,
      account_id, counterparty_account_id, category_id, merchant, note, instrument,
      balance_after_paise, confirmed_at, ignored_at
    ) VALUES (?, ?, ?, ?, ?, ?, '2026-10-19T12:00:00.000Z', '2026-10-19', '2026-10-19',
      ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  transaction.run(
    'tx:food',
    12345,
    'debit',
    'spend',
    'sms',
    'sms:1',
    'acct:bank',
    null,
    'cat:food',
    'Café नमस्ते',
    'Lunch 🥗\nwith family',
    'upi',
    9876543210123,
    '2026-10-19',
    null,
  )
  transaction.run(
    'tx:income',
    9_007_199_254_740_993n,
    'credit',
    'income',
    'sms',
    'sms:2',
    'acct:bank',
    null,
    'cat:salary',
    null,
    null,
    'neft',
    9_000_000_000_000_000_000n,
    null,
    '2026-10-19',
  )
  transaction.run(
    'tx:transfer',
    50000,
    'debit',
    'transfer',
    'manual',
    null,
    'acct:bank',
    'acct:cash',
    null,
    null,
    'ATM → cash',
    'cash',
    null,
    null,
    null,
  )
  db.exec(`
    INSERT INTO transaction_labels (transaction_id, label_id) VALUES
      ('tx:food', 'label:family'), ('tx:food', 'label:trip'), ('tx:transfer', 'label:trip');
    INSERT INTO budgets (
      id, category_id, amount_paise, starts_at, ends_at, repeats, every, active_from,
      until_at, color, display_order, created_at, updated_at
    ) VALUES
      ('budget:food', 'cat:food', 500000, '2026-10-01', '2026-10-31', 1, 'month',
        '2026-10-01', NULL, '#0369a1', 1, '2026-10-01', '2026-10-19'),
      ('budget:all', NULL, 9876543210123, '2026-10-01', '2026-12-31', 0, 'span',
        NULL, NULL, '#7c3aed', NULL, '2026-10-01', '2026-10-19');
    INSERT INTO budget_labels (budget_id, label_id) VALUES ('budget:food', 'label:family');
    INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at) VALUES
      ('rule:1', 0, '{"sender":"VM-BANK"}', '{"note":"बैंक"}', '2026-10-01', '2026-10-19');
    INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome, parsed_json, parser_version) VALUES
      ('sms:1', 'VM-BANK', '₹123.45 debited at Café नमस्ते 🧾', 1792411200000, 'inbox', 'parsed', '{"amount":12345}', 19),
      ('sms:2', 'VM-BANK', 'वेतन credited to XX1234', 1792411201000, 'inbox', 'parsed', NULL, 19),
      ('sms:reversal', 'VM-BANK', '₹1.00 reversed', 1792411202000, 'inbox', 'reversal', NULL, 19);
    INSERT INTO sms_messages (message_id, transaction_id) VALUES
      ('sms:1', 'tx:food'),
      ('sms:2', 'tx:income');
    INSERT INTO sms_reversal_links (event_id, transaction_id, amount_paise, original_amount_paise)
      VALUES ('sms:reversal', 'tx:food', 100, 12445);
    INSERT INTO merchant_category_mappings (category_key, category_id) VALUES ('food', 'cat:food');
    INSERT INTO merchant_preference_revisions (
      merchant_key, direction, applies_from, display_name, category_id, kind, ignored, created_at
    ) VALUES ('cafe-namaste', 'debit', 1792411200000, 'Café नमस्ते', 'cat:food', 'spend', 0, '2026-10-19');
    INSERT INTO merchant_preference_revision_labels (revision_id, label_id) VALUES (1, 'label:family');
    INSERT INTO sms_enrichments (message_id, merchant_key, result_json, applied_note, base_kind, updated_at)
      VALUES ('sms:1', 'cafe-namaste', '{"merchant":"Café नमस्ते"}', 'Lunch 🥗', 'spend', '2026-10-19');    INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at) VALUES
      ('filter:80c', '80C ✓', '{"version":1,"labelIds":["label:family"]}', 0, '2026-10-01', '2026-10-19');
    INSERT INTO tax_mappings
      (concept_id, tax_year, saved_filter_id, manual_amount_paise, manual_note, updated_at)
    VALUES
      ('deduction.investments', '2026-27', 'filter:80c', 2160000, 'EPF वेतन से 🏦', '2026-10-19'),
      ('deduction.retired', '2026-27', NULL, 999999999999, NULL, '2026-10-19'),
      ('exemption.hra-rent', '2027-28', NULL, 0, NULL, '2026-10-19');
    UPDATE tax_profile SET age_band = 'over80', parents_age_band = 'under60', metro = 0,
      regime_intent = 'new', rollover_year = '2026-27', updated_at = '2026-10-19';
    INSERT INTO recurring_series
      (id, name, direction, kind, cadence, starts_on, amount_mode, amount_paise, created_at, updated_at)
    VALUES ('rec:netflix', 'Netflix 🎬', 'debit', 'spend', 'month', '2026-07-08', 'fixed', 64900,
      '2026-10-19', '2026-10-19');
    INSERT INTO recurring_marks (series_id, due_on, status, created_at)
      VALUES ('rec:netflix', '2026-10-08', 'skipped', '2026-10-19');
  `)
}

it.each([
  { mode: 'unencrypted', passphrase: undefined },
  { mode: 'encrypted', passphrase: 'a private ledger passphrase' },
])(
  'exports, wipes, and imports an identical SQLite ledger and settings ($mode)',
  async ({ passphrase }) => {
    const directory = mkdtempSync(join(tmpdir(), 'finpal-backup-'))
    const sourcePath = join(directory, 'original.db')
    const restoredPath = join(directory, 'restored.db')
    let source: DatabaseSync | undefined
    let restored: DatabaseSync | undefined
    try {
      source = new DatabaseSync(sourcePath)
      source.exec(CURRENT_SCHEMA_SQL)
      source.exec(
        `PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON; PRAGMA user_version = ${SCHEMA_VERSION}`,
      )
      seed(source)
      const original = snapshot(source)
      expect(original.userVersion).toBe(SCHEMA_VERSION)
      expect(original.tables.map(({ name }) => name)).toEqual(
        expect.arrayContaining([
          'categories',
          'accounts',
          'labels',
          'transactions',
          'transaction_labels',
          'budgets',
          'sms_messages',
          'sqlite_sequence',
          'tax_mappings',
          'tax_profile',
          'recurring_series',
          'recurring_marks',
        ]),
      )
      expect(original.tables.find(({ name }) => name === 'transactions')!.rows[1]).toMatchObject({
        amount_paise: 9_007_199_254_740_993n,
        balance_after_paise: 9_000_000_000_000_000_000n,
        note: null,
      })
      source.close()
      source = undefined
      expect(existsSync(`${sourcePath}-wal`)).toBe(false)

      const dbBytes = new Uint8Array(readFileSync(sourcePath))
      const settings = { startupView: 'activity', appearance: 'dark', amoled: true, tourSeen: true }
      const file = await createBackup({
        dbBytes,
        settings,
        schemaVersion: SCHEMA_VERSION,
        passphrase,
        createdAt: '2026-10-19T12:34:56.000Z',
        randomBytes: passphrase === undefined ? undefined : randomBytes,
        kdfParams: { N: 2 ** 10, r: 8, p: 1 },
      })

      unlinkSync(sourcePath)
      expect(existsSync(sourcePath)).toBe(false)

      const opened = await openBackup({ file, passphrase, maxSchemaVersion: SCHEMA_VERSION })
      expect(opened.header.schemaVersion).toBe(SCHEMA_VERSION)
      expect(opened.contents.settings).toEqual(settings)
      expect(opened.contents.dbBytes).toEqual(dbBytes)
      writeFileSync(restoredPath, opened.contents.dbBytes)
      restored = new DatabaseSync(restoredPath)
      expect(snapshot(restored)).toEqual(original)
      expect(
        restored
          .prepare(
            'SELECT concept_id, saved_filter_id, manual_amount_paise FROM tax_mappings ORDER BY rowid',
          )
          .all(),
      ).toHaveLength(3)
      expect(
        restored.prepare('SELECT age_band, metro, regime_intent FROM tax_profile').get(),
      ).toEqual({
        age_band: 'over80',
        metro: 0,
        regime_intent: 'new',
      })
      expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
      expect(restored.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    } finally {
      source?.close()
      restored?.close()
      rmSync(directory, { recursive: true, force: true })
    }
  },
)
