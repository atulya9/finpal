import { describe, expect, it } from 'vitest'
import type { AccountRecord } from './db/accounts'
import type { CategoryRecord } from './db/categories'
import {
  buildEditedTransaction,
  groupEditorAmount,
  hasEditorChanges,
  parseEditorAmount,
  type EditorDraft,
} from './transactionEditor'
import { classificationForPurpose } from './txnKind'
import type { ManualTransaction, TxPurpose } from './types'

const bank: AccountRecord = {
  id: 'bank',
  name: 'HDFC',
  institution: 'HDFC',
  last4: '4421',
  type: 'bank',
  icon_key: 'hdfc',
  emoji: null,
}
const wallet: AccountRecord = {
  id: 'wallet',
  name: 'Wallet',
  institution: null,
  last4: null,
  type: 'wallet',
  icon_key: null,
  emoji: '👛',
}
const accounts = [bank, wallet]
const categories: CategoryRecord[] = [{ id: 'food', name: 'food', emoji: '🍜', kind: 'spend' }]
const labelCatalog = [
  { id: 'lbl-work', name: 'work' },
  { id: 'lbl-trip', name: 'trip' },
]
const base: ManualTransaction = {
  id: 'transaction',
  amountPaise: 50000,
  note: 'Lunch',
  merchant: 'Original merchant',
  direction: 'debit',
  kind: 'spend',
  category: 'food',
  categoryId: 'food',
  categoryEmoji: '🍜',
  labels: ['work'],
  labelIds: ['lbl-work'],
  accountId: 'bank',
  accountName: 'HDFC',
  accountInstitution: 'HDFC',
  accountLast4: '4421',
  accountType: 'bank',
  accountIconKey: 'hdfc',
  counterpartyAccountId: null,
  counterpartyAccountName: '',
  counterpartyAccountInstitution: null,
  counterpartyAccountLast4: null,
  counterpartyAccountType: null,
  counterpartyAccountIconKey: null,
  ignored: false,
  confirmed: true,
  smsTexts: [{ sender: 'BANK', body: 'Paid Rs.500' }],
  createdAt: '2026-10-18T15:12:00.000Z',
}
const draft: EditorDraft = {
  amountText: '500',
  note: 'Lunch',
  category: 'food',
  purpose: 'spend',
  when: new Date(base.createdAt),
  accountId: 'bank',
  toAccountId: null,
  labels: ['work'],
  ignored: false,
}

function build(patch: Partial<EditorDraft> = {}) {
  return buildEditedTransaction(base, { ...draft, ...patch, accounts, categories, labelCatalog })
}

describe('parseEditorAmount', () => {
  it.each([
    ['500', 50000],
    ['12.50', 1250],
    ['1,23,456.78', 12345678],
    [' ₹ 1,234.5 ', 123450],
    ['1.', 100],
    ['0.01', 1],
    ['0002.00', 200],
  ])('parses %s into integer paise', (text, expected) => {
    expect(parseEditorAmount(text)).toBe(expected)
  })

  it.each([
    '',
    ' ',
    '₹',
    '0',
    '0.00',
    '-0',
    '-1',
    '-',
    '.',
    '.50',
    '1.234',
    'abc',
    '1e3',
    'Infinity',
    '1.2.3',
    '9007199254740992',
  ])('rejects %s', (text) => {
    expect(parseEditorAmount(text)).toBeNull()
  })
})

