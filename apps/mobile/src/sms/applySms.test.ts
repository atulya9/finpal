/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL } from '../db/schema'
import { saveUserSmsRules } from '../db/smsRules'
import { deleteAccounts, mergeAccounts } from '../db/accounts'
import { applyIncomingSms } from './applySms'
import { readParsedEvent, seenSmsBody, SMS_PARSER_VERSION } from './events'
import { clauseToRule } from './ruleClause'
import type { IncomingSms } from './capture'
import { SMS_UNREFERENCED_PAIR_WINDOW_MS } from './matchWindow'
import { replaceSmsLedger } from './reloadLedger'
import { backfillSmsAccounts } from './linkAccounts'
import { refreshSmsEnrichmentInTransaction } from '../db/smsEnrichment'
import { deleteTransactions, loadTransactions, updateTransaction } from '../db/transactions'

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

const timestamp = Date.parse('2026-10-06T05:00:00Z')
function debit(id: string, ref = '', receivedAt = timestamp): IncomingSms {
  return {
    id,
    receivedAt,
    sender: 'VM-HDFCBK-S',
    source: 'live',
    body: `Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS.${ref ? ` Ref ${ref}.` : ''}`,
  }
}
function credit(id: string, ref = '', receivedAt = timestamp + 1000): IncomingSms {
  return {
    id,
    receivedAt,
    sender: 'JD-ICICIB-T',
    source: 'live',
    body: `Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.${ref ? ` Ref ${ref}.` : ''}`,
  }
}
function linkedText(transactionId: string): string {
  const legs = sqlite
    .prepare(
      `SELECT e.sender, e.body FROM sms_messages m
    JOIN sms_events e ON e.message_id = m.message_id
    WHERE m.transaction_id = ? ORDER BY e.received_at, m.message_id`,
    )
    .all(transactionId) as { sender: string; body: string }[]
  return legs.map((leg) => `${leg.sender}\n${leg.body}`).join('\n')
}
function rows() {
  return sqlite.prepare('SELECT * FROM transactions ORDER BY received_at').all() as {
    id: string
    amount_paise: number
    kind: string
    direction: string
    account_id: string
    counterparty_account_id: string
    account_last4: string
    counterparty_last4: string
    upi_ref: string | null
    balance_after_paise: number | null
    note: string | null
    ignored_at: string | null
  }[]
}
function seedAccounts() {
  for (const [id, last4, icon] of [
    ['hdfc', '1111', 'hdfc'],
    ['icici', '2222', 'icici'],
  ]) {
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
      VALUES (?, ?, 'bank', ?, ?, '2026-10-06', '2026-10-06')`,
      )
      .run(id!, icon!, last4!, icon!)
  }
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  state.db = adapter()
})
afterEach(() => sqlite.close())

describe('durable SMS events and reversals', () => {
  const spend = () => ({
    ...debit('purchase', '123456789012'),
    body: 'Rs.500.00 debited from A/c XX1111 at CAFE. Ref 123456789012.',
  })
  const reversal = (amount = '100.00') => ({
    ...debit('return', '123456789012', timestamp + 1000),
    body: `Rs.${amount} reversed to A/c XX1111. Ref 123456789012.`,
  })

  it('keeps a return to a different account for review', async () => {
    await applyIncomingSms(spend())
    await applyIncomingSms({
      ...reversal(),
      body: 'Rs.100.00 reversed and credited to A/c XX2222. Ref 123456789012.',
    })
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toMatchObject({ amount_paise: 50000, ignored_at: null })
    expect(rows()[1]).toMatchObject({ kind: 'unknown', account_last4: '2222' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_reversal_links').get()!.n).toBe(0)
  })

  it('does not reconcile a reversal across different payment instruments', async () => {
    await applyIncomingSms({ ...spend(), body: spend().body + ' UPI.' })
    await applyIncomingSms({ ...reversal(), body: reversal().body + ' NEFT.' })
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toMatchObject({ amount_paise: 50000, ignored_at: null })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_reversal_links').get()!.n).toBe(0)
  })

  for (const reversalFirst of [false, true]) {
    it(`applies a partial return ${reversalFirst ? 'before' : 'after'} its debit`, async () => {
      const messages = reversalFirst ? [reversal(), spend()] : [spend(), reversal()]
      for (const message of messages) await applyIncomingSms(message)
      expect(rows()).toHaveLength(1)
      expect(rows()[0]).toMatchObject({ kind: 'spend', amount_paise: 40000, ignored_at: null })
      expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_events').get()!.n).toBe(2)
      expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
      expect(await applyIncomingSms(reversal())).toBe(false)
      expect(rows()[0]!.amount_paise).toBe(40000)
    })
  }

  it('preserves full reversals when replaying saved events', async () => {
    await applyIncomingSms(spend())
    await applyIncomingSms(reversal('500.00'))
    expect(rows()[0]!.ignored_at).not.toBeNull()
    const messages = sqlite
      .prepare(
        'SELECT message_id AS id, sender, body, received_at AS receivedAt, source FROM sms_events',
      )
      .all() as unknown as IncomingSms[]
    await replaceSmsLedger(messages, () => {})
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ amount_paise: 50000 })
    expect(rows()[0]!.ignored_at).not.toBeNull()
  })

  it('books the same entries when the saved texts are replayed again', async () => {
    const day = 24 * 60 * 60 * 1000
    // The first text names XX2222 before any text from that account saves it.
    const messages = [
      debit('to-own-account'),
      {
        ...spend(),
        id: 'from-2222',
        receivedAt: timestamp + 3 * day,
        body: 'Rs.500.00 debited from A/c XX2222 at CAFE.',
      },
    ]
    const ledger = () =>
      sqlite
        .prepare(
          `SELECT m.message_id, t.kind, t.account_id, t.counterparty_account_id
      FROM sms_messages m JOIN transactions t ON t.id = m.transaction_id ORDER BY m.message_id`,
        )
        .all()
    await replaceSmsLedger(messages, () => {})
    const first = ledger()
    expect(first[1]).toMatchObject({ message_id: 'to-own-account', kind: 'transfer' })
    await replaceSmsLedger(messages, () => {})
    expect(ledger()).toEqual(first)
  })

  it('leaves an incompatible reversal for review', async () => {
    await applyIncomingSms(spend())
    await applyIncomingSms({ ...reversal('500.00'), sender: 'VM-ICICIT-S' })
    expect(rows().find((row) => row.kind === 'spend')).toMatchObject({
      amount_paise: 50000,
      ignored_at: null,
    })
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM transactions WHERE confirmed_at IS NULL').get()!.n,
    ).toBe(1)
  })

  it('deduplicates exact live/inbox delivery while retaining separate payments', async () => {
    const original = {
      ...spend(),
      source: 'live' as const,
      body: 'Rs.500.00 spent on HDFC Bank Credit Card XX1111 at CAFE.',
    }
    await applyIncomingSms(original)
    expect(await applyIncomingSms({ ...original, id: 'provider:123', source: 'inbox' })).toBe(false)
    expect(rows()).toHaveLength(1)
    await applyIncomingSms({ ...original, id: 'second-payment', receivedAt: timestamp + 1000 })
    expect(rows()).toHaveLength(2)
  })

  it('books one SMS once when two Message automations hand it over', async () => {
    const run = { ...spend(), sender: '', source: 'shortcut' as const }
    expect(await applyIncomingSms({ ...run, id: 'sms:debited-run' })).toBe(true)
    expect(
      await applyIncomingSms({ ...run, id: 'sms:upi-run', receivedAt: run.receivedAt + 3000 }),
    ).toBe(false)
    expect(rows()).toHaveLength(1)
    const nextDay = run.receivedAt + 24 * 60 * 60 * 1000
    expect(await applyIncomingSms({ ...run, id: 'sms:next-day', receivedAt: nextDay })).toBe(true)
    expect(rows()).toHaveLength(2)
  })

  it('finds a stored text by body before a paste books it again', async () => {
    const run = { ...spend(), sender: '', source: 'shortcut' as const }
    await applyIncomingSms({ ...run, id: 'sms:from-shortcut' })
    expect(await seenSmsBody(state.db as SQLiteDatabase, `  ${run.body} `)).toBe(true)
    expect(await seenSmsBody(state.db as SQLiteDatabase, 'Rs.1.00 debited from A/c XX1111.')).toBe(
      false,
    )
  })

  it('books repayment receipts to a card destination without counting income', async () => {
    await applyIncomingSms({
      ...credit('paid'),
      sender: 'VM-ICICIT-S',
      body: 'Payment of Rs 5,000.00 has been received on your ICICI Bank Credit Card XX2222 through Bharat Bill Payment System.',
    })
    expect(rows()[0]).toMatchObject({
      kind: 'transfer',
      account_id: null,
      counterparty_last4: '2222',
    })
    expect(sqlite.prepare('SELECT type FROM accounts').get()).toMatchObject({ type: 'credit_card' })
  })

  it('rolls back every ledger, event, and account change if a reload fails', async () => {
    await applyIncomingSms(spend())
    const before = sqlite.prepare('SELECT * FROM transactions').all()
    const accounts = sqlite.prepare('SELECT * FROM accounts').all()
    sqlite.exec(
      "CREATE TRIGGER reject_reload BEFORE INSERT ON sms_messages WHEN NEW.message_id='broken' BEGIN SELECT RAISE(ABORT, 'test reload failure'); END;",
    )
    await expect(
      replaceSmsLedger(
        [
          { ...spend(), id: 'fresh' },
          { ...spend(), id: 'broken', body: 'Rs.100.00 debited from A/c XX9999.' },
        ],
        () => {},
      ),
    ).rejects.toThrow('test reload failure')
    expect(sqlite.prepare('SELECT * FROM transactions').all()).toEqual(before)
    expect(sqlite.prepare('SELECT * FROM accounts').all()).toEqual(accounts)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_events').get()!.n).toBe(1)
  })
})

describe('short account masks on review items', () => {
  const review = (): IncomingSms => ({
    id: 'short-review',
    sender: 'VM-ICICIT-S',
    receivedAt: timestamp,
    source: 'live',
    body: 'Transaction of Rs.500.00 on ICICI Bank A/c XX321. UPI Ref 123456789012.',
  })

  function saveAccount(id: string, suffix: string, bank = 'icici', type = 'bank') {
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, '2026-10-06', '2026-10-06')`,
      )
      .run(id, id, type, suffix, bank)
  }

  it('links a new review to the unique saved bank account without confirming it', async () => {
    saveAccount('icici', '6321')
    await applyIncomingSms(review())
    expect(rows()[0]).toMatchObject({
      account_id: 'icici',
      account_last4: '321',
      kind: 'unknown',
      amount_paise: 50000,
    })
    expect(sqlite.prepare('SELECT confirmed_at FROM transactions').get()!.confirmed_at).toBeNull()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM accounts').get()!.n).toBe(1)
    const event = sqlite.prepare('SELECT parsed_json FROM sms_events').get()!
    expect(JSON.parse(String(event.parsed_json)).accountLast4).toBe('321')
  })

  it.each([
    {
      name: 'two matching ICICI bank accounts',
      accounts: [
        ['first', '6321', 'icici', 'bank'],
        ['second', '1321', 'icici', 'bank'],
      ],
    },
    {
      name: 'only another bank with the same ending',
      accounts: [['other', '6321', 'hdfc', 'bank']],
    },
    {
      name: 'only a credit card at the same bank',
      accounts: [['card', '6321', 'icici', 'credit_card']],
    },
    { name: 'no saved matching account', accounts: [] },
  ])('leaves a review unassigned with $name', async ({ accounts }) => {
    for (const [id, suffix, bank, type] of accounts) saveAccount(id!, suffix!, bank!, type!)
    await applyIncomingSms(review())
    expect(rows()[0]).toMatchObject({ account_id: null, account_last4: '321', kind: 'unknown' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM accounts').get()!.n).toBe(accounts.length)
  })

  it('uses bank and account type to choose among shared endings', async () => {
    saveAccount('icici-card', '6321', 'icici', 'credit_card')
    saveAccount('hdfc', '6321', 'hdfc')
    saveAccount('icici-bank', '6321')
    await applyIncomingSms(review())
    expect(rows()[0]!.account_id).toBe('icici-bank')
  })

  it('repairs an existing review after an account is learned, without changing its other fields', async () => {
    await applyIncomingSms(review())
    const before = sqlite.prepare('SELECT * FROM transactions').get()!
    expect(before.account_id).toBeNull()
    saveAccount('icici', '6321')
    expect(await backfillSmsAccounts()).toBe(true)
    const after = sqlite.prepare('SELECT * FROM transactions').get()!
    expect(after.account_id).toBe('icici')
    const unchanged = (row: typeof before) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) => key !== 'account_id' && key !== 'updated_at'),
      )
    expect(unchanged(after)).toEqual(unchanged(before))
    expect(await backfillSmsAccounts()).toBe(false)
  })

  it('leaves an existing review unassigned when the suffix is ambiguous', async () => {
    await applyIncomingSms(review())
    saveAccount('first', '6321')
    saveAccount('second', '1321')
    expect(await backfillSmsAccounts()).toBe(false)
    expect(rows()[0]!.account_id).toBeNull()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM accounts').get()!.n).toBe(2)
  })

  it('does not recreate or attach an account that was deleted', async () => {
    saveAccount('icici', '6321')
    await deleteAccounts(['icici'])
    await applyIncomingSms(review())
    expect(rows()[0]!.account_id).toBeNull()
    expect(await backfillSmsAccounts()).toBe(false)
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM accounts WHERE archived_at IS NULL').get()!.n,
    ).toBe(0)
  })

  it('follows a uniquely matched merged identity to its surviving account', async () => {
    saveAccount('icici', '6321')
    saveAccount('salary', '3333', 'sbi')
    await mergeAccounts(['icici'], 'salary')
    await applyIncomingSms(review())
    expect(rows()[0]).toMatchObject({ account_id: 'salary', account_last4: '321', kind: 'unknown' })
  })
})

