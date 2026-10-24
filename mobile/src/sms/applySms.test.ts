/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL } from '../db/schema'
import { saveUserSmsRules } from '../db/smsRules'
import { deleteAccounts, mergeAccounts } from '../db/accounts'
import { applyIncomingSms } from './applySms'
import { latestShortcutEventAt, seenSmsBody } from './events'
import { clauseToRule } from './ruleClause'
import type { IncomingSms } from './capture'
import { SMS_UNREFERENCED_PAIR_WINDOW_MS } from './matchWindow'
import { replaceSmsLedger } from './reloadLedger'
import { backfillSmsAccounts } from './linkAccounts'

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

  it('reports the newest Shortcut text only', async () => {
    const db = state.db as SQLiteDatabase
    expect(await latestShortcutEventAt(db)).toBeNull()
    await applyIncomingSms(debit('live-only'))
    expect(await latestShortcutEventAt(db)).toBeNull()
    const run = { ...spend(), sender: '', source: 'shortcut' as const }
    await applyIncomingSms({ ...run, id: 'sms:first' })
    await applyIncomingSms({
      ...run,
      id: 'sms:later',
      receivedAt: run.receivedAt + 24 * 60 * 60 * 1000,
    })
    expect(await latestShortcutEventAt(db)).toBe(run.receivedAt + 24 * 60 * 60 * 1000)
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
