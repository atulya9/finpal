/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteAccount, deleteAccounts, loadAccountRecords, mergeAccounts } from './accounts'
import { CURRENT_SCHEMA_SQL } from './schema'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({ getDb: async () => state.db }))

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

function insertAccount(id: string, last4: string | null, icon: string | null, name = id) {
  sqlite
    .prepare(
      `INSERT INTO accounts (id, name, type, institution, last4, icon_key, created_at, updated_at)
       VALUES (?, ?, 'bank', ?, ?, ?, '2026-10-01', '2026-10-01')`,
    )
    .run(id, name, icon, last4, icon)
}

function insertTxn(id: string, accountId: string | null, counterpartyId: string | null = null) {
  sqlite
    .prepare(
      `INSERT INTO transactions (
         id, amount_paise, direction, kind, origin, received_at, created_at, updated_at,
         account_id, counterparty_account_id
       ) VALUES (?, 100, 'debit', 'spend', 'manual', '2026-10-01', '2026-10-01', '2026-10-01', ?, ?)`,
    )
    .run(id, accountId, counterpartyId)
}

function visibleIds(): string[] {
  return (
    sqlite
      .prepare(
        `SELECT id FROM accounts
         WHERE archived_at IS NULL AND merged_into_id IS NULL
         ORDER BY id`,
      )
      .all() as { id: string }[]
  ).map((row) => row.id)
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  state.db = adapter()
})

afterEach(() => sqlite.close())

describe('deleteAccounts', () => {
  it('hides the account, clears past transactions, and keeps a tombstone', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertTxn('t1', 'hdfc')
    expect((await loadAccountRecords()).map((account) => account.id)).toEqual(['hdfc'])
    expect((await deleteAccounts(['hdfc'])).map((account) => account.id)).toEqual([])
    expect(visibleIds()).toEqual([])
    const tombstone = sqlite
      .prepare('SELECT archived_at, merged_into_id, last4 FROM accounts')
      .get() as {
      archived_at: string | null
      merged_into_id: string | null
      last4: string
    }
    expect(tombstone.archived_at).toBeTruthy()
    expect(tombstone.merged_into_id).toBeNull()
    expect(tombstone.last4).toBe('1111')
    expect(sqlite.prepare('SELECT account_id FROM transactions').get()).toEqual({
      account_id: null,
    })
  })

  it('drops a deleted account from budgets but keeps it in saved filters', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    insertAccount('icici', '2222', 'icici')
    const json = JSON.stringify({ version: 1, kinds: ['spend'], accountIds: ['hdfc', 'icici'] })
    sqlite
      .prepare(
        `INSERT INTO budgets
      (id, amount_paise, starts_at, ends_at, repeats, every, color, filter_json, created_at, updated_at)
      VALUES ('b1', 1, '2026-10-01', '2026-10-31', 1, 'month', '#0369a1', ?, '2026-10-01', '2026-10-01')`,
      )
      .run(json)
    sqlite
      .prepare(
        `INSERT INTO saved_filters (id, name, filter_json, position, created_at, updated_at)
      VALUES ('s1', 'Cards', ?, 0, '2026-10-01', '2026-10-01')`,
      )
      .run(json)
    await deleteAccounts(['hdfc'])
    const budget = sqlite.prepare("SELECT filter_json FROM budgets WHERE id = 'b1'").get() as {
      filter_json: string
    }
    const saved = sqlite.prepare("SELECT filter_json FROM saved_filters WHERE id = 's1'").get() as {
      filter_json: string
    }
    expect(JSON.parse(budget.filter_json).accountIds).toEqual(['icici'])
    expect(JSON.parse(saved.filter_json).accountIds).toEqual(['hdfc', 'icici'])
  })

  it('drops an account-only rule and keeps the rest of a rule', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    sqlite
      .prepare(
        `INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at) VALUES
         ('only', 0, '{"merchantIs":"Cafe"}', '{"action":"label","accountId":"hdfc"}', '2026-10-01', '2026-10-01'),
         ('more', 1, '{"merchantIs":"Cafe"}', '{"action":"label","merchant":"Cafe","accountId":"hdfc"}', '2026-10-01', '2026-10-01')`,
      )
      .run()
    await deleteAccount('hdfc')
    expect(sqlite.prepare('SELECT id, then_json FROM sms_rules ORDER BY position').all()).toEqual([
      { id: 'more', then_json: '{"action":"label","merchant":"Cafe"}' },
    ])
  })

  it('leaves an already merged account pointing at its keeper', async () => {
    insertAccount('salary', '2222', 'sbi', 'Salary')
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    await mergeAccounts(['hdfc'], 'salary')
    await deleteAccounts(['hdfc'])
    expect(sqlite.prepare('SELECT merged_into_id FROM accounts WHERE id = ?').get('hdfc')).toEqual({
      merged_into_id: 'salary',
    })
    expect(visibleIds()).toEqual(['salary'])
  })
})

