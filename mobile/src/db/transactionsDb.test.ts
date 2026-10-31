/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IncomingSms } from '../sms/capture'
import { applyIncomingSms } from '../sms/applySms'
import { CURRENT_SCHEMA_SQL, SEED_CATEGORIES } from './schema'
import { refreshSmsEnrichment } from './smsEnrichment'
import {
  latestReviewAt,
  latestTransactionMonth,
  loadTransactionById,
  setTransactionsConfirmed,
  setTransactionsIgnored,
  updateTransaction,
} from './transactions'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('./client', () => ({
  getDb: async () => state.db,
  trackDbWork: <T>(fn: () => Promise<T>) => fn(),
}))

let sqlite: DatabaseSync
let db: SQLiteDatabase

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys=ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  for (const category of SEED_CATEGORIES) {
    sqlite
      .prepare(
        `INSERT INTO categories
      (id,name,emoji,kind,created_at,updated_at) VALUES (?,?,?,'spend','2026-10-01','2026-10-01')`,
      )
      .run(category.id, category.name, category.emoji)
  }
  sqlite.exec(`INSERT INTO accounts (id,name,type,last4,created_at,updated_at) VALUES
    ('from','Bank','bank','1234','2026-10-01','2026-10-01'),
    ('to','Wallet','wallet','5678','2026-10-01','2026-10-01');`)
  const adapter = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
    withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN')
      try {
        await task(db)
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  db = adapter as unknown as SQLiteDatabase
  state.db = db
})

afterEach(() => sqlite.close())

function spend(id: string, merchant = 'ZOMATO LIMITED'): IncomingSms {
  return {
    id,
    sender: 'VM-HDFCBK-S',
    source: 'live',
    receivedAt: Date.parse('2026-10-06T05:00:00Z') + Number(id.replace(/\D/g, '') || 0) * 1000,
    body: `Rs.500.00 spent on HDFC Bank Credit Card XX1111 at ${merchant}.`,
  }
}

function reviewText(id: string): IncomingSms {
  return {
    ...spend(id),
    sender: 'VM-ICICIT-S',
    body: 'Transaction of Rs.500.00 on ICICI Bank A/c XX321. UPI Ref 123456789012.',
  }
}

async function entry(message: IncomingSms) {
  const id = sqlite
    .prepare('SELECT transaction_id FROM sms_messages WHERE message_id=?')
    .get(message.id) as { transaction_id: string } | undefined
  if (!id) throw new Error(`no transaction for ${message.id}`)
  return (await loadTransactionById(id.transaction_id))!
}

function pins() {
  return sqlite
    .prepare(
      `SELECT message_id, override_name, name_set, override_category_id, category_set,
    override_labels_json, override_kind, override_ignored
    FROM sms_enrichments ORDER BY message_id`,
    )
    .all()
}

function stamp(id: string) {
  return sqlite
    .prepare('SELECT ignored_at, confirmed_at, updated_at, kind, note FROM transactions WHERE id=?')
    .get(id) as {
    ignored_at: string | null
    confirmed_at: string | null
    updated_at: string
    kind: string
    note: string | null
  }
}

function insertManual(id: string, ignoredAt: string | null, confirmedAt: string | null) {
  sqlite
    .prepare(
      `INSERT INTO transactions (
      id, amount_paise, direction, kind, origin, received_at, created_at, updated_at,
      note, confidence, confirmed_at, ignored_at
    ) VALUES (?, 15000, 'debit', 'spend', 'manual', '2026-10-08T01:00:00.000Z', '2026-10-08', '2026-10-08T01:00:00.000Z',
      ?, 'high', ?, ?)`,
    )
    .run(id, id, confirmedAt, ignoredAt)
}