describe('persisted SMS transfers', () => {
  for (const ref of ['', '123456789012']) {
    for (const creditFirst of [false, true]) {
      it(`pairs ${creditFirst ? 'credit' : 'debit'} first ${ref ? 'with' : 'without'} a reference`, async () => {
        seedAccounts()
        const messages = [debit('d', ref), credit('c', ref)]
        if (creditFirst) messages.reverse()
        for (const message of messages) expect(await applyIncomingSms(message)).toBe(true)
        expect(rows()).toHaveLength(1)
        expect(rows()[0]).toMatchObject({
          kind: 'transfer',
          direction: 'debit',
          account_id: 'hdfc',
          counterparty_account_id: 'icici',
          account_last4: '1111',
          counterparty_last4: '2222',
        })
        expect(linkedText(rows()[0]!.id)).toContain('VM-HDFCBK-S')
        expect(linkedText(rows()[0]!.id)).toContain('JD-ICICIB-T')
        expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
        expect(await applyIncomingSms(messages[1]!)).toBe(false)
        expect(rows()).toHaveLength(1)
      })
    }
  }

  it('keeps repeated transfers separate after each pair completes', async () => {
    seedAccounts()
    for (let n = 0; n < 3; n++) {
      await applyIncomingSms(credit(`c${n}`, '', timestamp + n * 2000 + 1000))
      await applyIncomingSms(debit(`d${n}`, '', timestamp + n * 2000))
    }
    expect(rows()).toHaveLength(3)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(6)
  })

  it('keeps same-direction alerts separate and does not choose between ambiguous opposite legs', async () => {
    seedAccounts()
    await applyIncomingSms(debit('d1'))
    await applyIncomingSms(debit('d2', '', timestamp + 500))
    await applyIncomingSms(credit('c1'))
    expect(rows()).toHaveLength(3)
  })

  it('keeps a return transfer separate even when amount and suffixes are unchanged', async () => {
    seedAccounts()
    await applyIncomingSms(credit('c1'))
    const backDebit = {
      ...credit('back-d'),
      id: 'back-d',
      body: 'Rs.5,000.00 debited from A/c XX2222 and credited to A/c XX1111. IMPS.',
    }
    const backCredit = {
      ...debit('back-c'),
      id: 'back-c',
      body: 'Rs.5,000.00 credited to A/c XX1111 from A/c XX2222. IMPS.',
    }
    await applyIncomingSms(backDebit)
    await applyIncomingSms(backCredit)
    await applyIncomingSms(debit('d1'))
    expect(rows()).toHaveLength(2)
    expect(rows().map((row) => [row.account_id, row.counterparty_account_id])).toEqual(
      expect.arrayContaining([
        ['hdfc', 'icici'],
        ['icici', 'hdfc'],
      ]),
    )
  })

  it('does not merge a matching endpoint pair with different references', async () => {
    seedAccounts()
    await applyIncomingSms(debit('d1', '111111111111'))
    await applyIncomingSms(credit('c2', '222222222222'))
    expect(rows()).toHaveLength(2)
    expect(rows().map((row) => row.upi_ref)).toEqual(['111111111111', '222222222222'])
  })

  it('rejects the wrong bank and the wrong direction for a shared reference', async () => {
    seedAccounts()
    await applyIncomingSms(debit('d', '123456789012'))
    const wrongBank = { ...credit('wrong-bank', '123456789012'), sender: 'VM-SBIINB-S' }
    const wrongDirection = {
      ...credit('wrong-direction', '123456789012'),
      body: 'Rs.5,000.00 debited from A/c XX2222 and credited to A/c XX1111. IMPS Ref 123456789012.',
    }
    expect(await applyIncomingSms(wrongBank)).toBe(false)
    expect(await applyIncomingSms(wrongDirection)).toBe(false)
    expect(linkedText(rows()[0]!.id)).not.toContain('SBI')
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(1)
    expect(await applyIncomingSms(credit('c', '123456789012'))).toBe(true)
  })

  it('does not pair reference-free alerts days apart', async () => {
    seedAccounts()
    await applyIncomingSms(credit('c'))
    await applyIncomingSms(debit('d', '', timestamp + SMS_UNREFERENCED_PAIR_WINDOW_MS + 2000))
    expect(rows()).toHaveLength(2)
  })

  it('preserves the full destination mask through an initial spend, then learns both banks', async () => {
    await applyIncomingSms(debit('d', '123456789012'))
    expect(rows()[0]).toMatchObject({ kind: 'spend', counterparty_last4: '2222' })
    await applyIncomingSms({
      ...credit('c', '123456789012'),
      body: 'ICICI Bank Account XX222 is credited with Rs 5,000.00. IMPS Ref 123456789012.',
    })
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'transfer', counterparty_last4: '2222' })
    expect(sqlite.prepare('SELECT last4, icon_key FROM accounts ORDER BY last4').all()).toEqual([
      { last4: '1111', icon_key: 'hdfc' },
      { last4: '2222', icon_key: 'icici' },
    ])
  })

  it('uses the debit balance even when a credited transfer is received first', async () => {
    seedAccounts()
    await applyIncomingSms({ ...credit('c'), body: credit('c').body + ' Avl Bal Rs.20,000.00.' })
    await applyIncomingSms({ ...debit('d'), body: debit('d').body + ' Avl Bal Rs.10,000.00.' })
    expect(rows()[0]!.balance_after_paise).toBe(1_000_000)
  })

  it('pairs from the linked bank text and does not guess a direction once that link is gone', async () => {
    seedAccounts()
    await applyIncomingSms(credit('c'))
    expect(await applyIncomingSms(debit('d'))).toBe(true)
    expect(rows()).toHaveLength(1)
    sqlite.prepare('DELETE FROM sms_messages').run()
    await applyIncomingSms(debit('d2', '', timestamp + 2000))
    expect(rows()).toHaveLength(2)
  })

  it('finds reference matches outside the recent window and deduplicates both IDs globally', async () => {
    seedAccounts()
    await applyIncomingSms(credit('c', '123456789012'))
    expect(await applyIncomingSms(debit('d', '123456789012', timestamp + 20 * 86400000))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(
      await applyIncomingSms({
        ...debit('d', '123456789012'),
        receivedAt: timestamp + 40 * 86400000,
      }),
    ).toBe(false)
  })

  it('rolls back the ledger change if saving SMS identity fails', async () => {
    seedAccounts()
    sqlite.exec(
      `CREATE TRIGGER reject_sms BEFORE INSERT ON sms_messages BEGIN SELECT RAISE(ABORT, 'test storage failure'); END;`,
    )
    await expect(applyIncomingSms(debit('d'))).rejects.toThrow('test storage failure')
    expect(rows()).toHaveLength(0)
  })

  it('checks bank identity when two transfer accounts share a suffix', async () => {
    seedAccounts()
    sqlite.prepare("UPDATE accounts SET last4 = '1234'").run()
    await applyIncomingSms({
      ...debit('d', '123456789012'),
      body: 'Rs.5,000.00 debited from A/c XX1234. IMPS Ref 123456789012.',
    })
    await applyIncomingSms({
      ...credit('c', '123456789012'),
      body: 'Rs.5,000.00 credited to A/c XX1234. IMPS Ref 123456789012.',
    })
    expect(rows()[0]).toMatchObject({
      kind: 'transfer',
      account_id: 'hdfc',
      counterparty_account_id: 'icici',
    })
    expect(
      await applyIncomingSms({
        ...credit('wrong', '123456789012'),
        sender: 'VM-HDFCBK-S',
        body: 'Rs.5,000.00 credited to A/c XX1234. IMPS Ref 123456789012.',
      }),
    ).toBe(false)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
  })

  it('attaches same-reference repeat alerts without changing the completed transfer', async () => {
    seedAccounts()
    await applyIncomingSms(debit('d', '123456789012'))
    sqlite.prepare("UPDATE transactions SET note = 'My transfer note'").run()
    await applyIncomingSms(credit('c', '123456789012'))
    expect(rows()[0]!.note).toBe('My transfer note')
    expect(await applyIncomingSms(debit('d-repeat', '123456789012'))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]!.note).toBe('My transfer note')
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(3)
  })

  it('leaves a different account at the same bank separate', async () => {
    seedAccounts()
    await applyIncomingSms({ ...debit('new'), body: 'Rs.500.00 debited from A/c XX3333. UPI.' })
    expect(
      sqlite.prepare("SELECT last4 FROM accounts WHERE icon_key = 'hdfc' ORDER BY last4").all(),
    ).toEqual([{ last4: '1111' }, { last4: '3333' }])
    expect(rows()[0]!.account_id).not.toBe('hdfc')
  })

  it('stores a review and leaves an OTP unstored', async () => {
    expect(
      await applyIncomingSms({
        id: 'review-1',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Please check Rs.500.00 on your card ending 1111.',
      }),
    ).toBe(true)
    const stored = sqlite
      .prepare('SELECT kind, amount_paise, confirmed_at, confidence, upi_ref FROM transactions')
      .all() as {
      kind: string
      amount_paise: number
      confirmed_at: string | null
      confidence: string
      upi_ref: string | null
    }[]
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({
      kind: 'unknown',
      amount_paise: 50000,
      confirmed_at: null,
      confidence: 'low',
      upi_ref: null,
    })
    expect(linkedText(sqlite.prepare('SELECT id FROM transactions').get()!.id as string)).toContain(
      'VM-HDFCBK-S',
    )
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(1)
    expect(
      await applyIncomingSms({
        id: 'review-1',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Please check Rs.500.00 on your card ending 1111.',
      }),
    ).toBe(false)
    expect(
      await applyIncomingSms({
        id: 'otp',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: '654321 is your OTP for txn of Rs 500. Do not share.',
      }),
    ).toBe(false)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM transactions').get()!.n).toBe(1)
  })

  it('does not book an over-cap figure while keeping the text', async () => {
    await applyIncomingSms({
      id: 'cap',
      receivedAt: timestamp,
      source: 'live',
      sender: 'VM-HDFCBK-S',
      body: 'Rs.50,00,00,000.00 debited from A/c XX1111.',
    })
    const stored = sqlite
      .prepare('SELECT kind, amount_paise, account_last4, confirmed_at FROM transactions')
      .get() as {
      kind: string
      amount_paise: number
      account_last4: string
      confirmed_at: string | null
    }
    expect(stored).toMatchObject({
      kind: 'unknown',
      amount_paise: 0,
      account_last4: '1111',
      confirmed_at: null,
    })
  })

  it('books a card alert on the card when the bank account shares the suffix', async () => {
    seedAccounts()
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
      VALUES ('hdfc-card', 'HDFC Card', 'credit_card', '1111', 'hdfc', '2026-10-06', '2026-10-06')`,
      )
      .run()
    await applyIncomingSms({
      id: 'swipe',
      receivedAt: timestamp,
      source: 'live',
      sender: 'VM-HDFCBK-S',
      body: 'INR 250.00 spent on credit card XX1111 at CAFE. Avl limit INR 1,000.00',
    })
    await applyIncomingSms({
      id: 'debit',
      receivedAt: timestamp + 1000,
      source: 'live',
      sender: 'VM-HDFCBK-S',
      body: 'Rs.500.00 debited from A/c XX1111 at SHOP.',
    })
    expect(
      sqlite.prepare('SELECT account_id FROM transactions ORDER BY received_at').all(),
    ).toEqual([{ account_id: 'hdfc-card' }, { account_id: 'hdfc' }])
  })

  it('sets groceries when the amount is under 100', async () => {
    const built = clauseToRule(
      {
        ifField: 'amount',
        condition: 'less',
        ifValue: '100',
        thenField: 'category',
        thenValue: 'groceries',
      },
      'under-100',
    )
    if ('error' in built) throw new Error(built.error)
    await saveUserSmsRules([built.rule])
    expect(
      await applyIncomingSms({
        id: 'small',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.50.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    const row = sqlite
      .prepare(
        'SELECT c.name AS category FROM transactions t JOIN categories c ON c.id = t.category_id',
      )
      .get()
    expect(row).toEqual({ category: 'groceries' })
  })

  it('keeps manual labels when a second transfer alert adds a rule label', async () => {
    seedAccounts()
    const built = clauseToRule(
      {
        ifField: 'description',
        condition: 'contains',
        ifValue: 'family pool',
        thenField: 'label',
        thenValue: 'household',
      },
      'pool',
    )
    if ('error' in built) throw new Error(built.error)
    await saveUserSmsRules([built.rule])
    expect(await applyIncomingSms(debit('d', '123456789012'))).toBe(true)
    const id = rows()[0]!.id
    sqlite
      .prepare(
        `INSERT INTO labels (id, name, sort_order, created_at, updated_at)
       VALUES ('lab-manual', 'reimbursable', 1, '2026-10-06', '2026-10-06')`,
      )
      .run()
    sqlite
      .prepare(`INSERT INTO transaction_labels (transaction_id, label_id) VALUES (?, 'lab-manual')`)
      .run(id)
    const second = credit('c', '123456789012')
    second.body = `${second.body} family pool`
    expect(await applyIncomingSms(second)).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(
      sqlite
        .prepare(
          `SELECT l.name AS name
       FROM transaction_labels tl
       JOIN labels l ON l.id = tl.label_id
       WHERE tl.transaction_id = ?
       ORDER BY l.name`,
        )
        .all(id),
    ).toEqual([{ name: 'household' }, { name: 'reimbursable' }])
  })

  it('adds a label when the merchant name is bundl technologies', async () => {
    const built = clauseToRule(
      {
        ifField: 'merchant',
        condition: 'is',
        ifValue: 'bundl technologies',
        thenField: 'label',
        thenValue: 'swiggy',
      },
      'swiggy-label',
    )
    if ('error' in built) throw new Error(built.error)
    await saveUserSmsRules([built.rule])
    expect(
      await applyIncomingSms({
        id: 'bundl',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.200.00 debited from A/c XX1111 at Bundl Technologies Pvt. Ltd.',
      }),
    ).toBe(true)
    expect(sqlite.prepare('SELECT merchant FROM transactions').get()).toEqual({
      merchant: 'Bundl Technologies Pvt. Ltd.',
    })
    expect(
      sqlite
        .prepare(
          `SELECT l.name AS name FROM transaction_labels tl JOIN labels l ON l.id = tl.label_id`,
        )
        .get(),
    ).toEqual({ name: 'swiggy' })
  })

  it('keeps the legal name and shows the shipped display name', async () => {
    expect(
      await applyIncomingSms({
        id: 'bb',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at Innovative Retail Pvt. Ltd. on 02-10-26.',
      }),
    ).toBe(true)
    const row = sqlite
      .prepare('SELECT merchant, note, kind, amount_paise, category_id FROM transactions')
      .get() as {
      merchant: string
      note: string
      kind: string
      amount_paise: number
      category_id: string
    }
    expect(row.merchant).toBe('Innovative Retail Pvt. Ltd.')
    expect(row.note).toBe('BigBasket')
    expect(row.kind).toBe('spend')
    expect(row.amount_paise).toBe(50000)
    expect(sqlite.prepare('SELECT name FROM categories WHERE id = ?').get(row.category_id)).toEqual(
      {
        name: 'groceries',
      },
    )
  })

  it('lets a user rule rename ahead of the dictionary', async () => {
    await saveUserSmsRules([
      {
        when: { merchantContains: ['innovative retail'] },
        then: { action: 'label', merchant: 'My Kirana', category: 'groceries' },
      },
    ])
    expect(
      await applyIncomingSms({
        id: 'kirana',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at Innovative Retail Pvt. Ltd.',
      }),
    ).toBe(true)
    expect(sqlite.prepare('SELECT merchant, note FROM transactions').get()).toEqual({
      merchant: 'Innovative Retail Pvt. Ltd.',
      note: 'My Kirana',
    })
  })

  it('drops a payee the user ignored and still drops a wallet', async () => {
    await saveUserSmsRules([{ when: { merchantContains: ['cafe'] }, then: { action: 'ignore' } }])
    expect(
      await applyIncomingSms({
        id: 'cafe',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.420.50 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(false)
    expect(
      await applyIncomingSms({
        id: 'wallet',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-PHONEPE-S',
        body: 'Rs.100.00 debited from A/c XX1111 to swiggy@ybl.',
      }),
    ).toBe(false)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 0 })
  })

  it('holds a ruled payee for review and can mark one as a transfer', async () => {
    await saveUserSmsRules([{ when: { merchantContains: ['cafe'] }, then: { action: 'review' } }])
    expect(
      await applyIncomingSms({
        id: 'cafe-review',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.420.50 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    expect(
      sqlite.prepare('SELECT kind, amount_paise, confirmed_at FROM transactions').get(),
    ).toMatchObject({
      kind: 'unknown',
      amount_paise: 42050,
      confirmed_at: null,
    })

    await saveUserSmsRules([{ when: { merchantContains: ['cafe'] }, then: { action: 'transfer' } }])
    expect(
      await applyIncomingSms({
        id: 'cafe-transfer',
        receivedAt: timestamp + 1000,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.420.50 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    const transfer = sqlite
      .prepare(
        "SELECT kind, amount_paise, note, category_id FROM transactions WHERE origin_ref = 'cafe-transfer'",
      )
      .get() as {
      kind: string
      amount_paise: number
      note: string | null
      category_id: string | null
    }
    expect(transfer).toMatchObject({
      kind: 'transfer',
      amount_paise: 42050,
      note: null,
      category_id: null,
    })
  })

  it('keeps the credited account as the destination of a ruled transfer', async () => {
    seedAccounts()
    await saveUserSmsRules([
      {
        when: { merchantContains: ['self funding'], direction: 'credit' },
        then: { action: 'transfer' },
      },
    ])
    expect(
      await applyIncomingSms({
        id: 'self',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 credited to A/c XX1111 from self funding. UPI Ref 123456789012.',
      }),
    ).toBe(true)
    expect(
      sqlite
        .prepare(
          `SELECT kind, direction, account_id, counterparty_account_id, account_last4, counterparty_last4, amount_paise
       FROM transactions`,
        )
        .get(),
    ).toEqual({
      kind: 'transfer',
      direction: 'debit',
      account_id: null,
      counterparty_account_id: 'hdfc',
      account_last4: null,
      counterparty_last4: '1111',
      amount_paise: 50000,
    })
  })

  it('keeps a ruled debit as the source of the transfer', async () => {
    seedAccounts()
    await saveUserSmsRules([
      {
        when: { merchantContains: ['self funding'], direction: 'debit' },
        then: { action: 'transfer' },
      },
    ])
    expect(
      await applyIncomingSms({
        id: 'out',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 to self funding. UPI Ref 123456789013.',
      }),
    ).toBe(true)
    expect(
      sqlite
        .prepare(
          `SELECT kind, direction, account_id, counterparty_account_id, account_last4, counterparty_last4
       FROM transactions`,
        )
        .get(),
    ).toEqual({
      kind: 'transfer',
      direction: 'debit',
      account_id: 'hdfc',
      counterparty_account_id: null,
      account_last4: '1111',
      counterparty_last4: null,
    })
  })

  it('does not book a sender the user blocked', async () => {
    await saveUserSmsRules([{ when: { senderPrefixes: ['HDFC'] }, then: { action: 'ignore' } }])
    expect(
      await applyIncomingSms({
        id: 'blocked',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(false)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 0 })
  })
})

describe('deleted and merged accounts', () => {
  function insertAccount(id: string, last4: string, icon: string, name = id, type = 'bank') {
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, institution, last4, icon_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, '2026-10-06', '2026-10-06')`,
      )
      .run(id, name, type, icon, last4, icon)
  }

  function visibleAccounts() {
    return sqlite
      .prepare(
        `SELECT id, last4, icon_key, type FROM accounts
       WHERE archived_at IS NULL AND merged_into_id IS NULL
       ORDER BY icon_key, type`,
      )
      .all()
  }

  it('books a text for any merged account on the keeper', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertAccount('icici', '2222', 'icici', 'ICICI Bank')
    insertAccount('salary', '3333', 'sbi', 'Salary')
    await mergeAccounts(['hdfc'], 'icici')
    await mergeAccounts(['icici'], 'salary')
    expect(
      await applyIncomingSms({
        id: 'hdfc-cafe',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    expect(
      await applyIncomingSms({
        id: 'icici-shop',
        receivedAt: timestamp + 1000,
        source: 'live',
        sender: 'JD-ICICIB-T',
        body: 'Rs.80.00 debited from A/c XX2222 at SHOP.',
      }),
    ).toBe(true)
    expect(rows().map((row) => row.account_id)).toEqual(['salary', 'salary'])
    expect(visibleAccounts()).toEqual([
      { id: 'salary', last4: '3333', icon_key: 'sbi', type: 'bank' },
    ])
  })

  it('keeps a transfer between two merged accounts on the keeper', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertAccount('icici', '2222', 'icici', 'ICICI Bank')
    insertAccount('salary', '3333', 'sbi', 'Salary')
    await mergeAccounts(['hdfc', 'icici'], 'salary')
    expect(await applyIncomingSms(debit('d'))).toBe(true)
    expect(rows()[0]).toMatchObject({
      kind: 'transfer',
      account_id: 'salary',
      counterparty_account_id: null,
    })
    expect(visibleAccounts()).toEqual([
      { id: 'salary', last4: '3333', icon_key: 'sbi', type: 'bank' },
    ])
  })

  it('books a transfer from a merged account onto the keeper', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertAccount('icici', '2222', 'icici', 'ICICI Bank')
    insertAccount('salary', '3333', 'sbi', 'Salary')
    await mergeAccounts(['hdfc'], 'salary')
    expect(await applyIncomingSms(debit('d', '123456789012'))).toBe(true)
    expect(rows()[0]).toMatchObject({
      kind: 'transfer',
      account_id: 'salary',
      counterparty_account_id: 'icici',
    })
    expect(visibleAccounts()).toEqual([
      { id: 'icici', last4: '2222', icon_key: 'icici', type: 'bank' },
      { id: 'salary', last4: '3333', icon_key: 'sbi', type: 'bank' },
    ])
  })

  it('does not bring a deleted account back, and still accepts a different account with that suffix', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    await deleteAccounts(['hdfc'])
    expect(
      await applyIncomingSms({
        id: 'again',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    expect(rows()[0]).toMatchObject({ account_id: null, account_last4: '1111', kind: 'spend' })
    expect(visibleAccounts()).toEqual([])

    expect(
      await applyIncomingSms({
        id: 'other-bank',
        receivedAt: timestamp + 1000,
        source: 'live',
        sender: 'JD-ICICIB-T',
        body: 'Rs.40.00 debited from A/c XX1111 at SHOP.',
      }),
    ).toBe(true)
    expect(
      await applyIncomingSms({
        id: 'card',
        receivedAt: timestamp + 2000,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'INR 250.00 spent on credit card XX1111 at CAFE. Avl limit INR 1,000.00',
      }),
    ).toBe(true)
    expect(visibleAccounts()).toEqual([
      { id: expect.any(String), last4: '1111', icon_key: 'hdfc', type: 'credit_card' },
      { id: expect.any(String), last4: '1111', icon_key: 'icici', type: 'bank' },
    ])
  })

  it('does not give a deleted account’s text to another bank that shares the suffix', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    insertAccount('sbi', '1111', 'sbi', 'State Bank of India')
    expect(
      await applyIncomingSms({
        id: 'hdfc-cafe',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    await deleteAccounts(['hdfc'])
    expect(
      await applyIncomingSms({
        id: 'sbi-shop',
        receivedAt: timestamp + 1000,
        source: 'live',
        sender: 'AD-SBIINB-S',
        body: 'Rs.40.00 debited from A/c XX1111 at SHOP.',
      }),
    ).toBe(true)
    expect(rows().map((row) => row.account_id)).toEqual([null, 'sbi'])
    expect(visibleAccounts()).toEqual([{ id: 'sbi', last4: '1111', icon_key: 'sbi', type: 'bank' }])
  })

  it('does not recreate a deleted card as a bank account when another text arrives', async () => {
    insertAccount('card', '4242', 'hdfc', 'HDFC', 'credit_card')
    expect(
      await applyIncomingSms({
        id: 'card-cafe',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'INR 250.00 spent on credit card XX4242 at CAFE. Avl limit INR 1,000.00',
      }),
    ).toBe(true)
    await deleteAccounts(['card'])
    expect(
      await applyIncomingSms({
        id: 'other',
        receivedAt: timestamp + 1000,
        source: 'live',
        sender: 'JD-ICICIB-T',
        body: 'Rs.40.00 debited from A/c XX2222 at SHOP.',
      }),
    ).toBe(true)
    expect(rows().find((row) => row.account_last4 === '4242')).toMatchObject({ account_id: null })
    expect(visibleAccounts()).toEqual([
      { id: expect.any(String), last4: '2222', icon_key: 'icici', type: 'bank' },
    ])
  })

  it('uses an account added again after it was deleted', async () => {
    insertAccount('hdfc', '1111', 'hdfc', 'HDFC Bank')
    await deleteAccounts(['hdfc'])
    insertAccount('salary', '1111', 'hdfc', 'Salary')
    expect(
      await applyIncomingSms({
        id: 'again',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE.',
      }),
    ).toBe(true)
    expect(rows()[0]).toMatchObject({ account_id: 'salary', kind: 'spend' })
    expect(visibleAccounts()).toEqual([
      { id: 'salary', last4: '1111', icon_key: 'hdfc', type: 'bank' },
    ])
  })
})

describe('Canara duplicate alerts and unmatched reversals', () => {
  const paid = (id: string, ref: string, receivedAt = timestamp) => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live' as const,
    body: `Rs.250.00 paid thru A/C XX4321 on 3-2-26 10:15:22 to RAMESH KUMAR, UPI Ref ${ref}. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank`,
  })
  const debited = (
    id: string,
    receivedAt = timestamp + 60_000,
    account = 'XXXXX54321',
  ): IncomingSms => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live',
    body: `An amount of INR 250.00 has been DEBITED to your account ${account} on 03/02/2026. Total Avail.bal INR 12,345.67.Dial 1930 to report cyber fraud - Canara Bank`,
  })

  for (const plainFirst of [false, true]) {
    it(`books one payment when the plain debit arrives ${plainFirst ? 'first' : 'second'}`, async () => {
      const messages = plainFirst
        ? [debited('d', timestamp), paid('p', '612345678901', timestamp + 90_000)]
        : [paid('p', '612345678901'), debited('d')]
      for (const message of messages) expect(await applyIncomingSms(message)).toBe(true)
      expect(rows()).toHaveLength(1)
      expect(rows()[0]).toMatchObject({
        amount_paise: 25000,
        direction: 'debit',
        kind: 'spend',
        upi_ref: '612345678901',
        account_last4: '4321',
        balance_after_paise: 1_234_567,
      })
      expect(sqlite.prepare('SELECT merchant, note FROM transactions').get()).toEqual({
        merchant: 'RAMESH KUMAR',
        note: 'RAMESH KUMAR',
      })
      expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
      expect(linkedText(rows()[0]!.id)).toContain('RAMESH KUMAR')
      expect(linkedText(rows()[0]!.id)).toContain('DEBITED')
      expect(sqlite.prepare('SELECT origin_ref FROM transactions').get()).toEqual({
        origin_ref: 'p',
      })
      expect(
        sqlite.prepare(`SELECT message_id FROM sms_enrichments WHERE message_id = 'd'`).get(),
      ).toEqual({ message_id: 'd' })
    })
  }

  it('keeps two payments when one plain debit could belong to either', async () => {
    await applyIncomingSms(paid('p1', '612345678901', timestamp))
    await applyIncomingSms(paid('p2', '612345678902', timestamp + 60_000))
    await applyIncomingSms(debited('d', timestamp + 90_000))
    expect(rows()).toHaveLength(2)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(3)
    expect(
      sqlite
        .prepare(
          `SELECT t.upi_ref AS upi_ref, COUNT(m.message_id) AS n
           FROM transactions t JOIN sms_messages m ON m.transaction_id = t.id
           GROUP BY t.id ORDER BY t.upi_ref`,
        )
        .all(),
    ).toEqual([
      { upi_ref: '612345678901', n: 1 },
      { upi_ref: '612345678902', n: 2 },
    ])
  })

  it('does not merge a plain debit half an hour after the payment', async () => {
    await applyIncomingSms(paid('p', '612345678901'))
    await applyIncomingSms(debited('d', timestamp + 30 * 60 * 1000))
    expect(rows()).toHaveLength(2)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
  })

  it('does not merge a plain debit for a different account', async () => {
    await applyIncomingSms(paid('p', '612345678901'))
    await applyIncomingSms(debited('d', timestamp + 60_000, 'XXXXX59999'))
    expect(rows()).toHaveLength(2)
    expect(
      rows()
        .map((row) => row.account_last4)
        .sort(),
    ).toEqual(['4321', '9999'])
  })

  it('books a GST reversal credit when no original payment matches', async () => {
    expect(
      await applyIncomingSms({
        id: 'gst',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 5.90 has been CREDITED to your account XXXXX54321 on 03/02/2026 towards Reversal of GST on Commission. Total Avail.bal INR 999.99. - Canara Bank',
      }),
    ).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({
      direction: 'credit',
      amount_paise: 590,
      account_last4: '4321',
      kind: 'income',
      balance_after_paise: 99999,
      ignored_at: null,
    })
    expect(
      sqlite.prepare('SELECT confirmed_at FROM transactions').get()!.confirmed_at,
    ).not.toBeNull()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_reversal_links').get()!.n).toBe(0)
  })

  const dr = (id: string, receivedAt = timestamp + 60_000, ref = '612345678904'): IncomingSms => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live',
    body: `Dear Customer, Acct XXXXX54321 Dr. INR 250.00 on 03/02/26 to RAMESH KUMA; UPI: ${ref}; Bal INR 12,345.67-CanaraBank`,
  })

  for (const drFirst of [false, true]) {
    it(`books one payment when the Dr alert arrives ${drFirst ? 'before' : 'after'} the plain debit`, async () => {
      const messages = drFirst
        ? [dr('dr', timestamp), debited('d', timestamp + 60_000)]
        : [debited('d', timestamp), dr('dr', timestamp + 60_000)]
      for (const message of messages) expect(await applyIncomingSms(message)).toBe(true)
      expect(rows()).toHaveLength(1)
      expect(rows()[0]).toMatchObject({
        amount_paise: 25000,
        direction: 'debit',
        kind: 'spend',
        upi_ref: '612345678904',
        account_last4: '4321',
        balance_after_paise: 1_234_567,
      })
      expect(sqlite.prepare('SELECT merchant FROM transactions').get()).toEqual({
        merchant: 'RAMESH KUMA',
      })
      expect(sqlite.prepare('SELECT origin_ref FROM transactions').get()).toEqual({
        origin_ref: 'dr',
      })
      expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
    })
  }

  for (const drFirst of [false, true]) {
    it(`keeps one spend when Dr and paid thru share a reference (${drFirst ? 'Dr' : 'paid'} first)`, async () => {
      const ref = '612345678901'
      const messages = drFirst
        ? [dr('dr', timestamp, ref), paid('p', ref, timestamp + 60_000)]
        : [paid('p', ref), dr('dr', timestamp + 60_000, ref)]
      expect(await applyIncomingSms(messages[0]!)).toBe(true)
      expect(await applyIncomingSms(messages[1]!)).toBe(false)
      expect(rows()).toHaveLength(1)
      expect(rows()[0]).toMatchObject({
        amount_paise: 25000,
        upi_ref: ref,
        account_last4: '4321',
      })
    })
  }

  it('keeps the fuller account tail when the referenced mask is shorter', async () => {
    await applyIncomingSms(debited('d', timestamp, 'XXXX4321'))
    expect(
      await applyIncomingSms({
        ...paid('p', '612345678901', timestamp + 60_000),
        body: 'Rs.250.00 paid thru A/C XX321 on 3-2-26 10:15:22 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
      }),
    ).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ account_last4: '4321', upi_ref: '612345678901' })
  })

  it('keeps a user category, account, and note when the referenced text arrives second', async () => {
    sqlite
      .prepare(
        `INSERT INTO categories (id, name, kind, created_at, updated_at)
         VALUES ('food', 'Food', 'spend', '2026-10-06', '2026-10-06')`,
      )
      .run()
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
         VALUES ('canara', 'Canara', 'bank', '4321', 'canara', '2026-10-06', '2026-10-06')`,
      )
      .run()
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, created_at, updated_at)
         VALUES ('cash', 'Cash', 'cash', '2026-10-06', '2026-10-06')`,
      )
      .run()
    expect(await applyIncomingSms(debited('d', timestamp))).toBe(true)
    sqlite
      .prepare(
        `UPDATE transactions SET category_id = 'food', account_id = 'cash', note = 'rent for February'`,
      )
      .run()
    expect(await applyIncomingSms(paid('p', '612345678901', timestamp + 90_000))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(
      sqlite
        .prepare(
          `SELECT origin_ref, category_id, account_id, note, merchant, upi_ref, account_last4, balance_after_paise
           FROM transactions`,
        )
        .get(),
    ).toEqual({
      origin_ref: 'p',
      category_id: 'food',
      account_id: 'cash',
      note: 'rent for February',
      merchant: 'RAMESH KUMAR',
      upi_ref: '612345678901',
      account_last4: '4321',
      balance_after_paise: 1_234_567,
    })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
    expect(
      sqlite.prepare(`SELECT message_id FROM sms_enrichments WHERE message_id = 'd'`).get(),
    ).toEqual({ message_id: 'd' })
  })

  it('leaves a debit that only mentions reversal in review', async () => {
    expect(
      await applyIncomingSms({
        id: 'cashback',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 50.00 has been DEBITED to your account XXXXX54321 towards reversal of cashback. - Canara Bank',
      }),
    ).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({
      kind: 'unknown',
      direction: 'debit',
      amount_paise: 5000,
      ignored_at: null,
    })
    expect(sqlite.prepare('SELECT confirmed_at FROM transactions').get()!.confirmed_at).toBeNull()
  })

  it('does not book a reversal credit after a failed debit of the same amount', async () => {
    expect(
      await applyIncomingSms({
        id: 'failed-pay',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'Payment of Rs.50.00 debited from A/c XX4321 at SHOP failed.',
      }),
    ).toBe(false)
    expect(
      sqlite
        .prepare(`SELECT outcome, json_extract(parsed_json, '$.reason') AS reason FROM sms_events`)
        .get(),
    ).toEqual({ outcome: 'ignore', reason: 'failed' })
    expect(
      await applyIncomingSms({
        id: 'back',
        receivedAt: timestamp + 60_000,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'An amount of INR 50.00 has been CREDITED to your account XXXXX54321 on 03/02/2026 towards Reversal of the charge. Total Avail.bal INR 100.00. - Canara Bank',
      }),
    ).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({
      kind: 'unknown',
      direction: 'credit',
      amount_paise: 5000,
    })
    expect(sqlite.prepare('SELECT confirmed_at FROM transactions').get()!.confirmed_at).toBeNull()
  })

  it('re-parses an old deposit notice on reload and drops the stale review', async () => {
    const body =
      'Dear Customer, Your term Deposit XXX123/4 of INR 5,000.00 in Branch MG ROAD, PUNE is maturing on 15-JAN-26. We are offering best deposit rates. Kindly visit your branch to renew your deposit. Assuring you best of our services. -Canara Bank'
    const stale = JSON.stringify({
      outcome: 'review',
      institution: 'canara',
      amountPaise: 500000,
      direction: null,
      accountLast4: null,
      counterpartyLast4: null,
      merchant: null,
      instrument: null,
      upiRef: null,
      balanceAfterPaise: null,
      creditCard: false,
    })
    expect(readParsedEvent(stale, 'VM-CANBNK-S', body, 1).outcome).toBe('ignore')
    expect(readParsedEvent(stale, 'VM-CANBNK-S', body, null).outcome).toBe('ignore')
    expect(readParsedEvent(stale, 'VM-CANBNK-S', body, SMS_PARSER_VERSION).outcome).toBe('review')
    sqlite
      .prepare(
        `INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome, parsed_json, parser_version)
         VALUES ('old-notice', 'VM-CANBNK-S', ?, ?, 'inbox', 'review', ?, 1)`,
      )
      .run(body, timestamp, stale)
    sqlite
      .prepare(
        `INSERT INTO transactions (
           id, amount_paise, direction, kind, origin, origin_ref,
           received_at, created_at, updated_at, confidence
         ) VALUES (
           'stale', 500000, 'debit', 'unknown', 'sms', 'old-notice',
           '2026-10-06T05:00:00.000Z', '2026-10-06', '2026-10-06', 'low'
         )`,
      )
      .run()
    sqlite
      .prepare(
        `INSERT INTO sms_messages (message_id, transaction_id) VALUES ('old-notice', 'stale')`,
      )
      .run()
    await replaceSmsLedger(
      [
        {
          id: 'old-notice',
          sender: 'VM-CANBNK-S',
          body,
          receivedAt: timestamp,
          source: 'inbox',
        },
      ],
      () => {},
    )
    expect(rows()).toHaveLength(0)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(0)
    expect(
      sqlite
        .prepare('SELECT outcome, parser_version FROM sms_events WHERE message_id = ?')
        .get('old-notice'),
    ).toEqual({ outcome: 'ignore', parser_version: SMS_PARSER_VERSION })
    // The reload rewrote the stored snapshot itself, so later reads need no re-parse.
    expect(
      sqlite
        .prepare(`SELECT json_extract(parsed_json, '$.reason') AS reason FROM sms_events`)
        .get(),
    ).toEqual({ reason: 'not_transaction' })
  })
})