describe('buildEditedTransaction', () => {
  it('recomputes category and label ids from the draft', () => {
    const row = build({ labels: ['Trip', 'new-one'], category: 'FOOD' })
    expect(row?.labelIds).toEqual(['lbl-trip'])
    expect(row?.categoryId).toBe('food')
    expect(build({ category: 'unsaved' })?.categoryId).toBeNull()
    expect(build({ category: '' })?.categoryId).toBeNull()
  })

  it('maps the draft and preserves SMS/provenance fields without mutating the base', () => {
    const labels = ['family', 'holiday']
    const when = new Date('2026-10-20T08:30:00.000Z')
    const result = build({
      amountText: '₹1,234.56',
      note: '  Team lunch  ',
      labels,
      when,
      ignored: true,
      accountId: 'wallet',
    })!
    expect(result).toEqual({
      ...base,
      amountPaise: 123456,
      note: 'Team lunch',
      labels,
      labelIds: [],
      ignored: true,
      createdAt: when.toISOString(),
      accountId: 'wallet',
      accountName: 'Wallet',
      accountInstitution: null,
      accountLast4: null,
      accountType: 'wallet',
      accountIconKey: null,
    })
    expect(result.labels).not.toBe(labels)
    expect(base.note).toBe('Lunch')
    expect(result.smsTexts).toEqual(base.smsTexts)
  })

  it('returns no writable row for invalid amounts', () => {
    expect(build({ amountText: '' })).toBeNull()
    expect(build({ amountText: '0' })).toBeNull()
  })

  it('clears category emoji and all account display fields when unset', () => {
    expect(build({ category: '', accountId: null })).toMatchObject({
      category: '',
      categoryId: null,
      categoryEmoji: null,
      accountId: null,
      accountName: '',
      accountInstitution: null,
      accountLast4: null,
      accountType: null,
      accountIconKey: null,
    })
  })

  it('uses the stored category emoji, falling back for a category outside the catalog', () => {
    expect(
      buildEditedTransaction(base, {
        ...draft,
        accounts,
        labelCatalog,
        categories: [{ ...categories[0], emoji: '🥗' }],
      })?.categoryEmoji,
    ).toBe('🥗')
    expect(build({ category: 'archived' })?.categoryEmoji).toBe('🍜')
  })

  it('maps transfer sides and preserves its hidden category', () => {
    expect(build({ purpose: 'transfer', toAccountId: 'wallet' })).toMatchObject({
      direction: 'debit',
      kind: 'transfer',
      accountId: 'bank',
      counterpartyAccountId: 'wallet',
      counterpartyAccountName: 'Wallet',
      counterpartyAccountType: 'wallet',
      category: 'food',
    })
    expect(build({ purpose: 'transfer', accountId: null, toAccountId: 'wallet' })).toMatchObject({
      accountId: null,
      counterpartyAccountId: 'wallet',
    })
  })

  it('never produces a transfer with the same account on both sides', () => {
    expect(build({ purpose: 'transfer', toAccountId: 'bank' })).toMatchObject({
      accountId: 'bank',
      counterpartyAccountId: null,
      counterpartyAccountName: '',
      counterpartyAccountLast4: null,
    })
  })

  it.each([
    ['spend', 'debit'],
    ['income', 'credit'],
    ['transfer', 'debit'],
  ] as const)('maps %s to its purpose and direction', (purpose, direction) => {
    expect(build({ purpose })).toMatchObject({ kind: purpose, direction })
  })

  function switchTo(row: ManualTransaction, purpose: TxPurpose) {
    const switched = classificationForPurpose(
      { ...row, counterpartyLast4: row.counterpartyAccountLast4 },
      purpose,
    )
    return buildEditedTransaction(row, {
      ...draft,
      purpose,
      accountId: switched.accountId,
      toAccountId: switched.counterpartyAccountId,
      accounts,
      categories,
      labelCatalog,
    })!
  }

  it('keeps an incoming payment on the destination side when switched to transfer and back', () => {
    const income = { ...base, kind: 'income' as const, direction: 'credit' as const }
    const transfer = switchTo(income, 'transfer')
    expect(transfer).toMatchObject({
      kind: 'transfer',
      direction: 'debit',
      accountId: null,
      counterpartyAccountId: 'bank',
      counterpartyAccountLast4: '4421',
    })
    expect(switchTo(transfer, 'income')).toMatchObject({
      kind: 'income',
      direction: 'credit',
      accountId: 'bank',
      counterpartyAccountId: null,
      counterpartyAccountLast4: null,
    })
  })

  it('chooses the source for expense and destination for income when leaving a transfer', () => {
    const transfer = build({ purpose: 'transfer', toAccountId: 'wallet' })!
    expect(switchTo(transfer, 'spend')).toMatchObject({
      accountId: 'bank',
      counterpartyAccountId: null,
    })
    expect(switchTo(transfer, 'income')).toMatchObject({
      accountId: 'wallet',
      counterpartyAccountId: null,
    })
  })
})

describe('hasEditorChanges', () => {
  it('does not treat an equivalent draft or display-only metadata as an edit', () => {
    expect(hasEditorChanges(base, build()!)).toBe(false)
    expect(
      hasEditorChanges(base, {
        ...base,
        categoryEmoji: '🥗',
        accountName: 'Renamed',
        merchant: 'Another merchant',
        confirmed: false,
        smsTexts: [],
      }),
    ).toBe(false)
    expect(
      hasEditorChanges(
        { ...base, labels: ['work', 'family'] },
        { ...base, labels: ['family', 'work', 'work'] },
      ),
    ).toBe(false)
  })

  it.each([
    { amountPaise: 1 },
    { direction: 'credit' },
    { kind: 'transfer' },
    { note: '' },
    { category: '' },
    { accountId: null },
    { counterpartyAccountId: 'wallet' },
    { labels: [] },
    { ignored: true },
    { createdAt: '2026-10-20T00:00:00.000Z' },
  ] satisfies Partial<ManualTransaction>[])('detects persisted changes: %j', (patch) => {
    expect(hasEditorChanges(base, { ...base, ...patch })).toBe(true)
  })
})

describe('groupEditorAmount', () => {
  it.each([
    ['25656', '25,656'],
    ['125000.5', '1,25,000.5'],
    ['999', '999'],
    ['10000000', '1,00,00,000'],
    ['12.', '12.'],
    ['', ''],
    ['abc', 'abc'],
    ['1,25,000', '1,25,000'],
    ['125,000', '1,25,000'],
    ['0012345', '12,345'],
    ['0.5', '0.5'],
  ])('%s → %s', (text, expected) => expect(groupEditorAmount(text)).toBe(expected))
})
