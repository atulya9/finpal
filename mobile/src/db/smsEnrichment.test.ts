/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL, SEED_CATEGORIES } from './schema'
import { applyIncomingSms } from '../sms/applySms'
import { replaceSmsLedger } from '../sms/reloadLedger'
import { loadTransactions, updateTransaction } from './transactions'
import { catalogueCategoryId, refreshSmsEnrichment } from './smsEnrichment'
import { loadSmsRules, saveUserSmsRules } from './smsRules'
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
})