describe('setTransactionsIgnored', () => {
  it('does nothing for an empty selection', async () => {
    insertManual('open', null, '2026-10-08T01:00:00.000Z')
    await setTransactionsIgnored([], true)
    expect(stamp('open')).toMatchObject({
      ignored_at: null,
      updated_at: '2026-10-08T01:00:00.000Z',
    })
  })

  it('ignores and unignores manual and SMS rows without a merchant rule', async () => {
    const booked = spend('booked')
    const other = spend('other', 'SWIGGY LIMITED')
    await applyIncomingSms(booked)
    await applyIncomingSms(other)
    insertManual('open', null, '2026-10-08T01:00:00.000Z')
    insertManual('hidden', '2026-10-02T00:00:00.000Z', '2026-10-08T01:00:00.000Z')
    const bookedRow = await entry(booked)
    const otherRow = await entry(other)
    const beforePins = pins()

    await setTransactionsIgnored([bookedRow.id, 'open', 'missing'], true)

    expect(await loadTransactionById('open')).toMatchObject({ ignored: true, confirmed: true })
    expect(await entry(booked)).toMatchObject({
      ignored: true,
      confirmed: true,
      note: bookedRow.note,
      kind: bookedRow.kind,
      amountPaise: bookedRow.amountPaise,
    })
    expect(await entry(other)).toEqual(otherRow)
    expect(stamp('hidden')).toMatchObject({
      ignored_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-08T01:00:00.000Z',
    })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()).toEqual(
      { n: 0 },
    )
    const bookedPin = pins().find(
      (row) => (row as { message_id: string }).message_id === 'booked',
    ) as {
      override_kind: string | null
      override_ignored: number | null
      name_set: number
    }
    expect(bookedPin).toMatchObject({ override_ignored: 1, override_kind: null, name_set: 0 })
    expect(pins().filter((row) => (row as { message_id: string }).message_id !== 'booked')).toEqual(
      beforePins.filter((row) => (row as { message_id: string }).message_id !== 'booked'),
    )

    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(booked)).toMatchObject({
      ignored: true,
      kind: bookedRow.kind,
      note: bookedRow.note,
    })
    expect(await entry(other)).toEqual(otherRow)

    await setTransactionsIgnored([bookedRow.id, 'open'], false)
    expect(await loadTransactionById('open')).toMatchObject({ ignored: false, confirmed: true })
    expect(await entry(booked)).toMatchObject({ ignored: false, confirmed: true })
    expect(
      pins().find((row) => (row as { message_id: string }).message_id === 'booked'),
    ).toMatchObject({
      override_ignored: 0,
      override_kind: null,
    })
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(booked)).toMatchObject({
      ignored: false,
      confirmed: true,
      kind: bookedRow.kind,
    })
  })

  it('keeps an already ignored timestamp and leaves other columns alone', async () => {
    insertManual('hidden', '2026-10-02T00:00:00.000Z', '2026-10-01T00:00:00.000Z')
    await setTransactionsIgnored(['hidden'], true)
    expect(stamp('hidden')).toEqual({
      ignored_at: '2026-10-02T00:00:00.000Z',
      confirmed_at: '2026-10-01T00:00:00.000Z',
      updated_at: '2026-10-08T01:00:00.000Z',
      kind: 'spend',
      note: 'hidden',
    })
  })

  it('takes a review row out of the queue without booking it', async () => {
    const message = reviewText('review')
    await applyIncomingSms(message)
    const before = await entry(message)
    expect(before).toMatchObject({ confirmed: false, ignored: false })

    await setTransactionsIgnored([before.id], true)
    const ignored = await entry(message)
    expect(ignored).toMatchObject({
      confirmed: false,
      ignored: true,
      kind: before.kind,
      note: before.note,
      amountPaise: before.amountPaise,
    })
    expect(ignored.confirmed === false && !ignored.ignored).toBe(false)

    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    const refreshed = await entry(message)
    expect(refreshed).toMatchObject({
      confirmed: false,
      ignored: true,
      kind: before.kind,
      note: before.note,
    })

    await setTransactionsIgnored([before.id], false)
    const restored = await entry(message)
    expect(restored).toMatchObject({ confirmed: false, ignored: false, kind: before.kind })
    expect(restored.confirmed === false && !restored.ignored).toBe(true)
  })

  it('pins every leg of a paired text and does not retarget an existing rule', async () => {
    const debit = {
      ...spend('debit'),
      body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS. Ref 987654321012.',
    }
    const credit = {
      ...spend('credit'),
      sender: 'JD-ICICIB-T',
      body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS. Ref 987654321012.',
    }
    await applyIncomingSms(debit)
    await applyIncomingSms(credit)
    const row = await entry(debit)
    expect(pins()).toHaveLength(2)

    await setTransactionsIgnored([row.id], true)
    expect(pins()).toMatchObject([
      { message_id: 'credit', override_kind: null, override_ignored: 1 },
      { message_id: 'debit', override_kind: null, override_ignored: 1 },
    ])

    const first = spend('first')
    const past = spend('past')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    const { preferenceRevisionId } = await updateTransaction(
      { ...(await entry(first)), ignored: true },
      { rememberMerchant: true, applyToPast: true },
    )
    expect(preferenceRevisionId).not.toBeNull()
    const pastRow = await entry(past)
    expect(pastRow.ignored).toBe(true)
    const revisions = sqlite
      .prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions')
      .get()

    await setTransactionsIgnored([(await entry(first)).id], false)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()).toEqual(
      revisions,
    )
    expect(await entry(first)).toMatchObject({ ignored: false })
    expect(await entry(past)).toMatchObject({
      ignored: true,
      note: pastRow.note,
      kind: pastRow.kind,
    })

    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(first)).toMatchObject({ ignored: false })
    expect(await entry(past)).toMatchObject({ ignored: true })
  })
})

