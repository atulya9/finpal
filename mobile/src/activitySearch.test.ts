import { describe, expect, it } from 'vitest'
import { transactionMatchesSearch } from './activitySearch'
import type { ManualTransaction } from './types'

function tx(
  partial: Partial<ManualTransaction> &
    Pick<ManualTransaction, 'note' | 'category' | 'labels' | 'amountPaise'>,
): ManualTransaction {
  const direction = partial.direction ?? 'debit'
  return {
    id: 't1',
    categoryId: null,
    categoryEmoji: null,
    labelIds: [],
    accountId: null,
    accountName: '',
    accountInstitution: null,
    accountIconKey: null,
    accountLast4: null,
    accountType: null,
    counterpartyAccountId: null,
    counterpartyAccountName: '',
    counterpartyAccountInstitution: null,
    counterpartyAccountIconKey: null,
    counterpartyAccountLast4: null,
    counterpartyAccountType: null,
    ignored: false,
    smsTexts: [],
    createdAt: '2026-08-15T10:00:00.000Z',
    ...partial,
    direction,
    kind: partial.kind ?? (direction === 'credit' ? 'income' : 'spend'),
  }
}

const coffee = tx({
  note: 'coffee for 5 people',
  category: 'Dining',
  labels: ['weekend', 'goa'],
  amountPaise: 50_000_00,
})

describe('transactionMatchesSearch', () => {
  it('keeps every row when the query is blank', () => {
    expect(transactionMatchesSearch(coffee, '')).toBe(true)
    expect(transactionMatchesSearch(coffee, '   ')).toBe(true)
  })

  it('matches a note substring, ignoring case', () => {
    expect(transactionMatchesSearch(coffee, 'COFFEE')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'for 5')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'tea')).toBe(false)
  })

  it('matches the raw merchant when the note is the display name', () => {
    expect(
      transactionMatchesSearch(
        tx({
          note: 'BigBasket',
          merchant: 'Innovative Retail Pvt. Ltd.',
          category: 'groceries',
          labels: [],
          amountPaise: 50000,
        }),
        'innovative',
      ),
    ).toBe(true)
  })

  it('matches category name, not only the note', () => {
    expect(transactionMatchesSearch(coffee, 'dining')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'fuel')).toBe(false)
  })

  it('matches any label', () => {
    expect(transactionMatchesSearch(coffee, 'goa')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'WEEKEND')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'work')).toBe(false)
  })

  it('matches an exact rupee amount, including ₹ and commas', () => {
    expect(transactionMatchesSearch(coffee, '50000')).toBe(true)
    expect(transactionMatchesSearch(coffee, '₹50,000')).toBe(true)
    expect(transactionMatchesSearch(coffee, '50000.00')).toBe(true)
    expect(transactionMatchesSearch(coffee, '499')).toBe(false)
  })

  it('matches an amount prefix as typed', () => {
    expect(transactionMatchesSearch(coffee, '500')).toBe(true)
    expect(
      transactionMatchesSearch(
        tx({ note: '', category: '', labels: [], amountPaise: 50_00 }),
        '500',
      ),
    ).toBe(false)
  })

  it('requires every token to hit some field', () => {
    expect(transactionMatchesSearch(coffee, 'coffee dining')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'coffee 50000')).toBe(true)
    expect(transactionMatchesSearch(coffee, 'coffee fuel')).toBe(false)
  })

  it('matches the account alias or the bank name', () => {
    const hdfc = tx({
      note: 'lunch',
      category: 'Dining',
      labels: [],
      amountPaise: 400_00,
      accountId: 'a1',
      accountName: 'Salary',
      accountInstitution: 'HDFC',
    })
    expect(transactionMatchesSearch(hdfc, 'salary')).toBe(true)
    expect(transactionMatchesSearch(hdfc, 'hdfc')).toBe(true)
    expect(transactionMatchesSearch(hdfc, 'sbi')).toBe(false)
  })

  it('matches the other account on a transfer', () => {
    const move = tx({
      note: 'shift',
      category: '',
      labels: [],
      amountPaise: 1_000_00,
      kind: 'transfer',
      accountName: 'Salary',
      counterpartyAccountName: 'Groww',
      counterpartyAccountInstitution: 'Groww',
    })
    expect(transactionMatchesSearch(move, 'groww')).toBe(true)
  })
})