describe('review fixes: replay storage, promotion, phantom reversals', () => {
  const canaraPaid = (id: string, receivedAt: number, tail = 'RAMESH KUMAR') => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live' as const,
    body: `Rs.250.00 paid thru A/C XX4321 on 3-2-26 10:15:22 to ${tail}, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank`,
  })
  const canaraPlain = (id: string, receivedAt = timestamp): IncomingSms => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live',
    body: 'An amount of INR 250.00 has been DEBITED to your account XXXXX54321 on 03/02/2026. Total Avail.bal INR 12,345.67.Dial 1930 to report cyber fraud - Canara Bank',
  })
  function seedCanara(): void {
    for (const [id, type, last4, icon] of [
      ['canara', 'bank', '4321', 'canara'],
      ['icici', 'bank', '2222', 'icici'],
      ['cash', 'cash', null, null],
    ]) {
      sqlite
        .prepare(
          `INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, '2026-10-06', '2026-10-06')`,
        )
        .run(id!, id!, type!, last4 ?? null, icon ?? null)
    }
  }

  it('does not store OTPs, balance notices or promos on a reload', async () => {
    const otp = {
      id: 'otp',
      sender: 'VM-HDFCBK-S',
      source: 'inbox' as const,
      receivedAt: timestamp,
      body: 'OTP 482913 for txn of Rs.5,000.00 at SHOP. Do not share.',
    }
    const balance = {
      id: 'bal',
      sender: 'VM-CANBNK-S',
      source: 'inbox' as const,
      receivedAt: timestamp + 1,
      body: 'Acct XXXXX54321 Bal INR 9,876.54 Cr as on 03-02-26 -Canara Bank',
    }
    const promo = {
      id: 'promo',
      sender: 'VM-HDFCBK-S',
      source: 'inbox' as const,
      receivedAt: timestamp + 2,
      body: 'Get a home loan of up to Rs. 2 Cr on A/c XX1111. T&C apply.',
    }
    const failed = {
      id: 'failed',
      sender: 'VM-CANBNK-S',
      source: 'inbox' as const,
      receivedAt: timestamp + 3,
      body: 'Payment of Rs.50.00 debited from A/c XX4321 at SHOP failed.',
    }
    await replaceSmsLedger(
      [otp, balance, promo, failed, { ...debit('d'), source: 'inbox' }],
      () => {},
    )
    expect(sqlite.prepare('SELECT message_id FROM sms_events ORDER BY message_id').all()).toEqual([
      { message_id: 'd' },
      { message_id: 'failed' },
    ])
    expect(await seenSmsBody(state.db as SQLiteDatabase, otp.body)).toBe(false)
    expect(rows()).toHaveLength(1)
  })

  it('keeps the user edits when the referenced text is promoted, through a later refresh', async () => {
    seedCanara()
    sqlite
      .prepare(
        `INSERT INTO categories (id, name, kind, created_at, updated_at)
         VALUES ('food', 'Food', 'spend', '2026-10-06', '2026-10-06')`,
      )
      .run()
    sqlite
      .prepare(
        `INSERT INTO labels (id, name, created_at, updated_at)
         VALUES ('lbl-home', 'home', '2026-10-06', '2026-10-06')`,
      )
      .run()
    expect(await applyIncomingSms(canaraPlain('d'))).toBe(true)
    const id = rows()[0]!.id
    // What the editor writes: the row, its labels, and overrides on each linked text.
    sqlite
      .prepare(`UPDATE transactions SET category_id = 'food', note = 'Rent' WHERE id = ?`)
      .run(id)
    sqlite
      .prepare(`INSERT INTO transaction_labels (transaction_id, label_id) VALUES (?, 'lbl-home')`)
      .run(id)
    sqlite
      .prepare(
        `UPDATE sms_enrichments SET override_name = 'Rent', name_set = 1,
           override_category_id = 'food', category_set = 1,
           override_labels_json = '{"overrideIds":["lbl-home"]}', override_kind = 'spend',
           override_ignored = 0, catalogue_version = 0
         WHERE message_id = 'd'`,
      )
      .run()
    expect(await applyIncomingSms(canaraPaid('p', timestamp + 90_000))).toBe(true)
    const expected = { origin_ref: 'p', note: 'Rent', category_id: 'food', kind: 'spend' }
    const read = () =>
      sqlite.prepare('SELECT origin_ref, note, category_id, kind FROM transactions').get()
    expect(read()).toEqual(expected)
    expect(
      sqlite
        .prepare('SELECT override_name, override_kind FROM sms_enrichments WHERE message_id = ?')
        .get('p'),
    ).toEqual({ override_name: 'Rent', override_kind: 'spend' })
    // A catalogue bump re-projects from the primary (referenced) text.
    sqlite.prepare('UPDATE sms_enrichments SET catalogue_version = 0').run()
    await refreshSmsEnrichmentInTransaction(state.db as SQLiteDatabase)
    expect(read()).toEqual(expected)
    expect(sqlite.prepare('SELECT label_id FROM transaction_labels').all()).toEqual([
      { label_id: 'lbl-home' },
    ])
  })

  it('turns an unedited plain spend into a transfer when the referenced text names a saved account', async () => {
    seedCanara()
    expect(await applyIncomingSms(canaraPlain('d'))).toBe(true)
    expect(rows()[0]).toMatchObject({ kind: 'spend', account_id: 'canara' })
    expect(await applyIncomingSms(canaraPaid('p', timestamp + 90_000, 'A/c XX2222'))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({
      kind: 'transfer',
      direction: 'debit',
      account_id: 'canara',
      counterparty_account_id: 'icici',
      account_last4: '4321',
      counterparty_last4: '2222',
      upi_ref: '612345678901',
    })
  })

  it("lets a rule's account win over the plain alert's linked account on promotion", async () => {
    seedCanara()
    await saveUserSmsRules([
      { when: { merchantContains: ['ramesh'] }, then: { action: 'label', accountId: 'cash' } },
    ])
    expect(await applyIncomingSms(canaraPlain('d'))).toBe(true)
    expect(rows()[0]!.account_id).toBe('canara')
    expect(await applyIncomingSms(canaraPaid('p', timestamp + 90_000))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]!.account_id).toBe('cash')
  })

  it("moves the rule account's provenance to the promoted text, so removing the rule reverts it", async () => {
    seedCanara()
    await saveUserSmsRules([
      { when: { merchantContains: ['ramesh'] }, then: { action: 'label', accountId: 'cash' } },
    ])
    await applyIncomingSms(canaraPlain('d'))
    await applyIncomingSms(canaraPaid('p', timestamp + 90_000))
    expect(rows()[0]).toMatchObject({ origin_ref: 'p', account_id: 'cash' })
    const snapshot = (message: string) =>
      JSON.parse(
        (
          sqlite
            .prepare('SELECT result_json FROM sms_enrichments WHERE message_id = ?')
            .get(message) as { result_json: string }
        ).result_json,
      )
    expect(snapshot('p').ruleAccount).toEqual({ id: 'cash', baseId: 'canara' })
    expect(snapshot('d').ruleAccount).toBeUndefined()
    await saveUserSmsRules([])
    expect(rows()[0]!.account_id).toBe('canara')
  })

  it('keeps the account the person picked on the plain alert when its reference is promoted', async () => {
    seedCanara()
    await applyIncomingSms(canaraPlain('d'))
    const row = (await loadTransactions()).find((item) => item.id === rows()[0]!.id)!
    await updateTransaction({ ...row, accountId: 'cash' })
    expect(rows()[0]!.account_id).toBe('cash')
    await applyIncomingSms(canaraPaid('p', timestamp + 90_000))
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ origin_ref: 'p', account_id: 'cash' })
    // A rule added later cannot move a manual account, through a refresh or a replay.
    await saveUserSmsRules([
      { when: { merchantContains: ['ramesh'] }, then: { action: 'label', accountId: 'icici' } },
    ])
    sqlite.prepare('UPDATE sms_enrichments SET catalogue_version = 0').run()
    await refreshSmsEnrichmentInTransaction(state.db as SQLiteDatabase)
    expect(rows()[0]!.account_id).toBe('cash')
    await replaceSmsLedger([canaraPlain('d'), canaraPaid('p', timestamp + 90_000)], () => {})
    expect(rows()).toHaveLength(1)
    expect(rows()[0]!.account_id).toBe('cash')
  })

  const reversal = (id: string, receivedAt: number, amount = '50.00'): IncomingSms => ({
    id,
    receivedAt,
    source: 'live',
    sender: 'VM-CANBNK-S',
    body: `An amount of INR ${amount} has been CREDITED to your account XXXXX54321 on 03/02/2026 towards Reversal of the charge. Total Avail.bal INR 100.00. - Canara Bank`,
  })

  it('does not book a reversal credit after a rule-ignored debit of the same amount', async () => {
    await saveUserSmsRules([{ when: { merchantContains: ['shop'] }, then: { action: 'ignore' } }])
    expect(
      await applyIncomingSms({
        id: 'ignored-pay',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'Rs.50.00 debited from A/c XX4321 at SHOP.',
      }),
    ).toBe(false)
    expect(sqlite.prepare('SELECT outcome FROM sms_events').get()).toEqual({ outcome: 'ignored' })
    expect(await applyIncomingSms(reversal('back', timestamp + 60_000))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'unknown', direction: 'credit', amount_paise: 5000 })
  })

  it('sends a booked reversal credit back to review when its failed debit arrives later', async () => {
    expect(await applyIncomingSms(reversal('back', timestamp))).toBe(true)
    expect(rows()[0]).toMatchObject({ kind: 'income', amount_paise: 5000 })
    expect(
      await applyIncomingSms({
        id: 'failed-pay',
        receivedAt: timestamp + 60_000,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'Payment of Rs.50.00 debited from A/c XX4321 at SHOP failed.',
      }),
    ).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'unknown', direction: 'credit', amount_paise: 5000 })
    expect(sqlite.prepare('SELECT confirmed_at FROM transactions').get()!.confirmed_at).toBeNull()
  })

  it('reads the failed amount at a currency mark, not inside a word', async () => {
    expect(
      await applyIncomingSms({
        id: 'failed-pay',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-CANBNK-S',
        body: 'Payment for 3 users 50.00 debited from A/c XX4321 of Rs.70.00 failed.',
      }),
    ).toBe(false)
    expect(await applyIncomingSms(reversal('back', timestamp + 60_000))).toBe(true)
    expect(rows()[0]).toMatchObject({ kind: 'income', amount_paise: 5000 })
  })

  it('saves a credit-card reversal account as a card on backfill', async () => {
    const body = 'Rs 500.00 reversed to your HDFC Bank Credit Card XX4444 on 03-02-26.'
    sqlite
      .prepare(
        `INSERT INTO sms_events (message_id, sender, body, received_at, source, outcome)
         VALUES ('cc', 'VM-HDFCBK-S', ?, ?, 'live', 'review')`,
      )
      .run(body, timestamp)
    sqlite
      .prepare(
        `INSERT INTO transactions (
           id, amount_paise, direction, kind, origin, origin_ref, account_last4,
           received_at, created_at, updated_at, confidence
         ) VALUES ('cc-row', 50000, 'credit', 'unknown', 'sms', 'cc', '4444',
           '2026-10-06T05:00:00.000Z', '2026-10-06', '2026-10-06', 'low')`,
      )
      .run()
    sqlite
      .prepare(`INSERT INTO sms_messages (message_id, transaction_id) VALUES ('cc', 'cc-row')`)
      .run()
    expect(await backfillSmsAccounts()).toBe(true)
    expect(sqlite.prepare(`SELECT type, last4 FROM accounts WHERE last4 = '4444'`).get()).toEqual({
      type: 'credit_card',
      last4: '4444',
    })
  })
})

