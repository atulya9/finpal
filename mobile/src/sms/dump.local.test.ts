/// <reference types="node" />
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL, SCHEMA_VERSION } from '../db/schema'
import { replaceSmsLedger, countSmsLedger } from './reloadLedger'
import { parseSms } from './parseSms'
import type { IncomingSms } from './capture'
import { refreshSmsEnrichment } from '../db/smsEnrichment'
import { MERCHANT_CATALOG_VERSION } from './merchantCatalog'

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../db/client', () => ({
  getDb: async () => state.db,
  trackDbWork: <T>(fn: () => Promise<T>) => fn(),
}))

/** Opt-in local replay; the private dump and generated databases never enter the repository. */
it.skipIf(!process.env.FINPAL_SMS_MESSAGES)(
  'replays the full local SMS dump twice without duplicate entries',
  async () => {
    const sqlite = new DatabaseSync(process.env.FINPAL_SMS_DATABASE ?? ':memory:')
    try {
      sqlite.exec('PRAGMA foreign_keys=ON')
      sqlite.exec(CURRENT_SCHEMA_SQL)
      const adapter = {
        getFirstAsync: async (sql: string, ...args: (string | number | null)[]) =>
          sqlite.prepare(sql).get(...args) ?? null,
        getAllAsync: async (sql: string, ...args: (string | number | null)[]) =>
          sqlite.prepare(sql).all(...args),
        runAsync: async (sql: string, ...args: (string | number | null)[]) =>
          sqlite.prepare(sql).run(...args),
        withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
          sqlite.exec('BEGIN')
          try {
            await task(adapter as unknown as SQLiteDatabase)
            sqlite.exec('COMMIT')
          } catch (error) {
            sqlite.exec('ROLLBACK')
            throw error
          }
        },
      }
      state.db = adapter
      const rows = JSON.parse(readFileSync(process.env.FINPAL_SMS_MESSAGES!, 'utf8')) as {
        sender: string
        body: string
        date: number
      }[]
      const existing = sqlite
        .prepare('SELECT message_id, sender, body, received_at FROM sms_events')
        .all()
      const identities = new Map(
        existing.map((row) => [
          JSON.stringify([
            String(row.sender).trim().toUpperCase(),
            String(row.body).trim(),
            row.received_at,
          ]),
          String(row.message_id),
        ]),
      )
      const messages: IncomingSms[] = rows.map((row) => ({
        id:
          identities.get(
            JSON.stringify([row.sender.trim().toUpperCase(), row.body.trim(), row.date]),
          ) ??
          'sms:' +
            createHash('sha256')
              .update(`${row.sender.trim().toUpperCase()}\n${row.body.trim()}\n${row.date}`)
              .digest('hex'),
        sender: row.sender,
        body: row.body,
        receivedAt: row.date,
        source: 'saved',
      }))
      const manualBefore = sqlite.prepare("SELECT * FROM transactions WHERE origin <> 'sms'").all()
      await replaceSmsLedger(messages, () => {})
      const first = await countSmsLedger(messages.length)
      await replaceSmsLedger(messages, () => {})
      const second = await countSmsLedger(messages.length)
      expect(second).toEqual(first)
      expect(sqlite.prepare("SELECT * FROM transactions WHERE origin <> 'sms'").all()).toEqual(
        manualBefore,
      )
      expect(
        sqlite
          .prepare(
            'SELECT COUNT(*) AS n FROM transactions WHERE confirmed_at IS NOT NULL AND amount_paise <= 0',
          )
          .get()!.n,
      ).toBe(0)
      let repayments = 0
      for (const message of messages) {
        const parsed = parseSms(message)
        if (parsed.outcome !== 'movement' || parsed.eventType !== 'repayment') continue
        repayments += 1
        const booked = sqlite
          .prepare(
            'SELECT t.kind FROM transactions t JOIN sms_messages m ON m.transaction_id=t.id WHERE m.message_id=?',
          )
          .get(message.id)
        expect(booked?.kind).toBe('transfer')
      }
      sqlite.exec(`PRAGMA user_version=${SCHEMA_VERSION}; PRAGMA wal_checkpoint(TRUNCATE)`)
      if (process.env.FINPAL_SMS_RESULTS)
        writeFileSync(
          process.env.FINPAL_SMS_RESULTS,
          JSON.stringify(
            {
              ...second,
              repayments,
              manualEntriesPreserved: manualBefore.length,
              events: sqlite.prepare('SELECT COUNT(*) AS n FROM sms_events').get()!.n,
              parserVersion: sqlite
                .prepare('SELECT MAX(parser_version) AS version FROM sms_events')
                .get()!.version,
            },
            null,
            2,
          ),
        )
    } finally {
      sqlite.close()
    }
  },
)

