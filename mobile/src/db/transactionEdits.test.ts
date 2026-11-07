/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURRENT_SCHEMA_SQL, SEED_CATEGORIES } from './schema'
import { applyIncomingSms } from '../sms/applySms'
import type { IncomingSms } from '../sms/capture'
import { addTransactionLabel, createLabel } from './labels'
import {
  deleteTransaction,
  loadTransactionById,
  setTransactionsConfirmed,
  updateTransaction,
} from './transactions'
import { backfillManualEdits } from './manualEdits'
import { replaceSmsLedger } from '../sms/reloadLedger'
import { loadTransactionEditSnapshot, restoreTransactionEditSnapshot } from './transactionEdits'
import { loadMerchantPreferenceStatus } from './merchantPreferences'
import { refreshSmsEnrichment, undoMerchantPreference } from './smsEnrichment'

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
afterEach(() => {
  sqlite.close()
  vi.useRealTimers()
})

function spend(id: string, merchant = 'ZOMATO LIMITED'): IncomingSms {
  return {
    id,
    sender: 'VM-HDFCBK-S',
    source: 'live',
    receivedAt: Date.parse('2026-10-06T05:00:00Z') + Number(id.replace(/\D/g, '') || 0) * 1000,
    body: `Rs.500.00 spent on HDFC Bank Credit Card XX1111 at ${merchant}.`,
  }
}
function incoming(id: string): IncomingSms {
  return {
    ...spend(id),
    body: `Rs.500.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 11112222333${id}.`,
  }
}
async function entry(message: IncomingSms) {
  const id = sqlite
    .prepare('SELECT transaction_id FROM sms_messages WHERE message_id=?')
    .get(message.id)!.transaction_id as string
  return (await loadTransactionById(id))!
}
function pins() {
  return sqlite
    .prepare(
      `SELECT message_id,override_name,name_set,override_category_id,category_set,
    override_labels_json,override_kind,override_ignored FROM sms_enrichments ORDER BY message_id`,
    )
    .all()
}
function manual() {
  sqlite.exec(`INSERT INTO transactions (id,amount_paise,direction,kind,origin,received_at,created_at,updated_at,
    account_id,counterparty_account_id,category_id,merchant,note,instrument,upi_ref,account_last4,counterparty_last4,
    balance_after_paise,confidence,confirmed_at,ignored_at) VALUES
    ('manual',12345,'credit','income','manual','2026-10-01T01:00:00Z','2026-09-30','2026-10-01',
    'from','to','cat:bills','Original merchant','Original note','cash','manual-ref','1234','5678',40000,'medium',NULL,'2026-10-02');`)
}