describe('SBM Bank India', () => {
  const credit =
    'Your account XX4821 is credited with INR 7500.00 on 14-10-2026. Info:SBM_UPI_4BC12345678A9DDEEFF123A.The Curr bal is  12345.67. SBM BANK (INDIA).'
  const debit =
    'Your account XXXXXXXXXX4821 is debited with INR 1234.56. on 2026-10-15 11:22:33 infor :112233/612345678901/00000000/POSISS/LAKESIDE CAFE. The curr bal is INR 4321.09. If not initiated at your end, click on the given link to raise a dispute\nhttps://retail.sbm.bank.in/mfmbs/ib/onlineDispute.jsp?number=aB1cDe2345\nSBM BANK (INDIA).'

  it('links a credit and a debit on the same account to one account', async () => {
    await applyIncomingSms({
      id: 'sbm-credit',
      receivedAt: timestamp,
      source: 'live',
      sender: 'BP-SBMIND-S',
      body: credit,
    })
    await applyIncomingSms({
      id: 'sbm-debit',
      receivedAt: timestamp + 60_000,
      source: 'live',
      sender: 'CP-SBMIND-S',
      body: debit,
    })
    const booked = rows()
    expect(booked).toHaveLength(2)
    expect(booked.every((row) => row.account_last4 === '4821' && row.account_id)).toBe(true)
    expect(new Set(booked.map((row) => row.account_id)).size).toBe(1)
    expect(sqlite.prepare('SELECT last4, type, icon_key FROM accounts').all()).toEqual([
      { last4: '4821', type: 'bank', icon_key: null },
    ])
  })
})

