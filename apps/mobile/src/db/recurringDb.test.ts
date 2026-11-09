/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadSeriesById, updateSeries, type SeriesInput } from './recurring'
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 9, 12))
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(CURRENT_SCHEMA_SQL)
  state.db = adapter()
  // A gym bill since June, paid by hand marks only: no ledger rows.
  sqlite.exec(`INSERT INTO recurring_series (id, name, direction, kind, cadence, every, starts_on,
      amount_mode, amount_paise, created_at, updated_at)
    VALUES ('gym', 'Gym', 'debit', 'spend', 'month', 1, '2026-06-05', 'fixed', 150000,
      '2026-06-01', '2026-06-01')`)
})

afterEach(() => {
  sqlite.close()
  vi.useRealTimers()
})

function edit(patch: Partial<SeriesInput>): SeriesInput {
  return {
    name: 'Gym',
    merchantKey: null,
    direction: 'debit',
    kind: 'spend',
    accountId: null,
    categoryId: null,
    cadence: 'month',
    every: 1,
    // The editor opens on the next due day.
    startsOn: '2026-12-05',
    endsOn: null,
    amountMode: 'fixed',
    amountPaise: 150000,
    remindDays: [1],
    role: 'bill',
    ...patch,
  }
}

describe('updateSeries', () => {
  it('keeps the start on the same schedule, so earlier cycles keep their history', async () => {
    await updateSeries('gym', edit({ name: 'Cult gym', amountPaise: 160000 }))
    expect((await loadSeriesById('gym'))?.startsOn).toBe('2026-06-05')
  })

  it('keeps a bill due on the 31st there, though the editor opens on the 30th', async () => {
    sqlite.exec(`INSERT INTO recurring_series (id, name, direction, kind, cadence, every, starts_on,
        amount_mode, created_at, updated_at)
      VALUES ('rent', 'Rent', 'debit', 'spend', 'month', 1, '2026-01-31', 'variable',
        '2026-01-01', '2026-01-01')`)
    await updateSeries(
      'rent',
      edit({ name: 'Rent', startsOn: '2026-11-30', amountMode: 'variable', amountPaise: null }),
    )
    expect((await loadSeriesById('rent'))?.startsOn).toBe('2026-01-31')
  })

  it('takes the new start when the schedule changes', async () => {
    await updateSeries('gym', edit({ startsOn: '2026-12-10' }))
    expect((await loadSeriesById('gym'))?.startsOn).toBe('2026-12-10')
    await updateSeries('gym', edit({ cadence: 'year', startsOn: '2027-06-05' }))
    expect((await loadSeriesById('gym'))?.startsOn).toBe('2027-06-05')
  })
})
