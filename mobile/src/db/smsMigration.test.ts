/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SCHEMA_SQL, SCHEMA_VERSION, SMS_MESSAGES_TABLE_SQL, SMS_ENRICHMENT_TABLE_SQL, MERCHANT_PREFERENCE_LABELS_TABLE_SQL, MERCHANT_PREFERENCE_REVISIONS_TABLE_SQL } from './schema'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => state.db }))
vi.mock('./legacy', () => ({ importLegacyIfNeeded: async () => {} }))
vi.mock('./promote', () => ({ promoteLabelsToCategories: async () => {} }))

let sqlite: DatabaseSync
beforeEach(() => {
  vi.resetModules()
  sqlite = new DatabaseSync(':memory:')
  state.db = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params),
  }
})
afterEach(() => sqlite.close())

it('migrates version 11 without rewriting existing accounts, amounts, or bank text', async () => {
  sqlite.exec(SCHEMA_SQL.replace(SMS_MESSAGES_TABLE_SQL, ''))
  sqlite.exec('PRAGMA user_version = 11')
  sqlite.exec(`INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
    VALUES ('old-account', 'HDFC', 'bank', '1111', 'hdfc', '2026-10-01', '2026-10-01');
    INSERT INTO transactions (id, amount_paise, direction, kind, origin, received_at, created_at, updated_at, account_id, sms_body)
    VALUES ('old-transfer', 500000, 'debit', 'transfer', 'sms', '2026-10-01', '2026-10-01', '2026-10-01', 'old-account', 'Original bank text');`)
  const before = sqlite.prepare('SELECT * FROM transactions').get()
  const { getDb } = await import('./client')
  await getDb()
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
  expect(sqlite.prepare('SELECT * FROM transactions').get()).toEqual(before)
  sqlite.exec(`INSERT INTO sms_messages (message_id, transaction_id, sender, body, received_at)
    VALUES ('message', 'old-transfer', 'VM-HDFCBK-S', 'Bank text', 1);`)
  await expect((state.db as { runAsync: (sql: string) => Promise<unknown> }).runAsync(
    "INSERT INTO sms_messages VALUES ('message', 'old-transfer', 'VM-HDFCBK-S', 'Bank text', 1)",
  )).rejects.toThrow(/unique/i)
  sqlite.exec("DELETE FROM transactions WHERE id = 'old-transfer'")
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(0)
})

it('adds merged_into_id without rewriting an existing account', async () => {
  const oldSchema = SCHEMA_SQL.replace('\n  merged_into_id TEXT,\n', '\n')
  expect(oldSchema).not.toContain('merged_into_id')
  sqlite.exec(oldSchema)
  sqlite.exec('PRAGMA user_version = 13')
  sqlite.exec(`INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
    VALUES ('old-account', 'HDFC', 'bank', '1111', 'hdfc', '2026-10-01', '2026-10-01')`)
  const { getDb } = await import('./client')
  await getDb()
  const columns = sqlite.prepare('PRAGMA table_info(accounts)').all() as { name: string }[]
  expect(columns.some((column) => column.name === 'merged_into_id')).toBe(true)
  expect(sqlite.prepare('SELECT name, last4 FROM accounts').get()).toEqual({ name: 'HDFC', last4: '1111' })
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
})

it('creates the SMS provenance table for a fresh install', async () => {
  const { getDb } = await import('./client')
  await getDb()
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(0)
  expect(sqlite.prepare("SELECT COUNT(*) AS n FROM accounts WHERE id = 'acct:cash'").get()!.n).toBe(1)
})

it('migrates SMS source events independently of the ledger from version 15', async () => {
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec('DROP TABLE sms_reversal_links; DROP TABLE sms_events; PRAGMA user_version=15')
  sqlite.exec(`INSERT INTO transactions (id, amount_paise, direction, kind, origin, received_at, created_at, updated_at)
    VALUES ('existing', 50000, 'debit', 'spend', 'sms', '2026-10-01', '2026-10-01', '2026-10-01');
    INSERT INTO sms_messages VALUES ('provider:123', 'existing', 'VM-HDFCBK-S', 'Original bank text', 1000);`)
  const { getDb } = await import('./client')
  await getDb()
  expect(sqlite.prepare('SELECT sender, body, received_at FROM sms_events').get()).toEqual({
    sender: 'VM-HDFCBK-S', body: 'Original bank text', received_at: 1000,
  })
  sqlite.exec("DELETE FROM transactions WHERE id='existing'")
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_events').get()!.n).toBe(1)
})

