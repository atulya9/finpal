/// <reference types="node" />
import type { SQLiteDatabase } from 'expo-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countRulesUsingLabels, deleteLabels, updateLabel } from './labels'
import { MIGRATION_21_SQL, SCHEMA_SQL } from './schema'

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
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  sqlite.exec(MIGRATION_21_SQL)
  state.db = adapter()
})

afterEach(() => sqlite.close())

function insertLabel(id: string, name: string) {
  sqlite
    .prepare(
      `INSERT INTO labels (id, name, sort_order, created_at, updated_at)
    VALUES (?, ?, 0, '2026-10-01', '2026-10-01')`,
    )
    .run(id, name)
}

function insertRule(id: string, then: Record<string, unknown>) {
  sqlite
    .prepare(
      `INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at)
    VALUES (?, ?, '{"merchantContains":["uber"]}', ?, '2026-10-01', '2026-10-01')`,
    )
    .run(id, 0, JSON.stringify(then))
}

function storedThen(id: string): Record<string, unknown> {
  return JSON.parse(
    (
      sqlite.prepare('SELECT then_json FROM sms_rules WHERE id = ?').get(id) as {
        then_json: string
      }
    ).then_json,
  )
}

describe('label SMS rule retargeting', () => {
  it('points rules at the new name after a rename', async () => {
    insertLabel('lab:work', 'work')
    insertRule('r1', { action: 'label', label: 'Work' })
    await updateLabel('work', 'reimbursable')
    expect(storedThen('r1')).toEqual({ action: 'label', label: 'reimbursable' })
  })

  it('points rules at the survivor after a merge', async () => {
    insertLabel('lab:work', 'work')
    insertLabel('lab:job', 'job')
    insertRule('r1', { action: 'label', label: 'work' })
    insertRule('r2', { action: 'label', label: 'job' })
    await updateLabel('work', 'job')
    expect(storedThen('r1')).toEqual({ action: 'label', label: 'job' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM labels').get()).toEqual({ n: 1 })
  })

  it('clears a deleted label from a rule that also sets a merchant and account', async () => {
    insertLabel('lab:weekend', 'weekend')
    insertRule('r1', {
      action: 'label',
      merchant: 'Cafe',
      label: 'weekend',
      accountId: 'acct:salary',
    })
    expect(await countRulesUsingLabels(['weekend'])).toBe(1)
    await deleteLabels(['weekend'])
    expect(storedThen('r1')).toEqual({
      action: 'label',
      merchant: 'Cafe',
      accountId: 'acct:salary',
    })
  })

  it('removes a rule that would only recreate the deleted label', async () => {
    insertLabel('lab:weekend', 'weekend')
    insertRule('r1', { action: 'label', label: 'weekend' })
    await deleteLabels(['weekend'])
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_rules').get()).toEqual({ n: 0 })
  })

  it('keeps the category a deleted label shared a rule with', async () => {
    insertLabel('lab:weekend', 'weekend')
    insertRule('r1', { action: 'label', category: 'food', label: 'weekend' })
    await deleteLabels(['weekend'])
    expect(storedThen('r1')).toEqual({ action: 'label', category: 'food' })
  })

  it('leaves rules that do not use the label untouched', async () => {
    insertLabel('lab:weekend', 'weekend')
    insertLabel('lab:work', 'work')
    insertRule('r1', { action: 'label', label: 'work' })
    insertRule('r2', { action: 'ignore' })
    const before = sqlite.prepare('SELECT id, then_json FROM sms_rules ORDER BY id').all()
    await updateLabel('weekend', 'days off')
    await deleteLabels(['days off'])
    expect(sqlite.prepare('SELECT id, then_json FROM sms_rules ORDER BY id').all()).toEqual(before)
  })

  it('counts and clears several labels at once, ignoring duplicates and case', async () => {
    insertLabel('lab:weekend', 'weekend')
    insertLabel('lab:trip', 'trip')
    insertRule('r1', { action: 'label', label: 'weekend', category: 'food' })
    insertRule('r2', { action: 'label', label: 'Trip' })
    insertRule('r3', { action: 'label', label: 'work', category: 'food' })
    expect(await countRulesUsingLabels(['weekend', 'WEEKEND', 'trip'])).toBe(2)
    await deleteLabels(['weekend', 'Trip'])
    expect(storedThen('r1')).toEqual({ action: 'label', category: 'food' })
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM sms_rules WHERE id = 'r2'").get()).toEqual({
      n: 0,
    })
    expect(storedThen('r3')).toEqual({ action: 'label', label: 'work', category: 'food' })
  })

  it('rolls every rule change back when the label update fails', async () => {
    insertLabel('lab:work', 'work')
    insertRule('r1', { action: 'label', label: 'work' })
    sqlite.exec(
      "CREATE TRIGGER fail_label_update BEFORE UPDATE ON labels BEGIN SELECT RAISE(ABORT, 'boom'); END",
    )
    await expect(updateLabel('work', 'reimbursable')).rejects.toThrow('boom')
    expect(sqlite.prepare("SELECT name FROM labels WHERE name = 'work'").get()).toBeTruthy()
    expect(storedThen('r1')).toEqual({ action: 'label', label: 'work' })
  })
})