describe('transaction edit snapshots', () => {
  it('returns null for a missing transaction', async () => {
    expect(await loadTransactionEditSnapshot('missing')).toBeNull()
  })

  it('round-trips a manual row, all columns and label links through JSON', async () => {
    manual()
    await createLabel('original')
    await createLabel('edited')
    await addTransactionLabel(db, 'manual', 'original')
    const before = await loadTransactionById('manual')
    const snapshot = (await loadTransactionEditSnapshot('manual'))!
    expect(snapshot.enrichments).toEqual([])
    expect(
      await updateTransaction(
        {
          ...before!,
          amountPaise: 99999,
          direction: 'debit',
          kind: 'transfer',
          note: 'Changed',
          category: 'shopping',
          labels: ['edited'],
          accountId: 'to',
          counterpartyAccountId: null,
          ignored: false,
          createdAt: '2026-10-20T00:00:00Z',
        },
        { pinSelections: true, rememberMerchant: true },
      ),
    ).toEqual({ preferenceRevisionId: null })
    await restoreTransactionEditSnapshot(JSON.parse(JSON.stringify(snapshot)))
    expect(await loadTransactionById('manual')).toEqual(before)
    expect(await loadTransactionEditSnapshot('manual')).toEqual(snapshot)
  })

  it.each([false, true])(
    'restores an SMS row and removes autosave pins (review: %s)',
    async (review) => {
      const message = review
        ? {
            ...spend('1'),
            sender: 'VM-ICICIT-S',
            body: 'Transaction of Rs.500.00 on ICICI Bank A/c XX321. UPI Ref 123456789012.',
          }
        : spend('1')
      await applyIncomingSms(message)
      const row = await entry(message)
      if (review) expect(row).toMatchObject({ kind: 'unknown', confirmed: false })
      await createLabel('edited')
      const before = await entry(message)
      const snapshot = (await loadTransactionEditSnapshot(row.id))!
      const beforePins = pins()
      expect(beforePins).toMatchObject([
        { name_set: 0, category_set: 0, override_kind: null, override_ignored: null },
      ])
      await updateTransaction(
        {
          ...before,
          amountPaise: 54321,
          direction: 'credit',
          kind: 'income',
          note: 'Changed',
          category: 'shopping',
          labels: ['edited'],
          accountId: 'to',
          counterpartyAccountId: null,
          ignored: true,
          createdAt: '2026-10-20T00:00:00Z',
        },
        { pinSelections: true },
      )
      await updateTransaction(
        { ...(await entry(message)), kind: 'transfer', note: 'Changed again' },
        { pinSelections: true },
      )
      expect(pins()).toMatchObject([
        { name_set: 1, category_set: 1, override_kind: 'transfer', override_ignored: 1 },
      ])
      await restoreTransactionEditSnapshot(JSON.parse(JSON.stringify(snapshot)))
      expect(await entry(message)).toEqual(before)
      expect(pins()).toEqual(beforePins)
      expect(sqlite.prepare('SELECT * FROM transactions WHERE id=?').get(row.id)).toEqual(
        snapshot.transaction,
      )
      sqlite.exec('UPDATE sms_enrichments SET catalogue_version=0')
      await refreshSmsEnrichment()
      expect(await entry(message)).toEqual(before)
    },
  )

  it('restores existing explicit clears, labels, kind and ignored pins', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await createLabel('original')
    await updateTransaction(
      {
        ...(await entry(message)),
        note: '',
        category: '',
        labels: ['original'],
        kind: 'transfer',
        ignored: true,
      },
      { pinSelections: true },
    )
    const before = await entry(message)
    const snapshot = (await loadTransactionEditSnapshot(before.id))!
    const beforePins = pins()
    await updateTransaction(
      { ...before, note: 'Changed', category: 'food', labels: [], kind: 'spend', ignored: false },
      { pinSelections: true },
    )
    await restoreTransactionEditSnapshot(snapshot)
    expect(await entry(message)).toEqual(before)
    expect(pins()).toEqual(beforePins)
    expect(sqlite.prepare('SELECT * FROM transactions WHERE id=?').get(before.id)).toEqual(
      snapshot.transaction,
    )
  })

  it('restores pins on every leg of a paired SMS transaction', async () => {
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
    sqlite
      .prepare(
        "UPDATE sms_enrichments SET override_name='Other leg',name_set=1,override_kind='income',override_ignored=1 WHERE message_id=?",
      )
      .run(credit.id)
    const before = await entry(debit)
    const snapshot = (await loadTransactionEditSnapshot(before.id))!
    const beforePins = pins()
    expect(snapshot.enrichments).toHaveLength(2)
    await updateTransaction(
      { ...before, note: 'New transfer', category: 'shopping', ignored: true },
      { pinSelections: true },
    )
    await restoreTransactionEditSnapshot(snapshot)
    expect(await entry(debit)).toEqual(before)
    expect(pins()).toEqual(beforePins)
  })

  it('keeps the original enrichment baseline when undoing an edit of a remembered row', async () => {
    const first = spend('1'),
      past = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    const { preferenceRevisionId } = await updateTransaction(
      { ...(await entry(first)), kind: 'transfer', ignored: true },
      { rememberMerchant: true, applyToPast: true },
    )
    const before = await entry(past)
    const snapshot = (await loadTransactionEditSnapshot(before.id))!
    await updateTransaction(
      { ...before, kind: 'income', direction: 'credit', ignored: false },
      { pinSelections: true },
    )
    await restoreTransactionEditSnapshot(snapshot)
    expect(await entry(past)).toEqual(before)
    await undoMerchantPreference(preferenceRevisionId!)
    expect(await entry(past)).toMatchObject({
      note: 'Zomato',
      category: 'food',
      kind: 'spend',
      direction: 'debit',
      ignored: false,
    })
  })

  it('drops preferences remembered in the session so applyToPast cannot re-apply them', async () => {
    const first = spend('1'),
      past = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    const before = await entry(first),
      beforePast = await entry(past)
    const snapshot = (await loadTransactionEditSnapshot(before.id))!
    const { preferenceRevisionId } = await updateTransaction(
      { ...before, note: 'Dinner', category: 'shopping' },
      { pinSelections: true, rememberMerchant: true, applyToPast: true },
    )
    expect(await entry(past)).toMatchObject({ note: 'Dinner', category: 'shopping' })
    await restoreTransactionEditSnapshot(snapshot, {
      preferenceRevisionIds: [preferenceRevisionId!],
    })
    expect(await entry(first)).toEqual(before)
    expect(await entry(past)).toEqual(beforePast)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM merchant_preference_revisions').get()!.n).toBe(
      0,
    )
  })

  it('skips labels deleted since the snapshot instead of failing', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await createLabel('gone')
    await updateTransaction(
      { ...(await entry(message)), labels: ['gone'] },
      { pinSelections: true },
    )
    const snapshot = (await loadTransactionEditSnapshot((await entry(message)).id))!
    sqlite.exec("DELETE FROM transaction_labels; DELETE FROM labels WHERE name='gone'")
    await restoreTransactionEditSnapshot(snapshot)
    expect((await entry(message)).labels).toEqual([])
  })

  it('rolls back the entire restore if restoring labels fails', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await createLabel('original')
    await updateTransaction(
      { ...(await entry(message)), labels: ['original'] },
      { pinSelections: true },
    )
    const snapshot = (await loadTransactionEditSnapshot((await entry(message)).id))!
    await updateTransaction(
      { ...(await entry(message)), note: 'Changed', labels: [] },
      { pinSelections: true },
    )
    const edited = await loadTransactionEditSnapshot(snapshot.transaction.id)
    sqlite.exec(
      "CREATE TRIGGER reject_label BEFORE INSERT ON transaction_labels BEGIN SELECT RAISE(ABORT,'label restore failed'); END;",
    )
    await expect(restoreTransactionEditSnapshot(snapshot)).rejects.toThrow('label restore failed')
    expect(await loadTransactionEditSnapshot(snapshot.transaction.id)).toEqual(edited)
  })
})