it('adds enrichment at version 17 while retaining financial data and renamed category IDs', async () => {
  sqlite.exec(SCHEMA_SQL.replace(SMS_ENRICHMENT_TABLE_SQL, ''))
  sqlite.exec(`PRAGMA user_version=16;
    INSERT INTO categories (id,name,kind,created_at,updated_at) VALUES ('cat:food','dining','spend','2026-10-01','2026-10-01');
    INSERT INTO transactions (id,amount_paise,direction,kind,origin,received_at,created_at,updated_at,category_id)
      VALUES ('existing',50000,'debit','spend','sms','2026-10-01','2026-10-01','2026-10-01','cat:food');
    INSERT INTO sms_events (message_id,sender,body,received_at,outcome) VALUES ('message','VM-HDFCBK-S','Original bank text',1000,'movement');
    INSERT INTO sms_messages VALUES ('message','existing','VM-HDFCBK-S','Original bank text',1000);`)
  const before = sqlite.prepare('SELECT * FROM transactions').get()
  const { getDb } = await import('./client')
  await getDb()
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
  expect(sqlite.prepare('SELECT * FROM transactions').get()).toEqual(before)
  expect(sqlite.prepare("SELECT category_id FROM merchant_category_mappings WHERE category_key='food'").get()!.category_id).toBe('cat:food')
  expect(sqlite.prepare("SELECT category_id FROM merchant_category_mappings WHERE category_key='groceries'").get()!.category_id).toBeNull()
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_enrichments').get()!.n).toBe(0)
})

it('adds remembered labels at version 18 without changing existing preferences or learning transaction labels', async () => {
  sqlite.exec(SCHEMA_SQL.replace(MERCHANT_PREFERENCE_LABELS_TABLE_SQL, ''))
  sqlite.exec(`PRAGMA user_version=17;
    INSERT INTO merchant_preferences (merchant_key,display_name,name_set,updated_at) VALUES ('merchant:zomato','Lunch',1,'2026-10-16');
    INSERT INTO labels (id,name,created_at,updated_at) VALUES ('work','work','2026-10-16','2026-10-16');
    INSERT INTO transactions (id,amount_paise,direction,kind,origin,received_at,created_at,updated_at)
      VALUES ('old',50000,'debit','spend','sms','2026-10-16','2026-10-16','2026-10-16');
    INSERT INTO transaction_labels VALUES ('old','work');`)
  const before = sqlite.prepare('SELECT * FROM merchant_preferences').all()
  const transactions = sqlite.prepare('SELECT * FROM transactions').all()
  const { getDb } = await import('./client')
  await getDb()
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
  expect(sqlite.prepare('SELECT * FROM merchant_preferences').all()).toEqual(before)
  expect(sqlite.prepare('SELECT * FROM transactions').all()).toEqual(transactions)
  expect(sqlite.prepare('SELECT * FROM transaction_labels').all()).toEqual([{ transaction_id: 'old', label_id: 'work' }])
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_labels').get()!.n).toBe(0)
})

it('migrates version 18 preferences into dated history without learning type or ignored values', async () => {
  const oldSchema = SCHEMA_SQL.replace(MERCHANT_PREFERENCE_REVISIONS_TABLE_SQL, '')
    .replace(/^  (?:override_kind|override_ignored|base_kind|base_ignored_at) .*\n/gm, '')
  sqlite.exec(oldSchema)
  sqlite.exec(`PRAGMA user_version=18;
    INSERT INTO categories (id,name,kind,created_at,updated_at) VALUES ('food','food','spend','2026-10-01','2026-10-01');
    INSERT INTO labels (id,name,created_at,updated_at) VALUES ('work','work','2026-10-01','2026-10-01');
    INSERT INTO merchant_preferences (merchant_key,display_name,name_set,category_id,category_set,updated_at)
      VALUES ('merchant:zomato','Lunch',1,'food',1,'2026-10-01');
    INSERT INTO merchant_preference_labels VALUES ('merchant:zomato','work');`)
  const { getDb } = await import('./client')
  await getDb()
  expect(sqlite.prepare('SELECT merchant_key,direction,applies_from,display_name,category_id,kind,ignored FROM merchant_preference_revisions').get()).toEqual({
    merchant_key: 'merchant:zomato', direction: null, applies_from: 0, display_name: 'Lunch', category_id: 'food', kind: null, ignored: null,
  })
  expect(sqlite.prepare('SELECT label_id FROM merchant_preference_revision_labels').all()).toEqual([{ label_id: 'work' }])
  expect((sqlite.prepare('PRAGMA table_info(sms_enrichments)').all() as { name: string }[]).map(row => row.name)).toEqual(expect.arrayContaining(['override_kind','override_ignored','base_kind','base_ignored_at']))
  expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})