describe('latestReviewAt', () => {
  it('is null when nothing waits for review', async () => {
    insertManual('m1', null, '2026-10-08T01:00:00.000Z')
    insertManual('m2', '2026-10-08T02:00:00.000Z', null)
    expect(await latestReviewAt()).toBeNull()
  })

  it('returns the newest unconfirmed, unignored row', async () => {
    insertManual('old', null, null)
    sqlite
      .prepare(`UPDATE transactions SET received_at='2026-09-01T00:00:00.000Z' WHERE id='old'`)
      .run()
    insertManual('new', null, null)
    insertManual('ignored', '2026-10-09T00:00:00.000Z', null)
    sqlite
      .prepare(`UPDATE transactions SET received_at='2026-10-20T00:00:00.000Z' WHERE id='ignored'`)
      .run()
    expect(await latestReviewAt()).toBe('2026-10-08T01:00:00.000Z')
  })
})

describe('latestTransactionMonth', () => {
  it('is null for an empty ledger', async () => {
    expect(await latestTransactionMonth()).toBeNull()
  })

  it('returns the local month of the newest row, including a future one', async () => {
    insertManual('now', null, null)
    insertManual('later', null, null)
    sqlite
      .prepare(`UPDATE transactions SET received_at='2026-12-15T06:00:00.000Z' WHERE id='later'`)
      .run()
    expect(await latestTransactionMonth()).toBe('2026-12')
  })
})

describe('setTransactionsConfirmed', () => {
  it('does nothing for an empty selection', async () => {
    const message = reviewText('review')
    await applyIncomingSms(message)
    expect(await setTransactionsConfirmed([])).toEqual([])
    expect(await entry(message)).toMatchObject({ confirmed: false })
  })

  it('confirms like the editor: pins the selections, no merchant rule, keeps earlier stamps', async () => {
    const message = reviewText('review')
    await applyIncomingSms(message)
    const before = await entry(message)
    insertManual('done', null, '2026-10-01T00:00:00.000Z')

    const confirmed = await setTransactionsConfirmed([before.id, 'done', 'missing'])

    expect(confirmed).toEqual([before.id])
    expect(await entry(message)).toMatchObject({
      confirmed: true,
      ignored: false,
      amountPaise: before.amountPaise,
    })
    expect(stamp(before.id).confirmed_at).not.toBeNull()
    expect(stamp(before.id).kind).not.toBe('unknown')
    expect(stamp('done')).toMatchObject({
      confirmed_at: '2026-10-01T00:00:00.000Z',
      updated_at: '2026-10-08T01:00:00.000Z',
    })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()).toEqual(
      { n: 0 },
    )
    const pin = pins().find((row) => (row as { message_id: string }).message_id === 'review') as {
      name_set: number
      category_set: number
      override_kind: string | null
      override_ignored: number | null
    }
    expect(pin).toMatchObject({ name_set: 1, category_set: 1, override_ignored: 0 })
    expect(pin.override_kind).toBe(stamp(before.id).kind)
  })

  it('keeps the confirmed row stable across an enrichment refresh', async () => {
    const message = reviewText('review')
    await applyIncomingSms(message)
    const before = await entry(message)
    await setTransactionsConfirmed([before.id])
    const confirmed = await entry(message)

    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()

    expect(await entry(message)).toMatchObject({
      confirmed: true,
      kind: confirmed.kind,
      note: confirmed.note,
      category: confirmed.category,
    })
  })

  it('never confirms an ignored row', async () => {
    const message = reviewText('review')
    await applyIncomingSms(message)
    const row = await entry(message)
    await setTransactionsIgnored([row.id], true)

    expect(await setTransactionsConfirmed([row.id])).toEqual([])
    expect(stamp(row.id).confirmed_at).toBeNull()
    expect(await entry(message)).toMatchObject({ confirmed: false, ignored: true })
  })
})
