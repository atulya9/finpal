import { describe, expect, it } from 'vitest'
import {
  accountChangedByPerson,
  addLabelForPurpose,
  applyAccountSides,
  countsAsIncome,
  countsAsSpend,
  countsAsTransfer,
  directionForPurpose,
  classificationForPurpose,
  kindForPurpose,
  purposeOf,
  type AccountSide,
} from './txnKind'
import type { ManualTransaction } from './types'

function row(
  partial: Partial<ManualTransaction>,
): Pick<ManualTransaction, 'kind' | 'direction' | 'ignored'> & { confirmed?: boolean } {
  return {
    kind: 'spend',
    direction: 'debit',
    ignored: false,
    ...partial,
  }
}

describe('purposeOf', () => {
  it('uses kind when it is a purpose', () => {
    expect(purposeOf(row({ kind: 'transfer', direction: 'debit' }))).toBe('transfer')
  })

  it('falls back to direction for unknown', () => {
    expect(purposeOf(row({ kind: 'unknown', direction: 'debit' }))).toBe('spend')
    expect(purposeOf(row({ kind: 'unknown', direction: 'credit' }))).toBe('income')
  })
})

describe('directionForPurpose', () => {
  it('maps expense and transfer to debit', () => {
    expect(directionForPurpose('spend')).toBe('debit')
    expect(directionForPurpose('transfer')).toBe('debit')
    expect(directionForPurpose('income')).toBe('credit')
  })
})

describe('metric membership', () => {
  it('keeps transfers out of spend and income', () => {
    const move = row({ kind: 'transfer' })
    expect(countsAsTransfer(move)).toBe(true)
    expect(countsAsSpend(move)).toBe(false)
    expect(countsAsIncome(move)).toBe(false)
  })

  it('ignores every metric when the row is ignored', () => {
    expect(countsAsSpend(row({ kind: 'spend', ignored: true }))).toBe(false)
    expect(countsAsTransfer(row({ kind: 'transfer', ignored: true }))).toBe(false)
  })

  it('leaves an unconfirmed review out of spend', () => {
    expect(countsAsSpend(row({ kind: 'unknown', direction: 'debit', confirmed: false }))).toBe(
      false,
    )
    expect(countsAsIncome(row({ kind: 'unknown', direction: 'credit', confirmed: false }))).toBe(
      false,
    )
    expect(countsAsSpend(row({ kind: 'spend', confirmed: true }))).toBe(true)
  })
})

describe('applyAccountSides', () => {
  const hdfc: AccountSide = {
    id: 'a-hdfc',
    name: 'HDFC',
    institution: 'HDFC',
    iconKey: 'hdfc',
    last4: '1234',
    type: 'bank',
  }
  const groww: AccountSide = {
    id: 'a-groww',
    name: 'Groww',
    institution: null,
    iconKey: null,
    last4: null,
    type: 'other',
  }
  const empty: AccountSide = {
    id: null,
    name: '',
    institution: null,
    iconKey: null,
    last4: null,
    type: null,
  }

  it('keeps a lone destination on the to side', () => {
    const sides = applyAccountSides(empty, groww)
    expect(sides.accountId).toBeNull()
    expect(sides.counterpartyAccountId).toBe('a-groww')
    expect(sides.counterpartyAccountName).toBe('Groww')
  })

  it('keeps a lone source on the from side', () => {
    const sides = applyAccountSides(hdfc, empty)
    expect(sides.accountId).toBe('a-hdfc')
    expect(sides.counterpartyAccountId).toBeNull()
  })

  it('stores from and to when both are set', () => {
    const sides = applyAccountSides(hdfc, groww)
    expect(sides.accountId).toBe('a-hdfc')
    expect(sides.counterpartyAccountId).toBe('a-groww')
  })
})

describe('labels', () => {
  it('names the add button', () => {
    expect(addLabelForPurpose('spend')).toBe('Add expense')
    expect(addLabelForPurpose('transfer')).toBe('Add transfer')
    expect(kindForPurpose('transfer')).toBe('transfer')
  })
})

describe('classificationForPurpose', () => {
  const credit = {
    kind: 'income' as const,
    direction: 'credit' as const,
    accountId: 'bank',
    counterpartyAccountId: null,
    accountLast4: '1111',
    counterpartyLast4: null,
  }
  it('keeps the receiving bank on the destination side of an incoming transfer', () => {
    const transfer = classificationForPurpose(credit, 'transfer')
    expect(transfer).toMatchObject({
      kind: 'transfer',
      direction: 'debit',
      accountId: null,
      counterpartyAccountId: 'bank',
      accountLast4: null,
      counterpartyLast4: '1111',
    })
    expect(classificationForPurpose(transfer, 'income')).toEqual(credit)
  })

  it('does not treat a purpose swap as an account the person picked', () => {
    const transfer = classificationForPurpose(credit, 'transfer')
    expect(
      accountChangedByPerson(credit, {
        kind: transfer.kind,
        direction: transfer.direction,
        accountId: transfer.accountId,
        counterpartyAccountId: transfer.counterpartyAccountId,
      }),
    ).toBe(false)
    expect(
      accountChangedByPerson(credit, {
        kind: 'income',
        direction: 'credit',
        accountId: 'wallet',
        counterpartyAccountId: null,
      }),
    ).toBe(true)
  })
  it.each(['spend', 'income'] as const)(
    'retains the known account when a one-sided transfer becomes %s',
    (kind) => {
      const debit = { ...credit, kind: 'transfer' as const, direction: 'debit' as const }
      expect(classificationForPurpose(debit, kind)).toMatchObject({
        kind,
        accountId: 'bank',
        accountLast4: '1111',
        counterpartyAccountId: null,
      })
    },
  )
})
