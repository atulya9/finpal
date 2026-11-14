import { describe, expect, it } from 'vitest'
import {
  accountBalance,
  accountBalances,
  inflowFor,
  sortForBalance,
  type BalanceAccount,
  type BalanceTxn,
} from './accountBalance'

const bank: BalanceAccount = {
  id: 'bank',
  type: 'bank',
  openingBalancePaise: 10_000_00,
  openingBalanceAt: '2026-11-01T00:00:00.000Z',
  creditLimitPaise: null,
}

const card: BalanceAccount = {
  id: 'card',
  type: 'credit_card',
  openingBalancePaise: 2_000_00,
  openingBalanceAt: '2026-11-01T00:00:00.000Z',
  creditLimitPaise: 50_000_00,
}

const none = { openingBalancePaise: null, openingBalanceAt: null }

let seq = 0
function txn(partial: Partial<BalanceTxn> & Pick<BalanceTxn, 'amountPaise'>): BalanceTxn {
  seq += 1
  return {
    id: `t${String(seq).padStart(3, '0')}`,
    accountId: 'bank',
    counterpartyAccountId: null,
    kind: 'spend',
    direction: 'debit',
    receivedAt: '2026-11-05T10:00:00.000Z',
    createdAt: `2026-11-05T10:00:00.${String(seq).padStart(3, '0')}Z`,
    balanceAfterPaise: null,
    ...partial,
  }
}

function balanceOf(account: BalanceAccount, txns: BalanceTxn[]) {
  return accountBalance(account, sortForBalance(txns))
}

describe('inflowFor', () => {
  it('moves a transfer out of the source and into the destination', () => {
    const row = txn({
      amountPaise: 500_00,
      kind: 'transfer',
      accountId: 'bank',
      counterpartyAccountId: 'card',
    })
    expect(inflowFor(row, 'bank')).toBe(-500_00)
    expect(inflowFor(row, 'card')).toBe(500_00)
    expect(inflowFor(row, 'other')).toBe(0)
  })

  it('treats a transfer stored as a credit the same way', () => {
    const row = txn({
      amountPaise: 100,
      kind: 'transfer',
      direction: 'credit',
      counterpartyAccountId: 'card',
    })
    expect(inflowFor(row, 'bank')).toBe(-100)
    expect(inflowFor(row, 'card')).toBe(100)
  })

  it('uses direction for spend, income and unknown', () => {
    expect(inflowFor(txn({ amountPaise: 100, kind: 'income', direction: 'credit' }), 'bank')).toBe(
      100,
    )
    expect(inflowFor(txn({ amountPaise: 100, kind: 'unknown', direction: 'debit' }), 'bank')).toBe(
      -100,
    )
    // A spend's counterparty field never moves money on that account.
    expect(inflowFor(txn({ amountPaise: 100, counterpartyAccountId: 'card' }), 'card')).toBe(0)
  })
})

describe('accountBalance from the opening balance', () => {
  it('is null with no opening balance and no bank text', () => {
    const rows = [txn({ amountPaise: 100 })]
    expect(balanceOf({ ...bank, ...none }, rows)).toEqual({
      accountId: 'bank',
      owed: false,
      balancePaise: null,
      anchor: null,
      lastTxnAt: '2026-11-05T10:00:00.000Z',
    })
    expect(balanceOf({ ...bank, openingBalanceAt: 'nope' }, rows).balancePaise).toBeNull()
  })

  it('adds credits and takes debits from the opening date on, ignored rows included', () => {
    const rows = [
      txn({ amountPaise: 999_00, receivedAt: '2026-10-31T23:59:59.999Z' }),
      txn({ amountPaise: 1_000_00, receivedAt: '2026-11-01T00:00:00.000Z' }),
      txn({ amountPaise: 5_000_00, kind: 'income', direction: 'credit' }),
      txn({ amountPaise: 250_00, kind: 'transfer', counterpartyAccountId: 'card' }),
      txn({ amountPaise: 300_00, accountId: 'card' }),
    ]
    expect(balanceOf(bank, rows)).toEqual({
      accountId: 'bank',
      owed: false,
      balancePaise: 10_000_00 - 1_000_00 + 5_000_00 - 250_00,
      anchor: 'opening',
      lastTxnAt: '2026-11-05T10:00:00.000Z',
    })
  })

  it('has no last transaction when the account has none', () => {
    expect(balanceOf(bank, [])).toMatchObject({ balancePaise: 10_000_00, lastTxnAt: null })
  })

  it('names the newest transaction even when it falls before the opening date', () => {
    const rows = [txn({ amountPaise: 100, receivedAt: '2026-10-20T00:00:00.000Z' })]
    expect(balanceOf(bank, rows)).toMatchObject({
      balancePaise: 10_000_00,
      lastTxnAt: '2026-10-20T00:00:00.000Z',
    })
  })

  it('tracks what is owed on a card', () => {
    const rows = [
      txn({ amountPaise: 1_500_00, accountId: 'card' }),
      txn({ amountPaise: 200_00, accountId: 'card', kind: 'income', direction: 'credit' }),
      txn({ amountPaise: 2_000_00, kind: 'transfer', counterpartyAccountId: 'card' }),
    ]
    const result = balanceOf(card, rows)
    expect(result.owed).toBe(true)
    expect(result.balancePaise).toBe(2_000_00 + 1_500_00 - 200_00 - 2_000_00)
  })

  it('allows a negative balance', () => {
    expect(
      balanceOf({ ...bank, openingBalancePaise: 0 }, [txn({ amountPaise: 50 })]),
    ).toMatchObject({ balancePaise: -50 })
  })
})

