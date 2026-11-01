/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL, SEED_CATEGORIES } from './schema'
import { applyIncomingSms } from '../sms/applySms'
import { replaceSmsLedger } from '../sms/reloadLedger'
import { backfillSmsAccounts } from '../sms/linkAccounts'
import { nextRuleList, countPastRuleChanges } from '../sms/pastRule'
import { classificationForPurpose } from '../txnKind'
import {
  createAccountRecord,
  deleteAccounts,
  loadAccountRecords,
  mergeAccounts,
  updateAccount,
} from './accounts'
import { loadTransactions, updateTransaction } from './transactions'
import { catalogueCategoryId, refreshSmsEnrichment } from './smsEnrichment'
import { loadPastRuleRows, loadPastSmsFacts, loadSmsRules, saveUserSmsRules } from './smsRules'
import { countRulesUsingCategories, deleteCategory, renameCategory } from './categories'
import { createLabel, updateLabel, deleteLabel, addTransactionLabel } from './labels'
import type { IncomingSms } from '../sms/capture'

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
  for (const category of SEED_CATEGORIES)
    sqlite
      .prepare(
        `INSERT INTO categories
    (id,name,emoji,kind,created_at,updated_at) VALUES (?,?,?,'spend','2026-10-01','2026-10-01')`,
      )
      .run(category.id, category.name, category.emoji)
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
afterEach(() => {
  sqlite.close()
  vi.useRealTimers()
})

function spend(id: string, merchant = 'ZOMATO LIMITED'): IncomingSms {
  return {
    id,
    sender: 'VM-HDFCBK-S',
    source: 'live' as const,
    receivedAt: Date.parse('2026-10-06T05:00:00Z') + Number(id.replace(/\D/g, '') || 0) * 1000,
    body: `Rs.500.00 spent on HDFC Bank Credit Card XX1111 at ${merchant}.`,
  }
}
async function entry(message: IncomingSms) {
  const id = sqlite
    .prepare('SELECT transaction_id FROM sms_messages WHERE message_id=?')
    .get(message.id)!.transaction_id
  return (await loadTransactions()).find((row) => row.id === id)!
}
function financialSnapshot() {
  const columns = (sqlite.prepare('PRAGMA table_info(transactions)').all() as { name: string }[])
    .map((column) => column.name)
    .filter((name) => !['note', 'category_id', 'updated_at'].includes(name))
  return sqlite.prepare(`SELECT ${columns.join(',')} FROM transactions ORDER BY id`).all()
}