describe('review fixes: promotion, reversal reviews, rule short-circuits', () => {
  const paid = (id: string, receivedAt: number, ref = '612345678901'): IncomingSms => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live',
    body: `Rs.250.00 paid thru A/C XX4321 on 3-2-26 10:15:22 to RAMESH KUMAR, UPI Ref ${ref}. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank`,
  })
  const plain = (id: string, receivedAt: number): IncomingSms => ({
    id,
    receivedAt,
    sender: 'VM-CANBNK-S',
    source: 'live',
    body: 'An amount of INR 250.00 has been DEBITED to your account XXXXX54321 on 03/02/2026. Total Avail.bal INR 12,345.67.Dial 1930 to report cyber fraud - Canara Bank',
  })

  it('keeps one row when the plain alert the user made a transfer meets its reference, live and on reload', async () => {
    sqlite
      .prepare(
        `INSERT INTO accounts (id, name, type, last4, icon_key, created_at, updated_at)
         VALUES ('canara', 'canara', 'bank', '4321', 'canara', '2026-10-06', '2026-10-06'),
                ('cash', 'cash', 'cash', NULL, NULL, '2026-10-06', '2026-10-06')`,
      )
      .run()
    const messages = [plain('d', timestamp), paid('p', timestamp + 90_000)]
    expect(await applyIncomingSms(messages[0]!)).toBe(true)
    const id = rows()[0]!.id
    // What the editor writes when the user sets the type to a transfer into cash.
    sqlite
      .prepare(
        `UPDATE transactions SET kind = 'transfer', counterparty_account_id = 'cash' WHERE id = ?`,
      )
      .run(id)
    sqlite.prepare(`UPDATE sms_enrichments SET override_kind = 'transfer'`).run()
    expect(await applyIncomingSms(messages[1]!)).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'transfer', upi_ref: '612345678901' })
    await replaceSmsLedger(messages, () => {})
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'transfer', upi_ref: '612345678901' })
  })

  it('does not let a broad rule category on the plain alert replace the payee rule', async () => {
    await saveUserSmsRules([
      {
        when: { bodyContains: 'DEBITED to your account' },
        then: { action: 'label', category: 'Misc' },
      },
      { when: { merchantContains: ['ramesh'] }, then: { action: 'label', category: 'Rent' } },
    ])
    expect(await applyIncomingSms(plain('d', timestamp))).toBe(true)
    expect(await applyIncomingSms(paid('p', timestamp + 90_000))).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(
      sqlite
        .prepare(
          'SELECT c.name AS name FROM transactions t JOIN categories c ON c.id = t.category_id',
        )
        .get(),
    ).toEqual({ name: 'Rent' })
  })

  it('stores an unmatched credit-card reversal as a credit, not a debit', async () => {
    expect(
      await applyIncomingSms({
        id: 'cc-rev',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs 500.00 reversed to your HDFC Bank Credit Card XX4444 on 03-02-26.',
      }),
    ).toBe(true)
    expect(rows()[0]).toMatchObject({ kind: 'unknown', direction: 'credit', amount_paise: 50_000 })
  })

  it('voids the debit a referenced reversal names even when a rule reviews the text', async () => {
    await saveUserSmsRules([{ when: { bodyContains: 'reversed' }, then: { action: 'review' } }])
    expect(
      await applyIncomingSms({
        id: 'buy',
        receivedAt: timestamp,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 debited from A/c XX1111 at CAFE. Ref 123456789012.',
      }),
    ).toBe(true)
    expect(
      await applyIncomingSms({
        id: 'back',
        receivedAt: timestamp + 1000,
        source: 'live',
        sender: 'VM-HDFCBK-S',
        body: 'Rs.500.00 reversed to A/c XX1111. Ref 123456789012.',
      }),
    ).toBe(true)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]!.ignored_at).not.toBeNull()
  })

  it('does not count a text a rule ignored as booked on reload', async () => {
    await saveUserSmsRules([{ when: { merchantContains: ['shop'] }, then: { action: 'ignore' } }])
    const reversal: IncomingSms = {
      id: 'back',
      receivedAt: timestamp,
      source: 'inbox',
      sender: 'VM-CANBNK-S',
      body: 'An amount of INR 50.00 has been CREDITED to your account XXXXX54321 on 03/02/2026 towards Reversal of the charge. Total Avail.bal INR 100.00. - Canara Bank',
    }
    const ignored: IncomingSms = {
      id: 'ignored-pay',
      receivedAt: timestamp + 60_000,
      source: 'inbox',
      sender: 'VM-CANBNK-S',
      body: 'Rs.50.00 debited from A/c XX4321 at SHOP.',
    }
    expect(await replaceSmsLedger([reversal, ignored], () => {})).toBe(1)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'unknown', direction: 'credit' })
  })

  it('pairs a transfer leg whose reference an ignored row already holds, without a unique-index failure', async () => {
    sqlite
      .prepare(
        `INSERT INTO transactions (
           id, amount_paise, direction, kind, origin, origin_ref, upi_ref,
           received_at, created_at, updated_at, confidence, confirmed_at, ignored_at
         ) VALUES ('old', 500000, 'debit', 'spend', 'sms', 'old-msg', '123456789012',
           '2026-10-06T04:00:00.000Z', '2026-10-06', '2026-10-06', 'high', '2026-10-06', '2026-10-06')`,
      )
      .run()
    expect(await applyIncomingSms(credit('c'))).toBe(true)
    expect(await applyIncomingSms(debit('d', '123456789012', timestamp + 2000))).toBe(true)
    const booked = rows().filter((row) => row.id !== 'old')
    expect(booked).toHaveLength(1)
    expect(booked[0]).toMatchObject({ kind: 'transfer', amount_paise: 500_000 })
  })
})

