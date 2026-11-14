/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAccountBalances, loadAccountOpening } from './accountBalances'
import { normalizeOpening } from './accountFields'
import { createAccount, loadAccountRecords, updateAccount, type AccountInput } from './accounts'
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

function insertTxn(
  id: string,
  fields: {
    account: string | null
    counterparty?: string | null
    amount: number
    kind?: string
    direction?: string
    at?: string
    balanceAfter?: number | null
    ignored?: boolean
  },
) {
  sqlite
    .prepare(
      `INSERT INTO transactions (
         id, amount_paise, direction, kind, origin, received_at, created_at, updated_at,
         account_id, counterparty_account_id, balance_after_paise, ignored_at
       ) VALUES (?, ?, ?, ?, 'sms', ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      fields.amount,
      fields.direction ?? 'debit',
      fields.kind ?? 'spend',
      fields.at ?? '2026-11-05T10:00:00.000Z',
      '2026-11-05T10:00:00.000Z',
      '2026-11-05T10:00:00.000Z',
      fields.account,
      fields.counterparty ?? null,
      fields.balanceAfter ?? null,
      fields.ignored ? '2026-11-05T10:00:00.000Z' : null,
    )
}

const bankInput: AccountInput = {
  name: 'HDFC',
  type: 'bank',
  institution: 'hdfc',
  last4: '1111',
  icon_key: 'hdfc',
  emoji: null,
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  state.db = adapter()
})

afterEach(() => sqlite.close())

describe('normalizeOpening', () => {
  it('needs a date for a balance and keeps a limit only on a card', () => {
    expect(
      normalizeOpening(
        { openingBalancePaise: 500, openingBalanceAt: null, creditLimitPaise: 100 },
        'bank',
      ),
    ).toEqual({ openingBalancePaise: null, openingBalanceAt: null, creditLimitPaise: null })
    expect(
      normalizeOpening(
        {
          openingBalancePaise: -500,
          openingBalanceAt: '2026-11-01T00:00:00+05:30',
          creditLimitPaise: 100,
        },
        'credit_card',
      ),
    ).toEqual({
      openingBalancePaise: -500,
      openingBalanceAt: '2026-10-31T18:30:00.000Z',
      creditLimitPaise: 100,
    })
    expect(
      normalizeOpening(
        { openingBalancePaise: 1.5, openingBalanceAt: '2026-11-01', creditLimitPaise: -1 },
        'credit_card',
      ),
    ).toEqual({ openingBalancePaise: null, openingBalanceAt: null, creditLimitPaise: null })
    // A zero limit would turn every limit-left figure into a negative amount owed.
    expect(
      normalizeOpening(
        { openingBalancePaise: null, openingBalanceAt: null, creditLimitPaise: 0 },
        'credit_card',
      ).creditLimitPaise,
    ).toBeNull()
  })
})

describe('opening balance storage', () => {
  it('saves on create and update, and clears the limit when a card becomes a bank', async () => {
    await createAccount(
      { ...bankInput, type: 'credit_card' },
      {
        openingBalancePaise: 2_000_00,
        openingBalanceAt: '2026-11-01T00:00:00.000Z',
        creditLimitPaise: 50_000_00,
      },
    )
    const [account] = await loadAccountRecords()
    expect(await loadAccountOpening(account!.id)).toEqual({
      openingBalancePaise: 2_000_00,
      openingBalanceAt: '2026-11-01T00:00:00.000Z',
      creditLimitPaise: 50_000_00,
    })

    await updateAccount(account!.id, bankInput, {
      openingBalancePaise: 9_000_00,
      openingBalanceAt: '2026-11-02T00:00:00.000Z',
      creditLimitPaise: 50_000_00,
    })
    expect(await loadAccountOpening(account!.id)).toEqual({
      openingBalancePaise: 9_000_00,
      openingBalanceAt: '2026-11-02T00:00:00.000Z',
      creditLimitPaise: null,
    })

    // An update without an opening leaves it alone.
    await updateAccount(account!.id, { ...bankInput, name: 'HDFC Salary' })
    expect((await loadAccountOpening(account!.id)).openingBalancePaise).toBe(9_000_00)
  })
})

describe('loadAccountBalances', () => {
  it('computes balances from stored rows, ignored rows included', async () => {
    await createAccount(bankInput, {
      openingBalancePaise: 10_000_00,
      openingBalanceAt: '2026-11-01T00:00:00.000Z',
      creditLimitPaise: null,
    })
    await createAccount({ ...bankInput, name: 'Cash', type: 'cash', last4: null, icon_key: null })
    const [cash, bank] = await loadAccountRecords()
    insertTxn('old', { account: bank!.id, amount: 1, at: '2026-10-01T00:00:00.000Z' })
    insertTxn('t1', { account: bank!.id, amount: 1_000_00, ignored: true })
    insertTxn('t2', {
      account: bank!.id,
      counterparty: cash!.id,
      kind: 'transfer',
      amount: 500_00,
      at: '2026-11-06T00:00:00.000Z',
      balanceAfter: 8_000_00,
    })

    const balances = await loadAccountBalances()
    // The bank's figure after t2 wins over the opening sum (8,500).
    expect(balances.get(bank!.id)).toMatchObject({ balancePaise: 8_000_00, anchor: 'bank-text' })
    // Cash has no opening and no text of its own, so no balance.
    expect(balances.get(cash!.id)).toMatchObject({ balancePaise: null, anchor: null })
  })

  it('skips a debit refunded in full, and counts what is left of a partial one', async () => {
    await createAccount(bankInput, {
      openingBalancePaise: 10_000_00,
      openingBalanceAt: '2026-11-01T00:00:00.000Z',
      creditLimitPaise: null,
    })
    const [bank] = await loadAccountRecords()
    insertTxn('full', { account: bank!.id, amount: 700_00, ignored: true })
    insertTxn('part', { account: bank!.id, amount: 200_00 })
    const reverse = (event: string, txn: string, amount: number, original: number) => {
      sqlite
        .prepare(
          `INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome)
           VALUES (?, 'VM-SBIUPI-S', 'reversal', 0, 'inbox', 'reversal')`,
        )
        .run(event)
      sqlite
        .prepare(
          `INSERT INTO sms_reversal_links (event_id, transaction_id, amount_paise, original_amount_paise)
           VALUES (?, ?, ?, ?)`,
        )
        .run(event, txn, amount, original)
    }
    reverse('r1', 'full', 700_00, 700_00)
    reverse('r2', 'part', 300_00, 500_00)

    const balances = await loadAccountBalances()
    expect(balances.get(bank!.id)?.balancePaise).toBe(10_000_00 - 200_00)
  })
})
