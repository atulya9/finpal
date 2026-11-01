/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MIGRATION_25_SQL, MIGRATION_26_SQL, MIGRATION_27_SQL, SCHEMA_SQL } from '../db/schema'
import { applyIncomingSms } from './applySms'
import {
  countSmsLedger,
  describeReloadTiming,
  describeSmsReload,
  replaceSmsLedger,
} from './reloadLedger'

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

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec(MIGRATION_25_SQL)
  sqlite.exec(MIGRATION_26_SQL)
  sqlite.exec(MIGRATION_27_SQL)
  state.db = adapter()
})

describe('replaceSmsLedger', () => {
  it('replaces SMS rows and reports how many messages are done', async () => {
    expect(
      await applyIncomingSms({
        id: 'old',
        receivedAt: timestamp,
        sender: 'VM-HDFCBK-S',
        source: 'live',
        body: 'Rs.20.00 debited from A/c XX1111 at OLD CAFE.',
      }),
    ).toBe(true)
    sqlite
      .prepare(
        `INSERT INTO transactions (
         id, amount_paise, direction, kind, origin, received_at, created_at, updated_at, confirmed_at
       ) VALUES ('typed', 100, 'debit', 'spend', 'manual', '2026-10-06', '2026-10-06', '2026-10-06', '2026-10-06')`,
      )
      .run()

    const seen: { done: number; total: number }[] = []
    const booked = await replaceSmsLedger(
      [
        {
          id: 'fresh',
          receivedAt: timestamp,
          sender: 'AD-ICICIT-S',
          source: 'inbox',
          body: 'ICICI Bank Acct XX1111 debited for Rs 15.00 on 27-Sep-26; Sunrise Optics credited. UPI:345678901234.',
        },
      ],
      (progress) => seen.push(progress),
    )

    expect(booked).toBe(1)
    // The ICICI account is saved before booking, so one read is enough.
    expect(seen).toEqual([
      { phase: 'booking', done: 0, total: 1 },
      { phase: 'booking', done: 1, total: 1 },
    ])
    expect(
      sqlite.prepare("SELECT origin_ref FROM transactions WHERE origin = 'sms'").all(),
    ).toEqual([{ origin_ref: 'fresh' }])
    expect(sqlite.prepare("SELECT note FROM transactions WHERE origin = 'sms'").get()).toEqual({
      note: 'Sunrise Optics',
    })
    expect(sqlite.prepare("SELECT id FROM transactions WHERE origin = 'manual'").get()).toEqual({
      id: 'typed',
    })
    expect(await countSmsLedger(1)).toMatchObject({
      messages: 1,
      kept: 1,
      skipped: 0,
      spend: 1,
      income: 0,
      transfer: 0,
      review: 0,
    })
  })
})

describe('describeReloadTiming', () => {
  it('names each phase and leaves out linking when it did not run', () => {
    expect(describeReloadTiming({ readingMs: 8_200, bookingMs: 64_400, linkingMs: 0 })).toBe(
      'Took 1 min 13 s: 8 s reading and 1 min 4 s adding entries.',
    )
    expect(describeReloadTiming({ readingMs: 300, bookingMs: 4_000, linkingMs: 2_000 })).toBe(
      'Took 6 s: under 1 s reading, 4 s adding entries, and 2 s linking accounts.',
    )
    expect(describeReloadTiming({ readingMs: 0, bookingMs: 120_000, linkingMs: 0 })).toBe(
      'Took 2 min: under 1 s reading and 2 min adding entries.',
    )
  })
})

describe('describeSmsReload', () => {
  it('explains an inbox read, reviews, and skipped texts', () => {
    expect(
      describeSmsReload('inbox', {
        messages: 2806,
        kept: 851,
        skipped: 1955,
        spend: 640,
        income: 119,
        transfer: 41,
        review: 20,
        ignored: 0,
      }),
    ).toEqual([
      'Read 2,806 messages on this phone.',
      'Activity now has 640 spends, 119 income entries, 41 transfers, and 20 reviews from these texts.',
      'Reviews stay in the list and do not count as spend or income until you confirm them.',
      '1,955 messages were skipped. Codes, offers, wallet alerts, and summaries are not added.',
      'Entries you typed were kept.',
    ])
  })

  it('says when the phone inbox could not be opened', () => {
    expect(
      describeSmsReload('saved', {
        messages: 1,
        kept: 1,
        skipped: 0,
        spend: 1,
        income: 0,
        transfer: 0,
        review: 0,
        ignored: 1,
      }),
    ).toEqual([
      'Read 1 text already saved in Finpal. This install could not open the phone inbox.',
      'Activity now has 1 spend from these texts.',
      '1 reversal was marked ignored and left out of spend.',
      'Entries you typed were kept.',
    ])
  })

  it('says when there is nothing to read', () => {
    const empty = {
      messages: 0,
      kept: 0,
      skipped: 0,
      spend: 0,
      income: 0,
      transfer: 0,
      review: 0,
      ignored: 0,
    }
    expect(describeSmsReload('inbox', empty)).toEqual(['No messages were found on this phone.'])
    expect(describeSmsReload('saved', empty)).toEqual([
      'No saved bank texts to read. Allow SMS access in Privacy, then try again.',
    ])
  })
})