describe('remember revisions and undo', () => {
  it('returns an id only when saving a preference', async () => {
    const message = spend('1')
    await applyIncomingSms(message)
    await createLabel('work')
    expect(await updateTransaction(await entry(message), { pinSelections: true })).toEqual({
      preferenceRevisionId: null,
    })
    const result = await updateTransaction(
      { ...(await entry(message)), labels: ['work'] },
      { rememberMerchant: true },
    )
    expect(result.preferenceRevisionId).toEqual(expect.any(Number))
    expect(sqlite.prepare('SELECT id FROM merchant_preference_revisions').get()!.id).toBe(
      result.preferenceRevisionId,
    )
    expect(
      sqlite.prepare('SELECT revision_id FROM merchant_preference_revision_labels').get()!
        .revision_id,
    ).toBe(result.preferenceRevisionId)
    expect(await updateTransaction(await entry(message), { rememberMerchant: false })).toEqual({
      preferenceRevisionId: null,
    })
  })

  it('undoes applyToPast on unedited rows, retaining personal edits and unrelated labels', async () => {
    const first = spend('1'),
      past = spend('2'),
      edited = spend('3'),
      credit = incoming('4')
    for (const label of ['work', 'personal']) await createLabel(label)
    for (const message of [first, past, edited, credit]) await applyIncomingSms(message)
    await addTransactionLabel(db, (await entry(past)).id, 'personal')
    await updateTransaction(
      { ...(await entry(edited)), note: 'Personal payment', category: 'shopping' },
      { pinSelections: true },
    )
    const beforePast = await entry(past),
      beforeEdited = await entry(edited),
      beforeCredit = await entry(credit)
    const { preferenceRevisionId } = await updateTransaction(
      {
        ...(await entry(first)),
        note: 'Investing',
        category: 'investments',
        labels: ['work'],
        kind: 'transfer',
        ignored: true,
      },
      { pinSelections: true, rememberMerchant: true, applyToPast: true },
    )
    expect(await entry(past)).toMatchObject({
      note: 'Investing',
      category: 'investments',
      kind: 'transfer',
      ignored: true,
    })
    expect((await entry(past)).labels.sort()).toEqual(['personal', 'work'])
    await undoMerchantPreference(preferenceRevisionId!)
    expect(await entry(past)).toEqual(beforePast)
    expect(await entry(edited)).toEqual(beforeEdited)
    expect(await entry(credit)).toEqual(beforeCredit)
    expect(await entry(first)).toMatchObject({
      note: 'Investing',
      kind: 'transfer',
      ignored: true,
      labels: ['work'],
    })
    expect(sqlite.prepare('SELECT * FROM merchant_preference_revisions').all()).toEqual([])
    expect(sqlite.prepare('SELECT * FROM merchant_preference_revision_labels').all()).toEqual([])
    await undoMerchantPreference(preferenceRevisionId!)
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('restores the preceding revision without removing it', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-06T06:00:00Z'))
    const first = spend('1'),
      past = spend('2')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    const previous = await updateTransaction(
      { ...(await entry(first)), note: 'Previous' },
      { rememberMerchant: true, applyToPast: true },
    )
    const latest = await updateTransaction(
      { ...(await entry(first)), note: 'Latest', kind: 'transfer', ignored: true },
      { rememberMerchant: true, applyToPast: true },
    )
    await undoMerchantPreference(latest.preferenceRevisionId!)
    expect(await entry(past)).toMatchObject({ note: 'Previous', kind: 'spend', ignored: false })
    expect(sqlite.prepare('SELECT id FROM merchant_preference_revisions').all()).toEqual([
      { id: previous.preferenceRevisionId },
    ])
    const futureOnly = await updateTransaction(
      { ...(await entry(first)), note: 'Future only' },
      { rememberMerchant: true },
    )
    expect((await loadMerchantPreferenceStatus((await entry(first)).id))?.preference?.name).toBe(
      'Future only',
    )
    expect((await entry(past)).note).toBe('Previous')
    await undoMerchantPreference(previous.preferenceRevisionId!)
    expect((await entry(past)).note).toBe('Zomato')
    expect(sqlite.prepare('SELECT id FROM merchant_preference_revisions').all()).toEqual([
      { id: futureOnly.preferenceRevisionId },
    ])
  })

  it('rolls back revision deletion and enrichment changes if refreshing past rows fails', async () => {
    const first = spend('1'),
      past = spend('2')
    await createLabel('work')
    await applyIncomingSms(first)
    await applyIncomingSms(past)
    const { preferenceRevisionId } = await updateTransaction(
      { ...(await entry(first)), note: 'Remembered', labels: ['work'] },
      { rememberMerchant: true, applyToPast: true },
    )
    const transactions = sqlite.prepare('SELECT * FROM transactions ORDER BY id').all()
    const enrichments = sqlite.prepare('SELECT * FROM sms_enrichments ORDER BY message_id').all()
    sqlite.exec(
      "CREATE TRIGGER reject_undo BEFORE UPDATE ON transactions WHEN NEW.origin_ref='2' AND NEW.note='Zomato' BEGIN SELECT RAISE(ABORT,'undo failed'); END;",
    )
    await expect(undoMerchantPreference(preferenceRevisionId!)).rejects.toThrow('undo failed')
    expect(sqlite.prepare('SELECT * FROM transactions ORDER BY id').all()).toEqual(transactions)
    expect(sqlite.prepare('SELECT * FROM sms_enrichments ORDER BY message_id').all()).toEqual(
      enrichments,
    )
    expect(sqlite.prepare('SELECT id FROM merchant_preference_revisions').get()!.id).toBe(
      preferenceRevisionId,
    )
    expect(
      sqlite.prepare('SELECT revision_id FROM merchant_preference_revision_labels').get()!
        .revision_id,
    ).toBe(preferenceRevisionId)
  })
})

describe('merchant preference status', () => {
  it('returns null for missing and manual transactions', async () => {
    manual()
    expect(await loadMerchantPreferenceStatus('missing')).toBeNull()
    expect(await loadMerchantPreferenceStatus('manual')).toBeNull()
  })

  it('loads selections as names and counts only other unedited matching primary legs', async () => {
    const first = spend('1'),
      past = spend('2'),
      named = spend('3'),
      categorized = spend('4'),
      credit = incoming('5'),
      other = spend('6', 'UBER INDIA SYSTEMS')
    const secondary = spend('7')
    for (const message of [first, past, named, categorized, credit, other, secondary])
      await applyIncomingSms(message)
    // A matching secondary leg on another merchant's row must not count.
    const secondaryId = (await entry(secondary)).id
    sqlite
      .prepare('UPDATE sms_messages SET transaction_id=? WHERE message_id=?')
      .run((await entry(other)).id, secondary.id)
    sqlite.prepare('DELETE FROM transactions WHERE id=?').run(secondaryId)
    await updateTransaction({ ...(await entry(named)), note: 'Edited name' })
    await updateTransaction({ ...(await entry(categorized)), category: 'shopping' })
    const id = (await entry(first)).id
    const status = (await loadMerchantPreferenceStatus(id))!
    expect(status).toEqual({
      merchantKey: (await entry(first)).enrichment!.merchantKey,
      direction: 'debit',
      preference: null,
      pastCount: 1,
    })
    await createLabel('work')
    await createLabel('reimbursable')
    await updateTransaction(
      {
        ...(await entry(first)),
        note: 'Lunch',
        category: 'dining',
        labels: ['work', 'reimbursable'],
        kind: 'transfer',
        ignored: true,
      },
      { pinSelections: true, rememberMerchant: true, applyToPast: true },
    )
    expect(await loadMerchantPreferenceStatus(id)).toEqual({
      ...status,
      preference: {
        name: 'Lunch',
        category: 'dining',
        labels: ['reimbursable', 'work'],
        kind: 'transfer',
        ignored: true,
        fields: ['name', 'category', 'labels', 'kind', 'ignored'],
      },
    })
  })

  it('remembers only the chosen fields for future texts', async () => {
    const first = spend('1'),
      later = spend('2')
    await applyIncomingSms(first)
    const id = (await entry(first)).id
    await updateTransaction(
      { ...(await entry(first)), note: 'Lunch', category: 'dining', ignored: true },
      { pinSelections: true, rememberMerchant: true, rememberFields: ['category'] },
    )
    expect((await loadMerchantPreferenceStatus(id))!.preference).toMatchObject({
      category: 'dining',
      fields: ['category'],
    })
    // Sent after the preference, so it applies without applyToPast.
    await applyIncomingSms({ ...later, receivedAt: Date.now() + 60_000 })
    const next = await entry(later)
    expect(next.category).toBe('dining')
    expect(next.note).not.toBe('Lunch')
    expect(next.ignored).toBe(false)
  })

  it('uses the original credit direction after incoming rows become debit transfers', async () => {
    const first = incoming('1'),
      past = incoming('2'),
      debit = spend('3')
    for (const message of [first, past, debit]) await applyIncomingSms(message)
    const current = await entry(first)
    await updateTransaction(
      {
        ...current,
        note: 'Incoming transfer',
        kind: 'transfer',
        direction: 'debit',
        accountId: null,
        counterpartyAccountId: current.accountId,
      },
      { pinSelections: true, rememberMerchant: true, applyToPast: true },
    )
    expect((await entry(past)).direction).toBe('debit')
    await updateTransaction(
      { ...(await entry(debit)), note: 'Outgoing' },
      { pinSelections: true, rememberMerchant: true, applyToPast: true },
    )
    expect(await loadMerchantPreferenceStatus(current.id)).toMatchObject({
      direction: 'credit',
      pastCount: 1,
      preference: { name: 'Incoming transfer', kind: 'transfer' },
    })
    expect(
      sqlite.prepare('SELECT direction FROM merchant_preference_revisions ORDER BY id').all(),
    ).toEqual([{ direction: 'credit' }, { direction: 'debit' }])
  })

  describe('unnamed-payee preferences', () => {
    const body = (text: string, id: string, extra: Partial<IncomingSms> = {}): IncomingSms => ({
      id,
      sender: 'VM-HDFCBK-S',
      source: 'live',
      receivedAt: Date.parse('2026-10-06T05:00:00Z') + Number(id) * 1000,
      body: text,
      ...extra,
    })
    const credit = (id: string, last4 = '1111') =>
      body(`Rs.700.00 credited to A/c XX${last4} on 06-10-26. Ref 5550${id}.`, id)
    const debit = (id: string) =>
      body(`Rs.700.00 debited from A/c XX1111 on 06-10-26. Ref 6660${id}.`, id)
    const named = (id: string) =>
      body(`Rs.700.00 credited to A/c XX1111 from ZOMATO LIMITED. UPI Ref 7770${id}.`, id)

    it('offers Remember for income and card-payment texts with no payee', async () => {
      const income = credit('1')
      const cardPayment = body(
        'Rs.20,000.00 debited from A/c XX1111 towards credit card payment XX9999.',
        '2',
      )
      await applyIncomingSms(income)
      await applyIncomingSms(cardPayment)
      expect((await loadMerchantPreferenceStatus((await entry(income)).id))?.merchantKey).toBe(
        'unnamed:HDFC:1111:credit',
      )
      const transfer = await entry(cardPayment)
      expect(transfer.kind).toBe('transfer')
      expect((await loadMerchantPreferenceStatus(transfer.id))?.merchantKey).toBe(
        'unnamed:HDFC:1111:debit',
      )
    })

    it('applies only to the same bank, account and direction, also after a reload', async () => {
      const first = credit('1'),
        past = credit('2'),
        other = credit('3', '2222'),
        opposite = debit('4'),
        payee = named('5')
      for (const message of [first, past, other, opposite, payee]) await applyIncomingSms(message)
      const id = (await entry(first)).id
      expect((await loadMerchantPreferenceStatus(id))!.pastCount).toBe(1)
      await updateTransaction(
        { ...(await entry(first)), note: 'Salary' },
        {
          pinSelections: true,
          rememberMerchant: true,
          applyToPast: true,
          rememberFields: ['name'],
        },
      )
      const check = async () => {
        expect((await entry(first)).note).toBe('Salary')
        expect((await entry(past)).note).toBe('Salary')
        expect((await entry(other)).note).not.toBe('Salary')
        expect((await entry(opposite)).note).not.toBe('Salary')
        expect((await entry(payee)).note).not.toBe('Salary')
      }
      await check()
      const later = credit('6')
      await applyIncomingSms({ ...later, receivedAt: Date.now() + 60_000 })
      expect((await entry(later)).note).toBe('Salary')
      await replaceSmsLedger([first, past, other, opposite, payee, later], () => {})
      await check()
      expect((await entry(later)).note).toBe('Salary')
    })

    it('does not apply a named-merchant preference to an unnamed text', async () => {
      const first = named('1'),
        unnamed = credit('2')
      await applyIncomingSms(first)
      await applyIncomingSms(unnamed)
      await updateTransaction(
        { ...(await entry(first)), note: 'Zomato refund' },
        { pinSelections: true, rememberMerchant: true, applyToPast: true },
      )
      expect((await entry(unnamed)).note).not.toBe('Zomato refund')
    })

    it('has no key for a review text with no direction', async () => {
      const review = body('Rs.700.00 transaction alert on A/c XX1111.', '1')
      await applyIncomingSms(review)
      const rows = sqlite.prepare('SELECT merchant_key FROM sms_enrichments').all()
      expect(rows.every((row) => row.merchant_key === null)).toBe(true)
    })
  })
})

describe('manual edits across an SMS reload', () => {
  const text = (id: string, body: string, receivedAt: number): IncomingSms => ({
    id,
    sender: 'VM-HDFCBK',
    body,
    receivedAt,
    source: 'inbox',
  })
  const at = Date.parse('2026-10-10T10:00:00.000Z')
  const spend = text(
    'sms:spend',
    'Rs.500.00 debited from a/c **1234 to SHOP via UPI Ref 111222333444',
    at,
  )

  async function bookedRow(id = spend.id) {
    return db.getFirstAsync<{
      id: string
      received_at: string
      amount_paise: number
      confirmed_at: string | null
      kind: string
    }>(
      `SELECT t.id, t.received_at, t.amount_paise, t.confirmed_at, t.kind FROM transactions t
       JOIN sms_messages m ON m.transaction_id = t.id WHERE m.message_id = ?`,
      id,
    )
  }

  it('keeps an edited date and amount, and leaves an untouched row alone', async () => {
    await applyIncomingSms(spend)
    const before = await bookedRow()
    const row = (await loadTransactionById(before!.id))!
    const date = '2026-10-08T06:30:00.000Z'
    await updateTransaction({ ...row, createdAt: date, amountPaise: 12_300 })
    await replaceSmsLedger([spend], () => {})
    const after = await bookedRow()
    expect(after?.received_at).toBe(date)
    expect(after?.amount_paise).toBe(12_300)
    await replaceSmsLedger([spend], () => {})
    expect((await bookedRow())?.received_at).toBe(date)
  })

  it('pins only the field changed', async () => {
    await applyIncomingSms(spend)
    const row = (await loadTransactionById((await bookedRow())!.id))!
    await updateTransaction({ ...row, amountPaise: 12_300 })
    await replaceSmsLedger([spend], () => {})
    const after = await bookedRow()
    expect(after?.amount_paise).toBe(12_300)
    expect(Date.parse(after!.received_at)).toBe(at)
  })

  it('keeps an edited row when its text no longer books, and not a deleted one', async () => {
    await applyIncomingSms(spend)
    const row = (await loadTransactionById((await bookedRow())!.id))!
    await updateTransaction({ ...row, note: 'Mine', amountPaise: 12_300 })
    // A text the parser now drops: an OTP-shaped body under the same message id.
    const dropped = text(spend.id, 'Your OTP is 123456', at)
    await replaceSmsLedger([dropped], () => {})
    const kept = await bookedRow()
    expect(kept?.amount_paise).toBe(12_300)
    await replaceSmsLedger([dropped], () => {})
    expect(
      (
        sqlite.prepare("SELECT COUNT(*) AS n FROM transactions WHERE origin='sms'").get() as {
          n: number
        }
      ).n,
    ).toBe(1)
    // A rebuild gives the row a new id.
    await deleteTransaction((await bookedRow())!.id)
    await replaceSmsLedger([dropped], () => {})
    expect(await bookedRow()).toBeNull()
  })

  it('keeps a confirmed review confirmed', async () => {
    const review: IncomingSms = {
      id: 'sms:review',
      sender: 'VM-ICICIT-S',
      body: 'Transaction of Rs.500.00 on ICICI Bank A/c XX321. UPI Ref 123456789012.',
      receivedAt: at,
      source: 'inbox',
    }
    await applyIncomingSms(review)
    const row = (await bookedRow(review.id))!
    expect(row).toMatchObject({ kind: 'unknown', confirmed_at: null })
    const loaded = (await loadTransactionById(row.id))!
    await updateTransaction({ ...loaded, kind: 'spend', direction: 'debit' })
    const settled = await bookedRow(review.id)
    expect(settled?.confirmed_at).not.toBeNull()
    await replaceSmsLedger([review], () => {})
    const after = await bookedRow(review.id)
    expect(after?.confirmed_at).toBe(settled?.confirmed_at)
    expect(after?.kind).toBe('spend')
  })

  it('backfills edits made before v28, and not an untouched row', async () => {
    const other = text(
      'sms:other',
      'Rs.90.00 debited from a/c **1234 to CAFE via UPI Ref 999888777666',
      at + 86_400_000,
    )
    await applyIncomingSms(spend)
    await applyIncomingSms(other)
    const row = (await loadTransactionById((await bookedRow())!.id))!
    const date = '2026-10-08T06:30:00.000Z'
    await updateTransaction({ ...row, createdAt: date, amountPaise: 12_300 })
    // As an older build leaves it: the row holds the edit and nothing records it.
    sqlite.exec('UPDATE sms_enrichments SET manual_edit_json = NULL')
    await backfillManualEdits(db)
    const stored = sqlite
      .prepare('SELECT message_id FROM sms_enrichments WHERE manual_edit_json IS NOT NULL')
      .all() as { message_id: string }[]
    expect(stored.map((item) => item.message_id)).toEqual([spend.id])
    await replaceSmsLedger([spend, other], () => {})
    expect(await bookedRow()).toMatchObject({ received_at: date, amount_paise: 12_300 })
    expect(Date.parse((await bookedRow(other.id))!.received_at)).toBe(other.receivedAt)
  })

  it('does not duplicate a paired row when its primary text stops booking', async () => {
    await applyIncomingSms(spend)
    const row = (await loadTransactionById((await bookedRow())!.id))!
    const leg = text(
      'sms:leg',
      'Rs.500.00 credited to a/c **5678 from a/c **1234. UPI Ref 111222333444',
      at + 30_000,
    )
    await applyIncomingSms(leg)
    await updateTransaction({ ...row, amountPaise: 12_300 })
    const stored = sqlite
      .prepare('SELECT message_id FROM sms_messages WHERE transaction_id = ?')
      .all(row.id) as { message_id: string }[]
    expect(stored).toHaveLength(2)
    await replaceSmsLedger([text(spend.id, 'Your OTP is 123456', at), leg], () => {})
    const rows = sqlite.prepare("SELECT amount_paise FROM transactions WHERE origin='sms'").all()
    expect(rows).toEqual([{ amount_paise: 12_300 }])
  })

  it('takes a later refund off a typed amount across a reload', async () => {
    await applyIncomingSms(spend)
    const row = (await loadTransactionById((await bookedRow())!.id))!
    await updateTransaction({ ...row, amountPaise: 40_000 })
    const refund = text(
      'sms:refund',
      'Rs.100.00 reversed to a/c **1234 for UPI Ref 111222333444',
      at + 60_000,
    )
    await applyIncomingSms(refund)
    await replaceSmsLedger([spend, refund], () => {})
    const links = sqlite.prepare('SELECT amount_paise FROM sms_reversal_links').all() as {
      amount_paise: number
    }[]
    const refunded = links.reduce((sum, link) => sum + link.amount_paise, 0)
    expect(refunded).toBe(10_000)
    expect((await bookedRow())?.amount_paise).toBe(30_000)
  })

  it('undo removes the kept edit', async () => {
    await applyIncomingSms(spend)
    const row = (await loadTransactionById((await bookedRow())!.id))!
    const snapshot = (await loadTransactionEditSnapshot(row.id))!
    await updateTransaction({ ...row, amountPaise: 12_300 })
    await restoreTransactionEditSnapshot(snapshot)
    await replaceSmsLedger([spend], () => {})
    expect((await bookedRow())?.amount_paise).toBe(row.amountPaise)
  })
})