describe('deleted SMS transactions', () => {
  const cafe = (id: string, receivedAt: number): IncomingSms => ({
    id,
    receivedAt,
    sender: 'VM-HDFCBK-S',
    source: 'live',
    body: `Rs.500.00 debited from A/c XX1111 at CAFE ${id.toUpperCase()}.`,
  })
  const saved = () =>
    sqlite
      .prepare(
        'SELECT message_id AS id, sender, body, received_at AS receivedAt, source FROM sms_events',
      )
      .all() as unknown as IncomingSms[]

  it('does not book a deleted text again on a reload', async () => {
    await applyIncomingSms(cafe('a', timestamp))
    await applyIncomingSms(cafe('b', timestamp + 60 * 60_000))
    const origins = () =>
      sqlite.prepare('SELECT origin_ref FROM transactions ORDER BY origin_ref').all() as {
        origin_ref: string
      }[]
    const deleted = sqlite.prepare("SELECT id FROM transactions WHERE origin_ref = 'a'").get() as {
      id: string
    }
    await deleteTransactions([deleted.id])
    expect(rows()).toHaveLength(1)

    await replaceSmsLedger(saved(), () => {})
    expect(origins().map((row) => row.origin_ref)).toEqual(['b'])
    // The text is still saved, so the same message arriving again is not booked either.
    expect(await applyIncomingSms(cafe('a', timestamp))).toBe(false)
    expect(rows()).toHaveLength(1)
  })

  it('keeps every text of a merged payment out after a delete', async () => {
    const paid: IncomingSms = {
      id: 'p',
      receivedAt: timestamp,
      sender: 'VM-CANBNK-S',
      source: 'live',
      body: 'Rs.250.00 paid thru A/C XX4321 on 3-2-26 10:15:22 to RAMESH KUMAR, UPI Ref 612345678901. If not done, SMS BLOCKUPI to 9901771222.-Canara Bank',
    }
    const plain: IncomingSms = {
      id: 'd',
      receivedAt: timestamp + 60_000,
      sender: 'VM-CANBNK-S',
      source: 'live',
      body: 'An amount of INR 250.00 has been DEBITED to your account XXXXX54321 on 03/02/2026. Total Avail.bal INR 12,345.67.Dial 1930 to report cyber fraud - Canara Bank',
    }
    await applyIncomingSms(paid)
    await applyIncomingSms(plain)
    expect(rows()).toHaveLength(1)
    await deleteTransactions([rows()[0]!.id])

    await replaceSmsLedger(saved(), () => {})
    expect(rows()).toHaveLength(0)
  })
})