/** Refresh an app-owned snapshot without rebuilding its ledger or changing decisions. */
it.skipIf(!process.env.FINPAL_SMS_ENRICHMENT_DATABASE)(
  'refreshes the full local ledger without changing financial facts',
  async () => {
    const sqlite = new DatabaseSync(process.env.FINPAL_SMS_ENRICHMENT_DATABASE!)
    try {
      sqlite.exec('PRAGMA foreign_keys=ON')
      expect(sqlite.prepare('PRAGMA user_version').get()!.user_version).toBe(SCHEMA_VERSION)
      const adapter = {
        getFirstAsync: async (sql: string, ...args: (string | number | null)[]) =>
          sqlite.prepare(sql).get(...args) ?? null,
        getAllAsync: async (sql: string, ...args: (string | number | null)[]) =>
          sqlite.prepare(sql).all(...args),
        runAsync: async (sql: string, ...args: (string | number | null)[]) =>
          sqlite.prepare(sql).run(...args),
        withExclusiveTransactionAsync: async (task: (txn: SQLiteDatabase) => Promise<void>) => {
          sqlite.exec('BEGIN')
          try {
            await task(adapter as unknown as SQLiteDatabase)
            sqlite.exec('COMMIT')
          } catch (error) {
            sqlite.exec('ROLLBACK')
            throw error
          }
        },
      }
      state.db = adapter
      const fields = (sqlite.prepare('PRAGMA table_info(transactions)').all() as { name: string }[])
        .map((field) => field.name)
        .filter((name) => !['note', 'category_id', 'updated_at'].includes(name))
        .join(',')
      const financialBefore = sqlite.prepare(`SELECT ${fields} FROM transactions ORDER BY id`).all()
      const manualBefore = sqlite.prepare("SELECT * FROM transactions WHERE origin <> 'sms'").all()
      const eventsBefore = sqlite.prepare('SELECT * FROM sms_events ORDER BY message_id').all()
      const countsBefore = await countSmsLedger(eventsBefore.length)
      await refreshSmsEnrichment()
      expect(await refreshSmsEnrichment()).toBe(false)
      expect(sqlite.prepare(`SELECT ${fields} FROM transactions ORDER BY id`).all()).toEqual(
        financialBefore,
      )
      expect(sqlite.prepare("SELECT * FROM transactions WHERE origin <> 'sms'").all()).toEqual(
        manualBefore,
      )
      expect(sqlite.prepare('SELECT * FROM sms_events ORDER BY message_id').all()).toEqual(
        eventsBefore,
      )
      expect(await countSmsLedger(eventsBefore.length)).toEqual(countsBefore)
      expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
      expect(sqlite.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok')
      if (process.env.FINPAL_SMS_ENRICHMENT_RESULTS)
        writeFileSync(
          process.env.FINPAL_SMS_ENRICHMENT_RESULTS,
          JSON.stringify(
            {
              ...countsBefore,
              catalogueVersion: MERCHANT_CATALOG_VERSION,
              recognisedTransactions: sqlite
                .prepare(
                  'SELECT COUNT(DISTINCT m.transaction_id) AS n FROM sms_enrichments s JOIN sms_messages m USING(message_id) WHERE s.merchant_id IS NOT NULL',
                )
                .get()!.n,
              categorisedSpends: sqlite
                .prepare(
                  "SELECT COUNT(*) AS n FROM transactions WHERE origin='sms' AND kind='spend' AND confirmed_at IS NOT NULL AND ignored_at IS NULL AND category_id IS NOT NULL",
                )
                .get()!.n,
              financialFieldsUnchanged: true,
              sourceEventsUnchanged: true,
              manualEntriesUnchanged: true,
            },
            null,
            2,
          ),
        )
    } finally {
      sqlite.close()
    }
  },
)