describe('accountBalance from the newest bank text', () => {
  it('starts from the newest text and adds what came after it', () => {
    const rows = [
      txn({ amountPaise: 1_000_00, balanceAfterPaise: 1 }),
      txn({
        amountPaise: 2_000_00,
        receivedAt: '2026-11-06T10:00:00.000Z',
        balanceAfterPaise: 6_500_00,
      }),
      txn({ amountPaise: 300_00, receivedAt: '2026-11-07T10:00:00.000Z' }),
    ]
    // The opening balance would say 6,700; the bank's figure wins.
    expect(balanceOf(bank, rows)).toMatchObject({
      balancePaise: 6_200_00,
      anchor: 'bank-text',
      lastTxnAt: '2026-11-07T10:00:00.000Z',
    })
    expect(balanceOf({ ...bank, ...none }, rows)).toMatchObject({
      balancePaise: 6_200_00,
      anchor: 'bank-text',
    })
  })

  it('lets an opening balance entered after the newest text win', () => {
    const rows = [
      txn({ amountPaise: 100_00, balanceAfterPaise: 1_000_00 }),
      txn({ amountPaise: 50_00, receivedAt: '2026-11-12T00:00:00.000Z' }),
    ]
    const later = { ...bank, openingBalancePaise: 800_00, openingBalanceAt: '2026-11-10T00:00:00Z' }
    expect(balanceOf(later, rows)).toMatchObject({ balancePaise: 750_00, anchor: 'opening' })
  })

  it('counts rows at the same instant that sort after the text', () => {
    const at = '2026-11-07T00:00:00.000Z'
    const rows = [
      txn({ amountPaise: 100_00, receivedAt: at }),
      txn({ amountPaise: 200_00, receivedAt: at, balanceAfterPaise: 9_000_00 }),
      txn({ amountPaise: 300_00, receivedAt: at }),
    ]
    expect(balanceOf(bank, rows).balancePaise).toBe(8_700_00)
  })

  it('ignores a text balance on the destination of a transfer', () => {
    const rows = [
      txn({
        amountPaise: 100_00,
        kind: 'transfer',
        accountId: 'other',
        counterpartyAccountId: 'bank',
        balanceAfterPaise: 1,
      }),
    ]
    expect(balanceOf(bank, rows)).toMatchObject({ balancePaise: 10_100_00, anchor: 'opening' })
  })

  it('reads a card text as the limit left, and skips it without a limit', () => {
    const rows = [
      txn({ amountPaise: 3_000_00, accountId: 'card', balanceAfterPaise: 44_000_00 }),
      txn({ amountPaise: 500_00, accountId: 'card', receivedAt: '2026-11-08T00:00:00.000Z' }),
    ]
    expect(balanceOf(card, rows)).toMatchObject({ balancePaise: 6_500_00, anchor: 'bank-text' })
    expect(balanceOf({ ...card, creditLimitPaise: null }, rows)).toMatchObject({
      balancePaise: 2_000_00 + 3_000_00 + 500_00,
      anchor: 'opening',
    })
  })
})

describe('accountBalances', () => {
  it('keys each account by id', () => {
    const rows = [txn({ amountPaise: 100, kind: 'transfer', counterpartyAccountId: 'card' })]
    const map = accountBalances([bank, card], rows)
    expect(map.get('bank')?.balancePaise).toBe(10_000_00 - 100)
    expect(map.get('card')?.balancePaise).toBe(2_000_00 - 100)
  })
})