describe('persistent on-device enrichment', () => {
  it('recovers from invalid optional provenance without changing financial facts', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const before = financialSnapshot()
    for (const damaged of ['null', '[]', 'false', '{']) {
      sqlite.prepare('UPDATE sms_enrichments SET result_json=?,catalogue_version=0').run(damaged)
      await refreshSmsEnrichment()
      expect(await entry(message)).toMatchObject({
        note: 'Zomato',
        category: 'food',
        kind: 'spend',
      })
      expect(financialSnapshot()).toEqual(before)
    }
  })

  it('remembers all five selections for future outgoing payments without touching past payments', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-06T06:00:00Z'))
    const first = spend('1'),
      past = spend('2')
    const future = { ...spend('3'), receivedAt: Date.now() + 60_000 }
    const credit = {
      ...future,
      id: 'incoming',
      receivedAt: future.receivedAt + 1000,
      body: 'Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 111122223333.',
    }
    await createLabel('investment')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    const old = await entry(past)
    await updateTransaction(
      {
        ...(await entry(first)),
        note: 'Investing',
        category: 'investments',
        labels: ['investment'],
        kind: 'transfer',
        ignored: true,
      },
      { rememberMerchant: true, pinSelections: true },
    )
    expect(await entry(past)).toMatchObject({
      note: old.note,
      category: old.category,
      labels: old.labels,
      kind: old.kind,
      ignored: old.ignored,
    })
    await applyIncomingSms(future)
    await applyIncomingSms(credit)
    expect(await entry(future)).toMatchObject({
      note: 'Investing',
      category: 'investments',
      labels: ['investment'],
      kind: 'transfer',
      ignored: true,
    })
    expect(await entry(credit)).toMatchObject({ kind: 'income', ignored: false, labels: [] })
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    await replaceSmsLedger([first, past, future, credit], () => {})
    expect(await entry(first)).toMatchObject({ kind: 'transfer', ignored: true })
    expect(await entry(past)).toMatchObject({
      kind: 'spend',
      ignored: false,
      note: 'Zomato',
      category: 'food',
      labels: [],
    })
    expect(await entry(future)).toMatchObject({
      kind: 'transfer',
      ignored: true,
      labels: ['investment'],
    })
  })

  it('keeps a previous preference on past payments when its replacement is future-only', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-06T06:00:00Z'))
    const first = spend('1'),
      past = spend('2'),
      future = { ...spend('3'), receivedAt: Date.now() + 60_000 }
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    await updateTransaction(
      { ...(await entry(first)), note: 'Old choice', category: 'old meals' },
      { rememberMerchant: true, applyToPast: true },
    )
    await updateTransaction(
      {
        ...(await entry(first)),
        note: 'New choice',
        category: 'new meals',
        kind: 'transfer',
        ignored: true,
      },
      { rememberMerchant: true },
    )
    expect(await entry(past)).toMatchObject({
      note: 'Old choice',
      category: 'old meals',
      kind: 'spend',
      ignored: false,
    })
    await applyIncomingSms(future)
    expect(await entry(future)).toMatchObject({
      note: 'New choice',
      category: 'new meals',
      kind: 'transfer',
      ignored: true,
    })
    await replaceSmsLedger([first, past, future], () => {})
    expect(await entry(past)).toMatchObject({
      note: 'Old choice',
      category: 'old meals',
      kind: 'spend',
      ignored: false,
    })
    expect(await entry(future)).toMatchObject({
      note: 'New choice',
      kind: 'transfer',
      ignored: true,
    })
  })

  it('applies to past matching payments while keeping individual selections and review status', async () => {
    const first = spend('1'),
      past = spend('2'),
      corrected = spend('3'),
      review = spend('4')
    for (const message of [first, past, corrected, review]) await applyIncomingSms(message)
    await updateTransaction(
      {
        ...(await entry(corrected)),
        note: 'Specific payment',
        category: 'shopping',
        labels: [],
        kind: 'spend',
        ignored: false,
      },
      { pinSelections: true },
    )
    sqlite
      .prepare("UPDATE transactions SET kind='unknown',confirmed_at=NULL WHERE id=?")
      .run((await entry(review)).id)
    await updateTransaction(
      {
        ...(await entry(first)),
        note: 'Investment',
        category: 'investments',
        kind: 'transfer',
        ignored: true,
      },
      { rememberMerchant: true, applyToPast: true, pinSelections: true },
    )
    expect(await entry(past)).toMatchObject({
      note: 'Investment',
      category: 'investments',
      kind: 'transfer',
      ignored: true,
      amountPaise: 50000,
    })
    expect(await entry(corrected)).toMatchObject({
      note: 'Specific payment',
      category: 'shopping',
      kind: 'spend',
      ignored: false,
    })
    expect((await entry(review)).confirmed).toBe(false)
    expect((await entry(review)).kind).toBe('unknown')
  })

  it('save-only preserves an existing merchant preference even when the past option was checked', async () => {
    const first = spend('1'),
      second = spend('2'),
      third = spend('3')
    for (const message of [first, second, third]) await applyIncomingSms(message)
    await updateTransaction(
      { ...(await entry(first)), note: 'Remembered' },
      { rememberMerchant: true, applyToPast: true },
    )
    const revisions = sqlite.prepare('SELECT * FROM merchant_preference_revisions').all()
    await updateTransaction(
      { ...(await entry(second)), note: 'This payment only', kind: 'transfer', ignored: true },
      { applyToPast: true, pinSelections: true },
    )
    expect(sqlite.prepare('SELECT * FROM merchant_preference_revisions').all()).toEqual(revisions)
    expect(await entry(third)).toMatchObject({ note: 'Remembered', kind: 'spend', ignored: false })
    await replaceSmsLedger([first, second, third], () => {})
    expect(await entry(second)).toMatchObject({
      note: 'This payment only',
      kind: 'transfer',
      ignored: true,
    })
  })

  it('can explicitly confirm a review with save-only without creating a preference', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    sqlite.exec("UPDATE transactions SET kind='unknown',confirmed_at=NULL")
    await updateTransaction(await entry(message), { pinSelections: true })
    expect(await entry(message)).toMatchObject({ confirmed: true, kind: 'spend' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      0,
    )
  })

  it('keeps the receiving account on the destination side for remembered incoming transfers', async () => {
    const incoming = (id: string): IncomingSms => ({
      ...spend(id),
      body: `Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 11112222333${id}.`,
    })
    const first = incoming('1'),
      second = incoming('2')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    const original = await entry(second)
    await updateTransaction(
      {
        ...(await entry(first)),
        kind: 'transfer',
        direction: 'debit',
        accountId: null,
        counterpartyAccountId: original.accountId,
      },
      { rememberMerchant: true, applyToPast: true },
    )
    expect(await entry(second)).toMatchObject({
      kind: 'transfer',
      direction: 'debit',
      accountId: null,
      counterpartyAccountId: original.accountId,
    })
    await updateTransaction(await entry(first), { rememberMerchant: false })
    expect(await entry(second)).toMatchObject({
      kind: 'income',
      direction: 'credit',
      accountId: original.accountId,
      counterpartyAccountId: null,
    })
  })

  it('does not let a remembered unignore undo a full reversal', async () => {
    const purchase = {
      ...spend('1'),
      body: 'Rs.500.00 debited from A/c XX1111 at ZOMATO LIMITED. Ref 987654321012.',
    }
    const reversal = { ...spend('2'), body: 'Rs.500.00 reversed to A/c XX1111. Ref 987654321012.' }
    const other = spend('3')
    await applyIncomingSms(purchase)
    await applyIncomingSms(reversal)
    await applyIncomingSms(other)
    expect((await entry(purchase)).ignored).toBe(true)
    await updateTransaction(
      { ...(await entry(other)), ignored: false },
      { rememberMerchant: true, applyToPast: true },
    )
    expect((await entry(purchase)).ignored).toBe(true)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_reversal_links').get()!.n).toBe(1)
  })

  it('rolls back the current save and remembered preference if updating past transactions fails', async () => {
    const first = spend('1'),
      second = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    const before = sqlite.prepare('SELECT * FROM transactions ORDER BY id').all()
    const metadata = sqlite.prepare('SELECT * FROM sms_enrichments ORDER BY message_id').all()
    sqlite.exec(
      "CREATE TRIGGER reject_past BEFORE UPDATE ON transactions WHEN NEW.origin_ref='2' AND NEW.kind='transfer' BEGIN SELECT RAISE(ABORT,'past update failed'); END;",
    )
    await expect(
      updateTransaction(
        { ...(await entry(first)), kind: 'transfer', ignored: true },
        { rememberMerchant: true, applyToPast: true },
      ),
    ).rejects.toThrow('past update failed')
    expect(sqlite.prepare('SELECT * FROM transactions ORDER BY id').all()).toEqual(before)
    expect(sqlite.prepare('SELECT * FROM sms_enrichments ORDER BY message_id').all()).toEqual(
      metadata,
    )
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      0,
    )
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      0,
    )
  })

  it('keeps the raw merchant and text while storing field-level evidence', async () => {
    const message = spend('1', 'BURMAN HOSPITALITY PRIVATE LIMITED')
    await applyIncomingSms(message)
    expect(await entry(message)).toMatchObject({
      note: 'Taco Bell',
      category: 'food',
      merchant: 'BURMAN HOSPITALITY PRIVATE LIMITED',
      enrichment: {
        merchantId: 'merchant:taco-bell',
        fields: { displayMerchant: { source: 'catalogue' }, category: { source: 'catalogue' } },
      },
    })
    expect(sqlite.prepare('SELECT body FROM sms_events').get()!.body).toBe(message.body)
    expect(await refreshSmsEnrichment()).toBe(false)
  })

  it('keeps a one-payment correction through refresh and a full replay', async () => {
    const first = spend('1'),
      second = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await createLabel('reimbursable')
    await updateTransaction(
      {
        ...(await entry(first)),
        note: 'Team lunch',
        category: 'work meals',
        labels: ['reimbursable'],
      },
      { rememberMerchant: false },
    )
    expect(await entry(second)).toMatchObject({ note: 'Zomato', category: 'food', labels: [] })
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    await replaceSmsLedger([first, second], () => {})
    expect(await entry(first)).toMatchObject({
      note: 'Team lunch',
      category: 'work meals',
      labels: ['reimbursable'],
      enrichment: { fields: { displayMerchant: { source: 'edit' }, category: { source: 'edit' } } },
    })
    expect(await entry(second)).toMatchObject({ note: 'Zomato', category: 'food' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      0,
    )
  })

  it('remembers a correction across verified aliases, existing payments and future payments', async () => {
    const first = spend('1', 'BURMAN HOSPITALITY'),
      second = spend('2', 'TACO BELL')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), note: 'Taco night', category: 'dining' },
      { rememberMerchant: true, applyToPast: true },
    )
    expect(await entry(second)).toMatchObject({
      note: 'Taco night',
      category: 'dining',
      enrichment: { remembered: true, fields: { category: { source: 'remembered' } } },
    })
    const future = spend('3', 'TACOBELL')
    await applyIncomingSms(future)
    expect(await entry(future)).toMatchObject({ note: 'Taco night', category: 'dining' })
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      1,
    )
  })

  it('remembers multiple labels across aliases, existing payments and future payments', async () => {
    const first = spend('1', 'BURMAN HOSPITALITY'),
      second = spend('2', 'TACO BELL'),
      future = spend('3', 'TACOBELL')
    await createLabel('work')
    await createLabel('reimbursable')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), labels: ['work', 'reimbursable'] },
      { rememberMerchant: true, applyToPast: true },
    )
    expect((await entry(second)).labels.sort()).toEqual(['reimbursable', 'work'])
    expect((await entry(second)).enrichment?.fields?.label?.source).toBe('remembered')
    await applyIncomingSms(future)
    expect((await entry(future)).labels.sort()).toEqual(['reimbursable', 'work'])
    await replaceSmsLedger([first, second, future], () => {})
    expect((await entry(second)).labels.sort()).toEqual(['reimbursable', 'work'])
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revision_labels').get()!.n,
    ).toBe(2)
    expect(await refreshSmsEnrichment()).toBe(false)
  })

  it('replaces remembered labels without removing unrelated tags and forgets only automatic labels', async () => {
    const first = spend('1'),
      second = spend('2')
    for (const label of ['old tag', 'new tag', 'personal']) await createLabel(label)
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), labels: ['old tag'] },
      { rememberMerchant: true, applyToPast: true },
    )
    await addTransactionLabel(db, (await entry(second)).id, 'personal')
    await updateTransaction(
      { ...(await entry(first)), labels: ['new tag'] },
      { rememberMerchant: true, applyToPast: true },
    )
    expect((await entry(second)).labels.sort()).toEqual(['new tag', 'personal'])
    await updateTransaction(await entry(first), { rememberMerchant: false })
    expect((await entry(first)).labels).toEqual(['new tag'])
    expect((await entry(second)).labels).toEqual(['personal'])
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revision_labels').get()!.n,
    ).toBe(0)
  })

  it('keeps an explicitly cleared label selection above later remembered labels and rules', async () => {
    const first = spend('1'),
      second = spend('2')
    await createLabel('work')
    await createLabel('personal')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), labels: ['work'] },
      { rememberMerchant: true, applyToPast: true },
    )
    await updateTransaction({ ...(await entry(second)), labels: [] })
    await updateTransaction(
      { ...(await entry(first)), labels: ['personal'] },
      { rememberMerchant: true, applyToPast: true },
    )
    await saveUserSmsRules([
      {
        id: 'tag',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', label: 'rule tag' },
      },
    ])
    expect((await entry(second)).labels).toEqual([])
    expect((await entry(second)).enrichment?.fields?.label?.source).toBe('edit')
    await replaceSmsLedger([first, second], () => {})
    expect((await entry(second)).labels).toEqual([])
  })

  it('combines remembered labels with rules and keeps shared labels when either source still applies', async () => {
    const first = spend('1'),
      second = spend('2')
    await createLabel('work')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), labels: ['work'] },
      { rememberMerchant: true, applyToPast: true },
    )
    await saveUserSmsRules([
      {
        id: 'tag',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', label: 'rule tag' },
      },
    ])
    expect((await entry(second)).labels.sort()).toEqual(['rule tag', 'work'])
    await saveUserSmsRules([
      {
        id: 'tag',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', label: 'work' },
      },
    ])
    expect((await entry(second)).labels).toEqual(['work'])
    await updateTransaction(await entry(first), { rememberMerchant: false })
    expect((await entry(second)).labels).toEqual(['work'])
    await saveUserSmsRules([])
    expect((await entry(second)).labels).toEqual([])
  })

  it('follows remembered label renames and merges and does not recreate deleted labels', async () => {
    const first = spend('1'),
      second = spend('2'),
      future = spend('3')
    await createLabel('work')
    await createLabel('reimbursable')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), labels: ['work', 'reimbursable'] },
      { rememberMerchant: true, applyToPast: true },
    )
    await updateLabel('work', 'office')
    await updateLabel('office', 'reimbursable')
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revision_labels').get()!.n,
    ).toBe(1)
    await replaceSmsLedger([first, second], () => {})
    expect((await entry(first)).labels).toEqual(['reimbursable'])
    expect((await entry(second)).labels).toEqual(['reimbursable'])
    await applyIncomingSms(future)
    expect((await entry(future)).labels).toEqual(['reimbursable'])
    await deleteLabel('reimbursable')
    await replaceSmsLedger([first, second, future], () => {})
    expect((await entry(first)).labels).toEqual([])
    expect((await entry(second)).labels).toEqual([])
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM labels').get()!.n).toBe(0)
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revision_labels').get()!.n,
    ).toBe(0)
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('does not learn labels unless remembering was explicitly selected', async () => {
    const first = spend('1'),
      second = spend('2')
    await createLabel('work')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction({ ...(await entry(first)), labels: ['work'] })
    expect((await entry(second)).labels).toEqual([])
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revision_labels').get()!.n,
    ).toBe(0)
  })

  it('applies rules per field above a preference and below a transaction correction', async () => {
    const first = spend('1'),
      second = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), note: 'Lunch', category: 'personal' },
      { rememberMerchant: true, applyToPast: true },
    )
    await saveUserSmsRules([
      {
        id: 'work',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', category: 'work meals' },
      },
    ])
    expect(await entry(first)).toMatchObject({ note: 'Lunch', category: 'personal' })
    expect(await entry(second)).toMatchObject({
      note: 'Lunch',
      category: 'work meals',
      enrichment: {
        fields: { displayMerchant: { source: 'remembered' }, category: { source: 'rule' } },
      },
    })
  })

  it('books investing payments as named transfers in the investments category', async () => {
    const upi = (id: string, sender: string): IncomingSms => ({
      id,
      sender,
      source: 'live',
      receivedAt: Date.parse('2026-10-06T05:00:00Z') + Number(id) * 1000,
      body: 'Sent Rs.5000.00\nFrom HDFC Bank A/C *1111\nTo ZERODHA BROKING LIMITED\nOn 06/10/26\nRef 600000000001\nNot You?\nCall 18000000000/SMS BLOCK UPI to 9000000000',
    })
    const message = upi('1', 'VM-HDFCBK-S')
    await applyIncomingSms(message)
    expect(await entry(message)).toMatchObject({
      kind: 'transfer',
      note: 'Zerodha',
      category: 'investments',
      labels: [],
    })
    // Editing anything else keeps the suggested type and its category.
    await updateTransaction({ ...(await entry(message)), note: 'SIP' })
    expect(await entry(message)).toMatchObject({
      kind: 'transfer',
      note: 'SIP',
      category: 'investments',
    })
    // A second alert for the same payment joins the transfer without changing it.
    await applyIncomingSms(upi('2', 'AD-HDFCBK-S'))
    const id = (await entry(message)).id
    expect(
      sqlite.prepare('SELECT COUNT(*) AS n FROM sms_messages WHERE transaction_id=?').get(id)!.n,
    ).toBe(2)
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM transactions WHERE origin='sms'").get()!.n,
    ).toBe(1)
    expect(await entry(message)).toMatchObject({
      kind: 'transfer',
      note: 'SIP',
      category: 'investments',
    })
    // The type stays a suggestion: an edit wins and survives a refresh.
    await updateTransaction({ ...(await entry(message)), kind: 'spend' })
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect((await entry(message)).kind).toBe('spend')
  })

  it('keeps explicit transfer categories without using spend defaults', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await updateTransaction({ ...(await entry(message)), kind: 'transfer', category: 'shopping' })
    expect(await entry(message)).toMatchObject({ kind: 'transfer', category: 'shopping' })
  })

  it('preserves an explicitly cleared name and category', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await updateTransaction({ ...(await entry(message)), note: '', category: '' })
    expect(await entry(message)).toMatchObject({ note: '', category: '' })
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject({ note: '', category: '' })
  })

  it('forgets a merchant preference without discarding the original transaction edit', async () => {
    const first = spend('1'),
      second = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(second)
    await updateTransaction(
      { ...(await entry(first)), note: 'Lunch', category: 'dining' },
      { rememberMerchant: true, applyToPast: true },
    )
    await updateTransaction(await entry(first), { rememberMerchant: false })
    expect(await entry(first)).toMatchObject({ note: 'Lunch', category: 'dining' })
    expect(await entry(second)).toMatchObject({ note: 'Zomato', category: 'food' })
  })

  it.each(['RAZORPAY', 'SWIGGY'])(
    'keeps preferences for opaque %s descriptors separate',
    async (brand) => {
      const first = spend('1', `${brand} SHOP ONE`),
        second = spend('2', `${brand} SHOP TWO`)
      await applyIncomingSms(first)
      await applyIncomingSms(second)
      await updateTransaction(
        { ...(await entry(first)), note: 'My shop', category: 'shopping' },
        { rememberMerchant: true, applyToPast: true },
      )
      expect((await entry(second)).category).toBe('')
      expect((await entry(second)).note).not.toBe('My shop')
    },
  )

  it('does not learn anything from uncorrected automatic output', async () => {
    await applyIncomingSms(spend('1'))
    await applyIncomingSms(spend('2'))
    await refreshSmsEnrichment()
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      0,
    )
  })

  it('retains manual labels across rename, deletion and a full replay', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await createLabel('work')
    await updateTransaction({ ...(await entry(message)), labels: ['work'] })
    await updateLabel('work', 'reimbursable')
    await replaceSmsLedger([message], () => {})
    expect((await entry(message)).labels).toEqual(['reimbursable'])
    await deleteLabel('reimbursable')
    await replaceSmsLedger([message], () => {})
    expect((await entry(message)).labels).toEqual([])
  })

  it('clears a deleted category from SMS rules instead of recreating it', async () => {
    await saveUserSmsRules([
      {
        id: 'only',
        when: { merchantContains: ['uber'] },
        then: { action: 'label', category: 'Travel' },
      },
      {
        id: 'more',
        when: { merchantContains: ['ola'] },
        then: { action: 'label', category: 'travel', label: 'commute' },
      },
      {
        id: 'other',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', category: 'food' },
      },
    ])
    expect(await countRulesUsingCategories(['travel'])).toBe(2)
    await deleteCategory('travel')
    // A rule that only set the category is gone; one that also labels keeps its label.
    expect((await loadSmsRules()).map((rule) => [rule.id, rule.then])).toEqual([
      ['more', { action: 'label', label: 'commute' }],
      ['other', { action: 'label', category: 'food' }],
    ])
    const message = spend('1', 'UBER INDIA SYSTEMS')
    await applyIncomingSms(message)
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE name='travel'").get()!.n,
    ).toBe(0)
    expect((await entry(message)).category).toBe('')
  })

  it('renames and merges the category named by SMS rules', async () => {
    await saveUserSmsRules([
      {
        id: 'r',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', category: 'food' },
      },
    ])
    await renameCategory('food', 'dining')
    expect((await loadSmsRules())[0]!.then).toEqual({ action: 'label', category: 'dining' })
    await renameCategory('dining', 'bills')
    expect((await loadSmsRules())[0]!.then).toEqual({ action: 'label', category: 'bills' })
    const message = spend('1')
    await applyIncomingSms(message)
    expect((await entry(message)).category).toBe('bills')
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE name IN ('food','dining')").get()!
        .n,
    ).toBe(0)
  })

  it('does not recreate a default category deleted before any merchant used it', async () => {
    await deleteCategory('food')
    const message = spend('1')
    await applyIncomingSms(message)
    expect((await entry(message)).category).toBe('')
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE name='food'").get()!.n).toBe(
      0,
    )
  })

  it('sends an unused default category to the category it was merged into', async () => {
    await renameCategory('food', 'bills')
    const message = spend('1')
    await applyIncomingSms(message)
    expect((await entry(message)).category).toBe('bills')
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE name='food'").get()!.n).toBe(
      0,
    )
  })

  it('respects deleted default categories and follows category renames and merges', async () => {
    const first = spend('1')
    await applyIncomingSms(first)
    await renameCategory('food', 'dining')
    expect(await catalogueCategoryId(db, 'food')).toBe('cat:food')
    await updateTransaction(
      { ...(await entry(first)), note: 'Lunch' },
      { rememberMerchant: true, applyToPast: true },
    )
    await renameCategory('dining', 'shopping')
    expect(await catalogueCategoryId(db, 'food')).toBe('cat:shopping')
    expect(
      sqlite.prepare('SELECT category_id FROM merchant_preference_revisions').get()!.category_id,
    ).toBe('cat:shopping')
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect((await entry(first)).category).toBe('shopping')
    await deleteCategory('shopping')
    await applyIncomingSms(spend('2'))
    expect(await catalogueCategoryId(db, 'food')).toBeNull()
    expect(
      sqlite
        .prepare("SELECT COUNT(*) AS n FROM categories WHERE name IN ('food','shopping')")
        .get()!.n,
    ).toBe(0)
    expect((await entry(spend('2'))).category).toBe('')
  })

  it('refreshes presentation without changing any financial facts, review state or manual entries', async () => {
    await applyIncomingSms(spend('1', 'UBER INDIA SYSTEMS'))
    await applyIncomingSms({
      ...spend('2'),
      sender: 'VM-ICICIT-S',
      body: 'Transaction of Rs.500.00 on ICICI Bank A/c XX321. UPI Ref 123456789012.',
    })
    await applyIncomingSms({
      ...spend('3'),
      sender: 'VM-ICICIT-S',
      body: 'Payment of Rs 5,000.00 has been received on your ICICI Bank Credit Card XX2222 through Bharat Bill Payment System.',
    })
    sqlite.exec(`INSERT INTO transactions (id,amount_paise,direction,kind,origin,note,received_at,created_at,updated_at)
      VALUES ('manual',10000,'debit','spend','manual','UBER','2026-10-01','2026-10-01','2026-10-01');
      DELETE FROM sms_enrichments; UPDATE transactions SET note=merchant, category_id=NULL WHERE kind='spend' AND origin='sms';`)
    const financial = financialSnapshot()
    const manual = sqlite.prepare("SELECT * FROM transactions WHERE id='manual'").get()
    const sources = sqlite.prepare('SELECT * FROM sms_events').all()
    await refreshSmsEnrichment()
    expect(financialSnapshot()).toEqual(financial)
    expect(sqlite.prepare("SELECT * FROM transactions WHERE id='manual'").get()).toEqual(manual)
    expect(sqlite.prepare('SELECT * FROM sms_events').all()).toEqual(sources)
    expect(
      sqlite
        .prepare("SELECT category_id FROM transactions WHERE kind IN ('unknown','transfer')")
        .all(),
    ).toEqual([{ category_id: null }, { category_id: null }])
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('projects an old-version event from a fresh parse but leaves the stored parse for a reload', async () => {
    await applyIncomingSms(spend('1', 'UBER INDIA SYSTEMS'))
    // A snapshot from an older parser that read a different payee.
    const stale = JSON.parse(
      (sqlite.prepare('SELECT parsed_json FROM sms_events').get() as { parsed_json: string })
        .parsed_json,
    ) as Record<string, unknown>
    sqlite
      .prepare('UPDATE sms_events SET parsed_json = ?, parser_version = 1')
      .run(JSON.stringify({ ...stale, merchant: 'OLD PARSE' }))
    sqlite.exec('DELETE FROM sms_enrichments; UPDATE transactions SET note=NULL')
    const sources = sqlite.prepare('SELECT * FROM sms_events').all()
    const financial = financialSnapshot()
    await refreshSmsEnrichment()
    expect((await entry(spend('1'))).note).toBe('Uber')
    // Only a reload, which also rebooks amount, direction and outcome, restamps the event.
    expect(sqlite.prepare('SELECT * FROM sms_events').all()).toEqual(sources)
    expect(financialSnapshot()).toEqual(financial)
  })

  it('rolls back categories, metadata and presentation if refresh fails', async () => {
    await applyIncomingSms(spend('1', 'AXELIA SOLUTIONS'))
    sqlite.exec(`DELETE FROM sms_enrichments; UPDATE transactions SET note=merchant,category_id=NULL;
      DELETE FROM categories WHERE id='cat:health'; DELETE FROM merchant_category_mappings WHERE category_key='health';
      CREATE TRIGGER reject_enrichment BEFORE UPDATE ON transactions BEGIN SELECT RAISE(ABORT,'refresh failure'); END;`)
    const before = sqlite.prepare('SELECT * FROM transactions').all()
    await expect(refreshSmsEnrichment()).rejects.toThrow('refresh failure')
    expect(sqlite.prepare('SELECT * FROM transactions').all()).toEqual(before)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sms_enrichments').get()!.n).toBe(0)
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM categories WHERE id='cat:health'").get()!.n,
    ).toBe(0)
  })

  it('does not let a secondary paired message replace primary presentation', async () => {
    const debit = {
      ...spend('1'),
      body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS. Ref 987654321012.',
    }
    const credit = {
      ...spend('2'),
      sender: 'JD-ICICIB-T',
      body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS. Ref 987654321012.',
    }
    await applyIncomingSms(debit)
    await applyIncomingSms(credit)
    expect(await loadTransactions()).toHaveLength(1)
    await createLabel('savings')
    await updateTransaction({
      ...(await entry(debit)),
      note: 'Savings transfer',
      labels: ['savings'],
    })
    sqlite
      .prepare('UPDATE sms_enrichments SET catalogue_version=0 WHERE message_id=?')
      .run(credit.id)
    await refreshSmsEnrichment()
    expect(await entry(debit)).toMatchObject({
      kind: 'transfer',
      note: 'Savings transfer',
      labels: ['savings'],
    })
    await replaceSmsLedger([debit, credit], () => {})
    expect(await entry(debit)).toMatchObject({
      kind: 'transfer',
      note: 'Savings transfer',
      labels: ['savings'],
    })
  })

  it('stores an account condition and the time a rule starts', async () => {
    const saved = await saveUserSmsRules([
      {
        id: 'later',
        when: { accountId: 'acct:salary', merchantContains: ['cafe'] },
        then: { action: 'label', category: 'food' },
        appliesFrom: 1_700_000_000_000,
        appliesUntil: 1_700_000_060_000,
      },
    ])
    expect(saved[0]).toMatchObject({
      id: 'later',
      when: { accountId: 'acct:salary', merchantContains: ['cafe'] },
      appliesFrom: 1_700_000_000_000,
      appliesUntil: 1_700_000_060_000,
    })
    expect(await loadSmsRules()).toEqual(saved)
  })

  it('applies a label and category rule to a past text', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const rule = {
      id: 'lunch',
      source: 'user' as const,
      when: { merchantContains: ['zomato'] },
      then: { action: 'label' as const, category: 'dining out', label: 'lunch' },
    }
    await saveUserSmsRules([rule])
    expect(await entry(message)).toMatchObject({ category: 'dining out', labels: ['lunch'] })
    const past = await loadPastSmsFacts()
    expect(
      countPastRuleChanges(
        [],
        [rule],
        past.map((facts) => ({ facts })),
      ),
    ).toBe(1)
  })

  it('keeps the text own account in a rebuild when a rule books it elsewhere', async () => {
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    const message = spend('1')
    const phases: (string | undefined)[] = []
    await replaceSmsLedger([message], (progress) => phases.push(progress.phase))
    expect((await entry(message)).accountId).toBe(salary!.id)
    // The card the text names stays saved, so no second pass is needed and
    // removing the rule can put the text back on it.
    expect(phases).not.toContain('linking')
    await saveUserSmsRules([])
    const card = (await entry(message)).accountId
    expect(card).toBeTruthy()
    expect(card).not.toBe(salary!.id)
  })

  it('does not count a past text whose category the person set', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const rule = {
      id: 'food',
      source: 'user' as const,
      when: { merchantContains: ['zomato'] },
      then: { action: 'label' as const, category: 'groceries' },
    }
    let past = await loadPastRuleRows()
    expect(countPastRuleChanges([], [rule], past.rows, past.accounts)).toBe(1)
    await updateTransaction({ ...(await entry(message)), category: 'dining out' })
    past = await loadPastRuleRows()
    expect(countPastRuleChanges([], [rule], past.rows, past.accounts)).toBe(0)
  })

  it('re-checks account conditions on past texts when the account last 4 changes', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const card = (await entry(message)).accountId!
    await saveUserSmsRules([
      {
        id: 'card',
        when: { accountId: card },
        then: { action: 'label', category: 'dining out' },
      },
    ])
    expect((await entry(message)).category).toBe('dining out')
    const record = (await loadAccountRecords()).find((row) => row.id === card)!
    await updateAccount(card, { ...record, last4: '9999' })
    expect((await entry(message)).category).not.toBe('dining out')
  })

  it('sets the account on a past text and keeps a later manual account', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    const wallet = await createAccountRecord({
      name: 'Wallet',
      type: 'wallet',
      institution: null,
      last4: null,
      icon_key: null,
      emoji: null,
    })
    expect(salary && wallet).toBeTruthy()
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    expect((await entry(message)).accountId).toBe(salary!.id)
    await updateTransaction({ ...(await entry(message)), accountId: wallet!.id })
    expect((await entry(message)).accountId).toBe(wallet!.id)
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    expect((await entry(message)).accountId).toBe(wallet!.id)
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect((await entry(message)).accountId).toBe(wallet!.id)
    await replaceSmsLedger([message], () => {})
    expect((await entry(message)).accountId).toBe(wallet!.id)
    expect((await entry(message)).accountId).not.toBe(salary!.id)
  })

  it('does not treat a backfilled or merged account as a manual account edit', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const linked = (await entry(message)).accountId
    expect(linked).toBeTruthy()
    sqlite
      .prepare(
        `UPDATE transactions SET account_id = NULL WHERE id = ?;
         UPDATE sms_enrichments SET result_json = '{"appliedAccountId":null}', catalogue_version = 0`,
      )
      .run((await entry(message)).id)
    expect(await backfillSmsAccounts()).toBe(true)
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    expect((await entry(message)).accountId).toBe(salary!.id)

    const wallet = await createAccountRecord({
      name: 'Wallet',
      type: 'wallet',
      institution: null,
      last4: null,
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([])
    await mergeAccounts([salary!.id], linked!)
    await saveUserSmsRules([
      {
        id: 'wallet',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: wallet!.id },
      },
    ])
    expect((await entry(message)).accountId).toBe(wallet!.id)
  })

  it('keeps matching an account condition after the rule moves the row', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const card = (await entry(message)).accountId
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'move',
        when: { accountId: card! },
        then: { action: 'label', accountId: salary!.id, category: 'dining out', label: 'lunch' },
      },
    ])
    expect(await entry(message)).toMatchObject({
      accountId: salary!.id,
      category: 'dining out',
      labels: ['lunch'],
    })
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(message)).toMatchObject({
      accountId: salary!.id,
      category: 'dining out',
      labels: ['lunch'],
    })
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject({
      accountId: salary!.id,
      category: 'dining out',
      labels: ['lunch'],
    })
  })

  it('does not let an account rule use the other side of a transfer', async () => {
    const debit = {
      ...spend('1'),
      body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS. Ref 987654321012.',
    }
    const credit = {
      ...spend('2'),
      sender: 'JD-ICICIB-T',
      body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS. Ref 987654321012.',
    }
    await applyIncomingSms(debit)
    await applyIncomingSms(credit)
    const booked = await entry(debit)
    expect(booked.kind).toBe('transfer')
    expect(booked.counterpartyAccountId).toBeTruthy()
    await saveUserSmsRules([
      {
        id: 'same-side',
        when: { instrument: 'imps' },
        then: { action: 'label', accountId: booked.counterpartyAccountId! },
      },
    ])
    expect(await entry(debit)).toMatchObject({
      accountId: booked.accountId,
      counterpartyAccountId: booked.counterpartyAccountId,
    })
    const stored = JSON.parse(
      (
        sqlite
          .prepare('SELECT result_json FROM sms_enrichments WHERE message_id=?')
          .get(debit.id) as {
          result_json: string
        }
      ).result_json,
    ) as { fields?: { account?: { source?: string } }; appliedAccountId?: string }
    expect(stored.fields?.account?.source).toBe('rule')
    expect(stored.appliedAccountId).toBe(booked.accountId)
    await replaceSmsLedger([debit, credit], () => {})
    expect(await entry(debit)).toMatchObject({
      kind: 'transfer',
      accountId: booked.accountId,
      counterpartyAccountId: booked.counterpartyAccountId,
    })
  })

  it('does not lock the account when a purpose change swaps sides', async () => {
    const message = {
      ...spend('1'),
      body: 'Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 111122223333.',
    }
    await applyIncomingSms(message)
    const row = await entry(message)
    const next = classificationForPurpose(
      {
        kind: row.kind,
        direction: row.direction,
        accountId: row.accountId,
        counterpartyAccountId: row.counterpartyAccountId,
        accountLast4: row.accountLast4,
        counterpartyLast4: row.counterpartyAccountLast4,
      },
      'transfer',
    )
    await updateTransaction({
      ...row,
      kind: next.kind,
      direction: next.direction,
      accountId: next.accountId,
      counterpartyAccountId: next.counterpartyAccountId,
    })
    const stored = sqlite.prepare('SELECT result_json FROM sms_enrichments').get() as {
      result_json: string
    }
    expect(JSON.parse(stored.result_json).accountEdited).not.toBe(true)
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    // The rule names the text's own account, which is the destination of this transfer.
    expect(await entry(message)).toMatchObject({
      accountId: null,
      counterpartyAccountId: salary!.id,
    })
  })

  it('does not lock the text own account when only the other side of a transfer is picked', async () => {
    const message = {
      ...spend('1'),
      body: 'Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 111122223333.',
    }
    await applyIncomingSms(message)
    const own = (await entry(message)).accountId
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    const rule = {
      id: 'salary',
      when: { merchantContains: ['zomato'] },
      then: { action: 'label' as const, accountId: salary!.id },
    }
    await saveUserSmsRules([rule])
    const row = await entry(message)
    expect(row.accountId).toBe(salary!.id)
    const next = classificationForPurpose(
      {
        kind: row.kind,
        direction: row.direction,
        accountId: row.accountId,
        counterpartyAccountId: row.counterpartyAccountId,
        accountLast4: row.accountLast4,
        counterpartyLast4: row.counterpartyAccountLast4,
      },
      'transfer',
    )
    const source = await createAccountRecord({
      name: 'Source',
      type: 'wallet',
      institution: null,
      last4: null,
      icon_key: null,
      emoji: null,
    })
    // Turn the credit into a transfer and fill in only the missing source.
    await updateTransaction({
      ...row,
      kind: next.kind,
      direction: next.direction,
      accountId: source!.id,
      counterpartyAccountId: next.counterpartyAccountId,
    })
    expect(await entry(message)).toMatchObject({
      kind: 'transfer',
      accountId: source!.id,
      counterpartyAccountId: salary!.id,
    })
    const stored = sqlite.prepare('SELECT result_json FROM sms_enrichments').get() as {
      result_json: string
    }
    expect(JSON.parse(stored.result_json).accountEdited).not.toBe(true)
    // The rule still owns the text's side: removing it puts the text's own account back,
    // and the source the person picked stays, through a refresh and a replay.
    await saveUserSmsRules([])
    const expected = { kind: 'transfer', accountId: source!.id, counterpartyAccountId: own }
    expect(await entry(message)).toMatchObject(expected)
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(message)).toMatchObject(expected)
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject(expected)
  })

  it('puts a past text back on its own account when the account rule is removed', async () => {
    const past = spend('1')
    await applyIncomingSms(past)
    const card = (await entry(past)).accountId
    expect(card).toBeTruthy()
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    const rule = {
      id: 'salary',
      when: { merchantContains: ['zomato'] },
      then: { action: 'label' as const, accountId: salary!.id },
    }
    await saveUserSmsRules([rule])
    // A text booked while the rule exists records the account it had without it.
    const later = spend('2')
    await applyIncomingSms(later)
    expect((await entry(past)).accountId).toBe(salary!.id)
    expect((await entry(later)).accountId).toBe(salary!.id)
    await saveUserSmsRules([])
    expect((await entry(past)).accountId).toBe(card)
    expect((await entry(later)).accountId).toBe(card)
    // Editing the rule to stop matching reverts too, and survives a refresh.
    await saveUserSmsRules([rule])
    await saveUserSmsRules([{ ...rule, when: { merchantContains: ['swiggy'] } }])
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect((await entry(past)).accountId).toBe(card)
  })

  it('reverts a rule account on a row saved before the base account was recorded', async () => {
    const past = spend('1')
    await applyIncomingSms(past)
    const card = (await entry(past)).accountId
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    expect((await entry(past)).accountId).toBe(salary!.id)
    const stored = sqlite.prepare('SELECT message_id, result_json FROM sms_enrichments').get() as {
      message_id: string
      result_json: string
    }
    const legacy = JSON.parse(stored.result_json) as Record<string, unknown>
    delete legacy.ruleAccount
    sqlite
      .prepare('UPDATE sms_enrichments SET result_json=? WHERE message_id=?')
      .run(JSON.stringify(legacy), stored.message_id)
    await saveUserSmsRules([])
    expect((await entry(past)).accountId).toBe(card)
  })

  it('reverts to the linked account when the rule was applied before the text was linked', async () => {
    const past = spend('1')
    await applyIncomingSms(past)
    const card = (await entry(past)).accountId
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    expect((await entry(past)).accountId).toBe(salary!.id)
    const stored = sqlite.prepare('SELECT message_id, result_json FROM sms_enrichments').get() as {
      message_id: string
      result_json: string
    }
    const unlinked = JSON.parse(stored.result_json) as Record<string, unknown>
    unlinked.ruleAccount = { id: salary!.id, baseId: null }
    sqlite
      .prepare('UPDATE sms_enrichments SET result_json=? WHERE message_id=?')
      .run(JSON.stringify(unlinked), stored.message_id)
    await saveUserSmsRules([])
    expect((await entry(past)).accountId).toBe(card)
  })

  it('moves a manual account with the sides when the purpose becomes transfer', async () => {
    const message = {
      ...spend('1'),
      body: 'Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 111122223333.',
    }
    await applyIncomingSms(message)
    const wallet = await createAccountRecord({
      name: 'Wallet',
      type: 'wallet',
      institution: null,
      last4: null,
      icon_key: null,
      emoji: null,
    })
    await updateTransaction({ ...(await entry(message)), accountId: wallet!.id })
    const row = await entry(message)
    expect(row).toMatchObject({ kind: 'income', accountId: wallet!.id })
    const next = classificationForPurpose(
      {
        kind: row.kind,
        direction: row.direction,
        accountId: row.accountId,
        counterpartyAccountId: row.counterpartyAccountId,
        accountLast4: row.accountLast4,
        counterpartyLast4: row.counterpartyAccountLast4,
      },
      'transfer',
    )
    await updateTransaction({
      ...row,
      kind: next.kind,
      direction: next.direction,
      accountId: next.accountId,
      counterpartyAccountId: next.counterpartyAccountId,
    })
    const expected = { kind: 'transfer', accountId: null, counterpartyAccountId: wallet!.id }
    expect(await entry(message)).toMatchObject(expected)
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(message)).toMatchObject(expected)
    // A full replay books the text as a credit again before the purpose change.
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject(expected)
  })

  it('keeps both sides of a transfer the person picked through a full replay', async () => {
    const message = {
      ...spend('1'),
      body: 'Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 111122223333.',
    }
    await applyIncomingSms(message)
    const row = await entry(message)
    const make = (name: string) =>
      createAccountRecord({
        name,
        type: 'wallet',
        institution: null,
        last4: null,
        icon_key: null,
        emoji: null,
      })
    const source = await make('Source')
    const destination = await make('Destination')
    await updateTransaction({
      ...row,
      kind: 'transfer',
      direction: 'debit',
      accountId: source!.id,
      counterpartyAccountId: destination!.id,
    })
    const expected = {
      kind: 'transfer',
      accountId: source!.id,
      counterpartyAccountId: destination!.id,
    }
    expect(await entry(message)).toMatchObject(expected)
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject(expected)
    // Changing only the destination of that transfer is kept too.
    const other = await make('Other')
    await updateTransaction({ ...(await entry(message)), counterpartyAccountId: other!.id })
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject({ ...expected, counterpartyAccountId: other!.id })
  })

  it('keeps a rule account on the receiving side when a credit becomes a transfer', async () => {
    const message = {
      ...spend('1'),
      body: 'Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 111122223333.',
    }
    await applyIncomingSms(message)
    const own = (await entry(message)).accountId
    expect(own).toBeTruthy()
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id },
      },
    ])
    const row = await entry(message)
    expect(row).toMatchObject({ kind: 'income', accountId: salary!.id })
    const next = classificationForPurpose(
      {
        kind: row.kind,
        direction: row.direction,
        accountId: row.accountId,
        counterpartyAccountId: row.counterpartyAccountId,
        accountLast4: row.accountLast4,
        counterpartyLast4: row.counterpartyAccountLast4,
      },
      'transfer',
    )
    await updateTransaction({
      ...row,
      kind: next.kind,
      direction: next.direction,
      accountId: next.accountId,
      counterpartyAccountId: next.counterpartyAccountId,
    })
    const onRule = { kind: 'transfer', accountId: null, counterpartyAccountId: salary!.id }
    expect(await entry(message)).toMatchObject(onRule)
    await replaceSmsLedger([message], () => {})
    expect(await entry(message)).toMatchObject(onRule)
    // The rule still owns that side, so removing it puts the text's own account back.
    await saveUserSmsRules([])
    expect(await entry(message)).toMatchObject({
      kind: 'transfer',
      accountId: null,
      counterpartyAccountId: own,
    })
  })

  it('counts past texts with the merchant preference a refresh applies to them', async () => {
    const first = spend('1')
    const past = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    await updateTransaction(
      { ...(await entry(first)), kind: 'transfer' },
      { rememberMerchant: true, rememberFields: ['kind'], applyToPast: true },
    )
    expect(await entry(past)).toMatchObject({ kind: 'transfer' })
    const { rows, accounts } = await loadPastRuleRows()
    const transfer = {
      id: 'zomato',
      source: 'user' as const,
      when: { merchantContains: ['zomato'] },
      then: { action: 'transfer' as const },
    }
    // Both texts are transfers already: one by hand, one by the remembered choice.
    expect(countPastRuleChanges([], [transfer], rows, accounts)).toBe(0)
  })

  describe('the second leg of a transfer', () => {
    const at = Date.parse('2026-10-06T05:00:00Z')
    const debitLeg: IncomingSms = {
      id: 'd1',
      sender: 'VM-HDFCBK-S',
      source: 'live',
      receivedAt: at,
      body: 'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS.',
    }
    const creditLeg: IncomingSms = {
      id: 'c1',
      sender: 'JD-ICICIB-T',
      source: 'live',
      receivedAt: at + 1000,
      body: 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.',
    }
    const wallet = (name: string) =>
      createAccountRecord({
        name,
        type: 'wallet',
        institution: null,
        last4: null,
        icon_key: null,
        emoji: null,
      })

    it('keeps both accounts the person picked when the other leg joins on a replay', async () => {
      await applyIncomingSms(debitLeg)
      await applyIncomingSms(creditLeg)
      const row = await entry(debitLeg)
      expect(row.kind).toBe('transfer')
      expect((await entry(creditLeg)).id).toBe(row.id)
      const source = await wallet('Source')
      const destination = await wallet('Destination')
      await updateTransaction({
        ...row,
        accountId: source!.id,
        counterpartyAccountId: destination!.id,
      })
      const expected = {
        kind: 'transfer',
        accountId: source!.id,
        counterpartyAccountId: destination!.id,
      }
      expect(await entry(debitLeg)).toMatchObject(expected)
      sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
      await refreshSmsEnrichment()
      expect(await entry(debitLeg)).toMatchObject(expected)
      await replaceSmsLedger([debitLeg, creditLeg], () => {})
      expect(await entry(debitLeg)).toMatchObject(expected)
      expect((await entry(creditLeg)).id).toBe((await entry(debitLeg)).id)
    })

    it('keeps the first text in charge of a rule account when the other leg joins', async () => {
      await applyIncomingSms(debitLeg)
      const own = (await entry(debitLeg)).accountId
      expect(own).toBeTruthy()
      const source = await wallet('Source')
      await saveUserSmsRules([
        {
          id: 'source',
          when: { accountLast4: '1111' },
          then: { action: 'label', accountId: source!.id },
        },
      ])
      expect((await entry(debitLeg)).accountId).toBe(source!.id)
      await applyIncomingSms(creditLeg)
      const joined = await entry(creditLeg)
      expect(joined.id).toBe((await entry(debitLeg)).id)
      // The rule matched the first text, so it still holds that text's side.
      expect(joined).toMatchObject({ kind: 'transfer', accountId: source!.id })
      const destination = joined.counterpartyAccountId
      expect(destination).toBeTruthy()
      const primary = sqlite
        .prepare("SELECT result_json FROM sms_enrichments WHERE message_id='d1'")
        .get() as { result_json: string }
      expect(JSON.parse(primary.result_json).ruleAccount).toEqual({ id: source!.id, baseId: own })
      const secondary = sqlite
        .prepare("SELECT result_json FROM sms_enrichments WHERE message_id='c1'")
        .get() as { result_json: string }
      expect(JSON.parse(secondary.result_json).ruleAccount).toBeUndefined()
      // Removing the rule puts the text's own account back, on its own side.
      await saveUserSmsRules([])
      expect(await entry(debitLeg)).toMatchObject({
        kind: 'transfer',
        accountId: own,
        counterpartyAccountId: destination,
      })
    })
  })

  it('counts past texts from an account merged into the one a rule names', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const card = (await entry(message)).accountId
    const keeper = await createAccountRecord({
      name: 'Everyday',
      type: 'credit_card',
      institution: null,
      last4: null,
      icon_key: null,
      emoji: null,
    })
    await mergeAccounts([card!], keeper!.id)
    const rule = {
      id: 'everyday',
      source: 'user' as const,
      when: { accountId: keeper!.id },
      then: { action: 'label' as const, category: 'dining out' },
    }
    const past = await loadPastRuleRows()
    expect(past.rows[0]?.facts.accountId).toBe(keeper!.id)
    expect(countPastRuleChanges([], [rule], past.rows, past.accounts)).toBe(1)
    await saveUserSmsRules([rule])
    expect((await entry(message)).category).toBe('dining out')
  })

  it('takes a deleted rule off past texts when its account is deleted', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const before = await entry(message)
    await saveUserSmsRules([
      {
        id: 'card',
        when: { accountId: before.accountId! },
        then: { action: 'label', category: 'dining out', label: 'lunch' },
      },
    ])
    expect(await entry(message)).toMatchObject({ category: 'dining out', labels: ['lunch'] })
    await deleteAccounts([before.accountId!])
    expect(await loadSmsRules()).toEqual([])
    expect(await entry(message)).toMatchObject({
      accountId: null,
      category: before.category,
      labels: before.labels,
    })
  })

  it('puts a row back on its own account when the rule account is deleted', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const card = (await entry(message)).accountId
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    await saveUserSmsRules([
      {
        id: 'salary',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', accountId: salary!.id, category: 'dining out' },
      },
    ])
    expect((await entry(message)).accountId).toBe(salary!.id)
    await deleteAccounts([salary!.id])
    expect(await entry(message)).toMatchObject({ accountId: card, category: 'dining out' })
  })

  it('ignores past texts for an ignore rule and restores them when the rule is removed', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    expect((await entry(message)).ignored).toBe(false)
    await saveUserSmsRules([
      { id: 'hide', when: { merchantContains: ['zomato'] }, then: { action: 'ignore' } },
    ])
    expect((await entry(message)).ignored).toBe(true)
    const provenance = sqlite.prepare('SELECT result_json FROM sms_enrichments').get() as {
      result_json: string
    }
    expect(JSON.parse(provenance.result_json).fields.ignored.source).toBe('rule')
    await saveUserSmsRules([])
    expect((await entry(message)).ignored).toBe(false)
  })

  it('keeps the previous rule on past texts when an edit applies only to new texts', async () => {
    const past = spend('1')
    await applyIncomingSms(past)
    await saveUserSmsRules([
      {
        id: 'lunch',
        when: { merchantContains: ['zomato'] },
        then: { action: 'label', category: 'dining out' },
      },
    ])
    expect((await entry(past)).category).toBe('dining out')
    const old = (await loadSmsRules())[0]!
    const now = past.receivedAt + 60_000
    await saveUserSmsRules(
      nextRuleList({
        rules: [old],
        editingId: old.id,
        draft: { ...old, then: { action: 'label', category: 'groceries' } },
        choice: 'new',
        nowMs: now,
        pastId: 'lunch-past',
      }),
    )
    expect((await entry(past)).category).toBe('dining out')
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect((await entry(past)).category).toBe('dining out')
    await replaceSmsLedger([past], () => {})
    expect((await entry(past)).category).toBe('dining out')
    const future = { ...spend('2'), receivedAt: now + 1000 }
    await applyIncomingSms(future)
    expect((await entry(future)).category).toBe('groceries')
    await replaceSmsLedger([past, future], () => {})
    expect((await entry(past)).category).toBe('dining out')
    expect((await entry(future)).category).toBe('groceries')
  })

  it('does not match an account condition from a manual move onto an account with no last 4', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    const linked = (await entry(message)).accountId
    const wallet = await createAccountRecord({
      name: 'Wallet',
      type: 'wallet',
      institution: null,
      last4: null,
      icon_key: null,
      emoji: null,
    })
    await updateTransaction({ ...(await entry(message)), accountId: wallet!.id })
    await saveUserSmsRules([
      {
        id: 'cash',
        when: { accountId: wallet!.id },
        then: { action: 'label', category: 'cash spend' },
      },
    ])
    // The text still belongs to the card last 4 printed. Moving it by hand does not
    // make an account condition true, and the chosen account stays.
    expect(await entry(message)).toMatchObject({
      accountId: wallet!.id,
      category: 'food',
    })
    expect(linked).toBeTruthy()
    expect(linked).not.toBe(wallet!.id)
  })

  it('leaves past texts alone when a rule applies only to new texts', async () => {
    const past = spend('1')
    await applyIncomingSms(past)
    const before = await entry(past)
    const salary = await createAccountRecord({
      name: 'Salary',
      type: 'bank',
      institution: null,
      last4: '2222',
      icon_key: null,
      emoji: null,
    })
    const appliesFrom = past.receivedAt + 60_000
    await saveUserSmsRules([
      {
        id: 'later',
        when: { merchantContains: ['zomato'] },
        then: {
          action: 'label',
          category: 'dining out',
          label: 'lunch',
          accountId: salary!.id,
        },
        appliesFrom,
      },
    ])
    expect(await entry(past)).toMatchObject({
      category: before.category,
      labels: before.labels,
      accountId: before.accountId,
    })
    sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
    await refreshSmsEnrichment()
    expect(await entry(past)).toMatchObject({
      category: before.category,
      labels: before.labels,
      accountId: before.accountId,
    })
    await replaceSmsLedger([past], () => {})
    expect(await entry(past)).toMatchObject({
      category: before.category,
      labels: before.labels,
      accountId: before.accountId,
    })
    const future = { ...spend('2'), receivedAt: appliesFrom + 1000 }
    await applyIncomingSms(future)
    expect(await entry(future)).toMatchObject({
      category: 'dining out',
      labels: ['lunch'],
      accountId: salary!.id,
    })
    await replaceSmsLedger([past, future], () => {})
    expect(await entry(past)).toMatchObject({
      category: before.category,
      accountId: before.accountId,
      labels: before.labels,
    })
    expect(await entry(future)).toMatchObject({
      category: 'dining out',
      labels: ['lunch'],
      accountId: salary!.id,
    })
  })

  it('does not hide an older text when a sender ignore starts later', async () => {
    const past = spend('1')
    await applyIncomingSms(past)
    const appliesFrom = past.receivedAt + 60_000
    await saveUserSmsRules([
      {
        id: 'later',
        when: { senderPrefixes: ['HDFC'] },
        then: { action: 'ignore' },
        appliesFrom,
      },
    ])
    expect(await entry(past)).toMatchObject({ kind: 'spend', ignored: false })
    await replaceSmsLedger([past], () => {})
    expect(await entry(past)).toMatchObject({ kind: 'spend', ignored: false })
    const future = { ...spend('9'), receivedAt: appliesFrom + 1000 }
    expect(await applyIncomingSms(future)).toBe(false)
    expect(
      sqlite.prepare('SELECT transaction_id FROM sms_messages WHERE message_id=?').get(future.id),
    ).toBeUndefined()
  })
})