describe('transaction date written in the text', () => {
  const day = 24 * 60 * 60 * 1000
  const stamp = (d: Date) => {
    const p = (n: number) => String(n).padStart(2, '0')
    return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`
  }
  // Arrival is mid-day local time; the text names a date three days earlier.
  const arrivedAt = new Date(2026, 9, 20, 12, 0, 0).getTime()
  const writtenDay = new Date(2026, 9, 17)
  const written = stamp(writtenDay)
  const backdated = (id: string, ref = '', receivedAt = arrivedAt): IncomingSms => ({
    ...debit(id, ref, receivedAt),
    body: `Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222 on ${written}. IMPS.${ref ? ` Ref ${ref}.` : ''}`,
  })
  const storedAt = () =>
    (sqlite.prepare('SELECT received_at FROM transactions').all() as { received_at: string }[]).map(
      (r) => r.received_at,
    )

  it('books under the written date, keeps the arrival clock and the event time', async () => {
    await applyIncomingSms(backdated('d'))
    const [at] = storedAt()
    const row = new Date(at!)
    expect(stamp(row)).toBe(written)
    expect(row.getHours()).toBe(12)
    expect(sqlite.prepare('SELECT received_at FROM sms_events').get()).toEqual({
      received_at: arrivedAt,
    })
  })

  it('shows a backdated row under the written date', async () => {
    await applyIncomingSms(backdated('d'))
    const from = new Date(2026, 9, 17).toISOString()
    const to = new Date(2026, 9, 18).toISOString()
    const hit = sqlite
      .prepare('SELECT COUNT(*) AS n FROM transactions WHERE received_at >= ? AND received_at < ?')
      .get(from, to)!.n
    expect(hit).toBe(1)
  })

  it('keeps arrival time when the text has no date', async () => {
    await applyIncomingSms(debit('d', '', arrivedAt))
    expect(storedAt()).toEqual([new Date(arrivedAt).toISOString()])
  })

  it('keeps arrival time for a date older than a month', async () => {
    await applyIncomingSms({
      ...debit('d', '', arrivedAt),
      body: `Rs.5,000.00 debited from A/c XX1111 on ${stamp(new Date(arrivedAt - 45 * day))}.`,
    })
    expect(storedAt()).toEqual([new Date(arrivedAt).toISOString()])
  })

  it('still pairs a backdated debit with its credit leg arriving 2 minutes later', async () => {
    seedAccounts()
    await applyIncomingSms(backdated('d'))
    await applyIncomingSms(credit('c', '', arrivedAt + 2 * 60 * 1000))
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ kind: 'transfer' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
    expect(stamp(new Date(storedAt()[0]!))).toBe(written)
  })

  it('pairs when the credit leg arrives first and the debit is backdated', async () => {
    seedAccounts()
    await applyIncomingSms(credit('c', '', arrivedAt))
    await applyIncomingSms(backdated('d', '', arrivedAt + 60 * 1000))
    expect(rows()).toHaveLength(1)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages').get()!.n).toBe(2)
    // The later leg wrote the date, so the row takes it.
    expect(stamp(new Date(storedAt()[0]!)).slice(0, 10)).toBe(written.slice(0, 10))
  })

  it('does not pair a backdated row with a credit that arrives long after the text', async () => {
    seedAccounts()
    await applyIncomingSms(backdated('d'))
    await applyIncomingSms(credit('c', '', arrivedAt + 3 * day))
    expect(rows()).toHaveLength(2)
  })

  it('links a reversal to a backdated original', async () => {
    await applyIncomingSms({
      ...debit('purchase', '123456789012', arrivedAt),
      body: `Rs.500.00 debited from A/c XX1111 at CAFE on ${written}. Ref 123456789012.`,
    })
    await applyIncomingSms({
      ...debit('return', '123456789012', arrivedAt + 1000),
      body: 'Rs.500.00 reversed to A/c XX1111. Ref 123456789012.',
    })
    expect(rows()).toHaveLength(1)
    expect(rows()[0]!.ignored_at).not.toBeNull()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_reversal_links').get()!.n).toBe(1)
  })

  it('gives the same ledger when the saved texts are replayed twice', async () => {
    seedAccounts()
    await applyIncomingSms(backdated('d'))
    await applyIncomingSms(credit('c', '', arrivedAt + 2 * 60 * 1000))
    await applyIncomingSms({
      ...debit('x', '', arrivedAt + day),
      body: 'Rs.70.00 debited from A/c XX1111 at CAFE.',
    })
    const ledger = () =>
      sqlite
        .prepare(
          `SELECT m.message_id, t.kind, t.received_at FROM sms_messages m
           JOIN transactions t ON t.id = m.transaction_id ORDER BY m.message_id`,
        )
        .all()
    const saved = () =>
      sqlite
        .prepare(
          'SELECT message_id AS id, sender, body, received_at AS receivedAt, source FROM sms_events',
        )
        .all() as unknown as IncomingSms[]
    const first = ledger()
    await replaceSmsLedger(saved(), () => {})
    const second = ledger()
    await replaceSmsLedger(saved(), () => {})
    expect(ledger()).toEqual(second)
    expect(second).toEqual(first)
    expect(rows()).toHaveLength(2)
  })
})
