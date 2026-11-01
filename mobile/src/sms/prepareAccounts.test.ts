/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MIGRATION_25_SQL, MIGRATION_26_SQL, MIGRATION_27_SQL, SCHEMA_SQL } from '../db/schema'
import type { IncomingSms } from './capture'
import { dropUnusedAccounts, prepareSmsAccounts } from './prepareAccounts'
import { replaceSmsLedger } from './reloadLedger'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../db/client', () => ({
  getDb: async () => state.db,
  trackDbWork: <T>(fn: () => Promise<T>) => fn(),
}))

let sqlite: DatabaseSync

function adapter(): SQLiteDatabase {
  const db = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) => {
      const result = sqlite.prepare(sql).run(...params)
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) }
    },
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

const at = Date.parse('2026-06-01T05:00:00Z')

/** HDFC names the ICICI account in full; ICICI only ever prints its last three digits. */
const hdfcToIcici: IncomingSms = {
  id: 'hdfc-imps',
  sender: 'AX-HDFCBK-S',
  source: 'inbox',
  receivedAt: at,
  body: 'IMPS INR 33,000.00\nsent from HDFC Bank A/c XX9212 on 01-06-26\nTo A/c xxxxxxxxxx6790\nRef-615264977052\nNot you?Call 18002586161/SMS BLOCK OB to 7308080808',
}
const iciciCredit: IncomingSms = {
  id: 'icici-credit',
  sender: 'AD-ICICIT-S',
  source: 'inbox',
  receivedAt: at + 60_000,
  body: 'Dear Customer, Acct XX790 is credited with Rs 33000.00 on 01-Jun-26 from ATULYA TIBREWAL. UPI:615264977052-ICICI Bank.',
}

function accounts(): { type: string; last4: string | null; icon_key: string | null }[] {
  return sqlite
    .prepare(
      "SELECT type, last4, icon_key FROM accounts WHERE type <> 'cash' ORDER BY last4, icon_key",
    )
    .all() as never
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec(MIGRATION_25_SQL)
  sqlite.exec(MIGRATION_26_SQL)
  sqlite.exec(MIGRATION_27_SQL)
  state.db = adapter()
})

describe('prepareSmsAccounts', () => {
  it('saves a credit-card reversal account as a card, as storeReview does', async () => {
    await prepareSmsAccounts(
      [
        {
          id: 'cc-reversal',
          sender: 'VM-HDFCBK-S',
          source: 'inbox',
          receivedAt: at,
          body: 'Rs 500.00 reversed to your HDFC Bank Credit Card XX4444 on 03-02-26.',
        },
      ],
      [],
      adapter(),
    )
    expect(accounts()).toEqual([{ type: 'credit_card', last4: '4444', icon_key: 'hdfc' }])
  })

  it("saves each text's account, and a full number another bank prints for a short suffix", async () => {
    const created = await prepareSmsAccounts([hdfcToIcici, iciciCredit], [], adapter())
    expect(accounts()).toEqual([
      { type: 'bank', last4: '6790', icon_key: 'icici' },
      { type: 'bank', last4: '9212', icon_key: 'hdfc' },
    ])
    expect(created.size).toBe(2)
  })

  it('never saves an account from a three-digit suffix alone', async () => {
    await prepareSmsAccounts([iciciCredit], [], adapter())
    expect(accounts()).toEqual([])
  })

  it('does not pair a full number with a short suffix unless the texts are one payment', async () => {
    // Same suffix, but a different amount days later: someone else's account ending 6790.
    const unrelated: IncomingSms = {
      ...iciciCredit,
      receivedAt: at + 3 * 86_400_000,
      body: 'Dear Customer, Acct XX790 is credited with Rs 500.00 on 04-Jun-26 from ATULYA TIBREWAL. UPI:618240094815-ICICI Bank.',
    }
    await prepareSmsAccounts([hdfcToIcici, unrelated], [], adapter())
    expect(accounts()).toEqual([{ type: 'bank', last4: '9212', icon_key: 'hdfc' }])
  })

  it('does not pick a partner when two short-suffix texts could be the same payment', async () => {
    const twin: IncomingSms = { ...iciciCredit, id: 'icici-credit-2', receivedAt: at + 120_000 }
    await prepareSmsAccounts([hdfcToIcici, iciciCredit, twin], [], adapter())
    expect(accounts()).toEqual([{ type: 'bank', last4: '9212', icon_key: 'hdfc' }])
  })

  it("skips texts the user's rules ignore", async () => {
    const optics: IncomingSms = {
      id: 'optics',
      sender: 'AD-ICICIT-S',
      source: 'inbox',
      receivedAt: at,
      body: 'ICICI Bank Acct XX1111 debited for Rs 15.00 on 27-Sep-26; Sunrise Optics credited. UPI:345678901234.',
    }
    const ignore = {
      id: 'r',
      source: 'user' as const,
      when: { merchantContains: ['sunrise'] },
      then: { action: 'ignore' as const },
    }
    await prepareSmsAccounts([optics], [ignore], adapter())
    expect(accounts()).toEqual([])
    await prepareSmsAccounts([optics], [], adapter())
    expect(accounts()).toEqual([{ type: 'bank', last4: '1111', icon_key: 'icici' }])
  })

  it('returns nothing it did not create', async () => {
    await prepareSmsAccounts([hdfcToIcici], [], adapter())
    expect((await prepareSmsAccounts([hdfcToIcici], [], adapter())).size).toBe(0)
  })
})

describe('dropUnusedAccounts', () => {
  it('deletes only the listed accounts that no transaction uses', async () => {
    const created = await prepareSmsAccounts([hdfcToIcici, iciciCredit], [], adapter())
    const hdfc = sqlite.prepare("SELECT id FROM accounts WHERE last4 = '9212'").get() as {
      id: string
    }
    sqlite
      .prepare(
        `INSERT INTO transactions (id, amount_paise, direction, kind, origin, received_at, created_at, updated_at, account_id)
       VALUES ('t', 100, 'debit', 'spend', 'manual', '2026-06-01', '2026-06-01', '2026-06-01', ?)`,
      )
      .run(hdfc.id)
    expect(await dropUnusedAccounts(created, adapter())).toBe(1)
    expect(accounts()).toEqual([{ type: 'bank', last4: '9212', icon_key: 'hdfc' }])
  })
})

describe('replaceSmsLedger', () => {
  it('books a fresh ledger in one read when the texts name their accounts', async () => {
    const phases = new Set<string | undefined>()
    await replaceSmsLedger([hdfcToIcici, iciciCredit], (progress) => phases.add(progress.phase))
    expect([...phases]).toEqual(['booking'])
    expect(
      sqlite
        .prepare(
          `SELECT t.kind, a.last4 AS account, c.last4 AS counterparty FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts c ON c.id = t.counterparty_account_id`,
        )
        .all(),
    ).toEqual([{ kind: 'transfer', account: '9212', counterparty: '6790' }])
  })
})
