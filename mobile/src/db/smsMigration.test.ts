/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SCHEMA_SQL, SCHEMA_VERSION, SMS_MESSAGES_TABLE_SQL } from './schema'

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