describe('mergeAccounts', () => {
  it('gives the keeper a balance it lacks, and keeps its own (#114)', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertAccount('icici', '2222', 'icici', 'ICICI Bank')
    insertAccount('sbi', '3333', 'sbi', 'SBI')
    const setOpening = sqlite.prepare(
      'UPDATE accounts SET opening_balance_paise = ?, opening_balance_at = ? WHERE id = ?',
    )
    setOpening.run(5_000_00, '2026-11-01T00:00:00.000Z', 'hdfc')
    setOpening.run(9_000_00, '2026-11-02T00:00:00.000Z', 'sbi')
    await mergeAccounts(['hdfc'], 'icici')
    await mergeAccounts(['icici'], 'sbi')
    const opening = sqlite.prepare(
      'SELECT opening_balance_paise AS paise, opening_balance_at AS at FROM accounts WHERE id = ?',
    )
    expect(opening.get('icici')).toEqual({ paise: 5_000_00, at: '2026-11-01T00:00:00.000Z' })
    expect(opening.get('sbi')).toEqual({ paise: 9_000_00, at: '2026-11-02T00:00:00.000Z' })
  })

  it('hides the source, moves both sides of a transaction, and flattens a chain', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertAccount('icici', '2222', 'icici', 'ICICI Bank')
    insertAccount('salary', '3333', 'sbi', 'Salary')
    insertTxn('from-hdfc', 'hdfc')
    insertTxn('to-hdfc', 'icici', 'hdfc')
    await mergeAccounts(['hdfc'], 'icici')
    await mergeAccounts(['icici'], 'salary')
    expect(visibleIds()).toEqual(['salary'])
    expect(
      sqlite
        .prepare('SELECT id, merged_into_id FROM accounts WHERE id != ? ORDER BY id')
        .all('salary'),
    ).toEqual([
      { id: 'hdfc', merged_into_id: 'salary' },
      { id: 'icici', merged_into_id: 'salary' },
    ])
    expect(
      sqlite
        .prepare('SELECT id, account_id, counterparty_account_id FROM transactions ORDER BY id')
        .all(),
    ).toEqual([
      { id: 'from-hdfc', account_id: 'salary', counterparty_account_id: null },
      { id: 'to-hdfc', account_id: 'salary', counterparty_account_id: null },
    ])
  })

  it('points a rule at the keeper', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    insertAccount('salary', '2222', 'sbi', 'Salary')
    sqlite
      .prepare(
        `INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at)
         VALUES ('rule', 0, '{"merchantIs":"Cafe"}', '{"action":"label","accountId":"hdfc"}', '2026-10-01', '2026-10-01')`,
      )
      .run()
    await mergeAccounts(['hdfc'], 'salary')
    expect(sqlite.prepare('SELECT then_json FROM sms_rules').get()).toEqual({
      then_json: '{"action":"label","accountId":"salary"}',
    })
  })

  it('points an account condition at the keeper', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    insertAccount('salary', '2222', 'sbi', 'Salary')
    sqlite
      .prepare(
        `INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at)
         VALUES ('rule', 0, '{"merchantIs":"Cafe","accountId":"hdfc"}', '{"action":"ignore"}', '2026-10-01', '2026-10-01')`,
      )
      .run()
    await mergeAccounts(['hdfc'], 'salary')
    expect(sqlite.prepare('SELECT when_json, then_json FROM sms_rules').get()).toEqual({
      when_json: '{"merchantIs":"Cafe","accountId":"salary"}',
      then_json: '{"action":"ignore"}',
    })
  })

  it('deletes a rule whose account condition names a deleted account', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    sqlite
      .prepare(
        `INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at) VALUES
         ('only', 0, '{"accountId":"hdfc"}', '{"action":"ignore"}', '2026-10-01', '2026-10-01'),
         ('more', 1, '{"merchantIs":"Cafe","accountId":"hdfc"}', '{"action":"label","merchant":"Cafe"}', '2026-10-01', '2026-10-01')`,
      )
      .run()
    await deleteAccount('hdfc')
    expect(sqlite.prepare('SELECT id FROM sms_rules').all()).toEqual([])
  })

  it('turns the whole group into tombstones when the keeper is deleted', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    insertAccount('salary', '2222', 'sbi', 'Salary')
    insertTxn('t1', 'hdfc')
    await mergeAccounts(['hdfc'], 'salary')
    await deleteAccount('salary')
    expect(visibleIds()).toEqual([])
    expect(sqlite.prepare('SELECT account_id FROM transactions').get()).toEqual({
      account_id: null,
    })
    const hidden = sqlite
      .prepare(
        'SELECT id, merged_into_id, archived_at IS NOT NULL AS hidden FROM accounts ORDER BY id',
      )
      .all() as { id: string; merged_into_id: string | null; hidden: number }[]
    expect(hidden).toEqual([
      { id: 'hdfc', merged_into_id: null, hidden: 1 },
      { id: 'salary', merged_into_id: null, hidden: 1 },
    ])
  })
})

function insertSeries(id: string, accountId: string) {
  sqlite
    .prepare(
      `INSERT INTO recurring_series (id, name, direction, kind, account_id, cadence, every,
         starts_on, amount_mode, created_at, updated_at)
       VALUES (?, ?, 'debit', 'spend', ?, 'month', 1, '2026-10-05', 'variable', '2026-10-01', '2026-10-01')`,
    )
    .run(id, id, accountId)
}

function seriesAccounts(): { id: string; account_id: string | null }[] {
  return sqlite.prepare('SELECT id, account_id FROM recurring_series ORDER BY id').all() as {
    id: string
    account_id: string | null
  }[]
}

describe('recurring bills tied to an account', () => {
  it('go back to any account when theirs is deleted', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    insertAccount('old', '9999', 'hdfc')
    await mergeAccounts(['old'], 'hdfc')
    insertSeries('gym', 'hdfc')
    insertSeries('rent', 'old')
    await deleteAccounts(['hdfc'])
    expect(seriesAccounts()).toEqual([
      { id: 'gym', account_id: null },
      { id: 'rent', account_id: null },
    ])
  })

  it('follow a merge to the keeper', async () => {
    insertAccount('hdfc', '1111', 'hdfc')
    insertAccount('icici', '2222', 'icici')
    insertSeries('gym', 'hdfc')
    await mergeAccounts(['hdfc'], 'icici')
    expect(seriesAccounts()).toEqual([{ id: 'gym', account_id: 'icici' }])
  })
})
