import { describe, expect, it } from 'vitest'
import {
  complementaryTransfer,
  draftSms,
  mergeTransfer,
  reversalMatches,
  sameReferenceTransfer,
  type SavedAccountRef,
} from './draft'
import { parseSms, type SmsMovement } from './parseSms'

const hdfc: SavedAccountRef = { id: 'hdfc-1', last4: '1111', iconKey: 'hdfc' }
const icici: SavedAccountRef = { id: 'icici-1', last4: '2222', iconKey: 'icici' }
const card: SavedAccountRef = { id: 'card-1', last4: '9999', iconKey: 'hdfc' }
const accounts = [hdfc, icici, card]

function asMovement(sender: string, body: string): SmsMovement {
  const parsed = parseSms({ sender, body })
  if (parsed.outcome !== 'movement') throw new Error(`expected movement, got ${parsed.outcome}`)
  return parsed
}

function book(sender: string, body: string, saved: readonly SavedAccountRef[] = accounts) {
  const drafted = draftSms(parseSms({ sender, body }), saved)
  expect(drafted.action).toBe('book')
  if (drafted.action !== 'book') throw new Error('expected a book row')
  return drafted
}

describe('draftSms', () => {
  it('books a UPI debit as one expense on the matching account', () => {
    const drafted = book(
      'VM-HDFCBK-S',
      'Rs.100.00 debited from a/c XX1111 and credited to swiggy@ybl. UPI Ref 210987654321.',
    )
    expect(drafted.kind).toBe('spend')
    expect(drafted.direction).toBe('debit')
    expect(drafted.accountId).toBe('hdfc-1')
    expect(drafted.counterpartyAccountId).toBeNull()
    expect(drafted.merchant).toBe('swiggy@ybl')
    expect(drafted.confidence).toBe('high')
  })

  it('books a salary credit as income', () => {
    const drafted = book(
      'JD-ICICIB-T',
      'Rs.80,000.00 credited to A/c XX2222 on 01-10-26 by NEFT. Ref N186212345678.',
    )
    expect(drafted.kind).toBe('income')
    expect(drafted.direction).toBe('credit')
    expect(drafted.accountId).toBe('icici-1')
    expect(drafted.amountPaise).toBe(8_000_000)
  })

  it('collapses a two-account debit into one transfer', () => {
    const drafted = book(
      'VM-HDFCBK-S',
      'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS Ref 123456789012.',
    )
    expect(drafted.kind).toBe('transfer')
    expect(drafted.direction).toBe('debit')
    expect(drafted.accountId).toBe('hdfc-1')
    expect(drafted.counterpartyAccountId).toBe('icici-1')
    expect(drafted.merchant).toBeNull()
    expect(drafted.confidence).toBe('high')
  })

  it('collapses the credit leg into the same transfer, not a second income', () => {
    const drafted = book('JD-ICICIB-T', 'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.')
    expect(drafted.kind).toBe('transfer')
    expect(drafted.direction).toBe('debit')
    expect(drafted.accountId).toBe('hdfc-1')
    expect(drafted.counterpartyAccountId).toBe('icici-1')
  })

  it('keeps the source balance on a transfer row, never the credit text’s own (#114)', () => {
    const credit = book(
      'JD-ICICIB-T',
      'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS. Avl Bal Rs 9,000.00',
    )
    expect(credit.accountId).toBe('hdfc-1')
    expect(credit.balanceAfterPaise).toBeNull()
    const debit = book(
      'VM-HDFCBK-S',
      'Rs.5,000.00 debited from A/c XX1111 and credited to A/c XX2222. IMPS Ref 123456789012. Avl Bal Rs 4,000.00',
    )
    expect(debit.balanceAfterPaise).toBe(4_000_00)
  })

  it('keeps an own-account debit out of spend when the other account is not saved yet', () => {
    const drafted = book(
      'VM-HDFCBK-S',
      'Rs.5,000.00 debited from A/c XX1111 to your own account.',
      [hdfc],
    )
    expect(drafted.kind).toBe('transfer')
    expect(drafted.accountId).toBe('hdfc-1')
    expect(drafted.counterpartyAccountId).toBeNull()
    expect(drafted.confidence).toBe('medium')
  })

  it('books a card-bill payment as a transfer onto the card', () => {
    const drafted = book(
      'VM-HDFCBK-S',
      'Rs.20,000.00 debited from A/c XX1111 towards credit card payment XX9999.',
    )
    expect(drafted.kind).toBe('transfer')
    expect(drafted.accountId).toBe('hdfc-1')
    expect(drafted.counterpartyAccountId).toBe('card-1')
    expect(drafted.amountPaise).toBe(2_000_000)
  })

  it('prefers the sender bank when two saved accounts share a last-4', () => {
    const drafted = book('VM-HDFCBK-S', 'Rs.500.00 debited from A/c XX1234 at CAFE.', [
      { id: 'hdfc-card', last4: '1234', iconKey: 'hdfc' },
      { id: 'icici-card', last4: '1234', iconKey: 'icici' },
    ])
    expect(drafted.kind).toBe('spend')
    expect(drafted.accountId).toBe('hdfc-card')
    expect(drafted.confidence).toBe('high')
  })

  it('does not attach a text to a different bank with the same last-4', () => {
    const drafted = book('VM-HDFCBK-S', 'Rs.500.00 debited from A/c XX1234 at CAFE.', [
      { id: 'icici-1', last4: '1234', iconKey: 'icici' },
    ])
    expect(drafted.accountId).toBeNull()
    expect(drafted.creditCard).toBe(false)
  })

  it('uses account type when a bank and a card share a suffix', () => {
    const saved: SavedAccountRef[] = [
      { id: 'hdfc-card', last4: '1111', iconKey: 'hdfc', type: 'credit_card' },
      { id: 'hdfc-bank', last4: '1111', iconKey: 'hdfc', type: 'bank' },
    ]
    const spend = book('VM-HDFCBK-S', 'Rs.500.00 debited from A/c XX1111 at CAFE.', saved)
    expect(spend.accountId).toBe('hdfc-bank')
    expect(spend.confidence).toBe('high')

    const swipe = book(
      'VM-HDFCBK-S',
      'INR 250.00 spent on credit card XX1111 at CAFE. Avl limit INR 1,000.00',
      saved,
    )
    expect(swipe.creditCard).toBe(true)
    expect(swipe.accountId).toBe('hdfc-card')
    expect(swipe.confidence).toBe('high')
  })

  it('books a debit-card alert as a bank spend and a limit alert as a credit card', () => {
    const debitCard = book(
      'VM-HDFCBK-S',
      'INR 250.00 spent on Debit Card XX1111 at CAFE on 02-10-26. Avl bal INR 1,000.00',
    )
    expect(debitCard.kind).toBe('spend')
    expect(debitCard.creditCard).toBe(false)
    expect(debitCard.accountId).toBe('hdfc-1')

    const creditCard = book(
      'VM-AXISBK-S',
      'Spent INR 1,234.50 on Axis Bank Card no. XX4567 at SWIGGY on 02-10-26. Avl limit INR 50,000.00',
      [],
    )
    expect(creditCard.creditCard).toBe(true)
    expect(creditCard.accountLast4).toBe('4567')
  })
})

describe('mergeTransfer', () => {
  it('pairs a debit text with the later credit text', () => {
    const debit = asMovement(
      'VM-HDFCBK-S',
      'Rs.5,000.00 debited from A/c XX1111. IMPS Ref 123456789012.',
    )
    const credit = asMovement(
      'JD-ICICIB-T',
      'Rs.5,000.00 credited to A/c XX2222 from A/c XX1111. IMPS.',
    )
    expect(complementaryTransfer(debit, credit)).toBe(true)
    const merged = mergeTransfer(debit, credit, accounts)
    expect(merged).toMatchObject({
      action: 'book',
      kind: 'transfer',
      direction: 'debit',
      amountPaise: 500000,
      accountId: 'hdfc-1',
      counterpartyAccountId: 'icici-1',
      upiRef: '123456789012',
    })
  })

  it('pairs two texts that share a reference and name only their own account', () => {
    const debit = asMovement(
      'VM-HDFCBK-S',
      'Rs.500.00 debited from A/c XX1111. UPI Ref 210987654321.',
    )
    const credit = asMovement(
      'JD-ICICIB-T',
      'Rs.500.00 credited to A/c XX2222. UPI Ref 210987654321.',
    )
    expect(complementaryTransfer(debit, credit)).toBe(false)
    expect(sameReferenceTransfer(debit, credit)).toBe(true)
    expect(mergeTransfer(debit, credit, accounts)).toMatchObject({
      kind: 'transfer',
      accountId: 'hdfc-1',
      counterpartyAccountId: 'icici-1',
      upiRef: '210987654321',
    })
  })

  it('does not pair a repeated debit, a different amount, or the same account', () => {
    const debit = asMovement(
      'VM-HDFCBK-S',
      'Rs.500.00 debited from A/c XX1111. UPI Ref 210987654321.',
    )
    const again = asMovement(
      'VM-HDFCBK-S',
      'Rs.500.00 debited from A/c XX1111. UPI Ref 210987654321.',
    )
    const fee = asMovement('JD-ICICIB-T', 'Rs.499.00 credited to A/c XX2222. UPI Ref 210987654321.')
    const sameAccount = asMovement(
      'VM-HDFCBK-S',
      'Rs.500.00 credited to A/c XX1111. UPI Ref 210987654321.',
    )
    expect(sameReferenceTransfer(debit, again)).toBe(false)
    expect(sameReferenceTransfer(debit, fee)).toBe(false)
    expect(sameReferenceTransfer(debit, sameAccount)).toBe(false)
    expect(mergeTransfer(debit, fee, accounts)).toBeNull()
  })

  it('pairs a shared reference across two banks with the same last-4', () => {
    const debit = asMovement(
      'VM-HDFCBK-S',
      'Rs.500.00 debited from A/c XX1111. UPI Ref 210987654321.',
    )
    const credit = asMovement(
      'JD-ICICIB-T',
      'Rs.500.00 credited to A/c XX1111. UPI Ref 210987654321.',
    )
    const saved = [
      { id: 'hdfc-1', last4: '1111', iconKey: 'hdfc' as const },
      { id: 'icici-same', last4: '1111', iconKey: 'icici' as const },
    ]
    expect(sameReferenceTransfer(debit, credit)).toBe(true)
    expect(mergeTransfer(debit, credit, saved)).toMatchObject({
      kind: 'transfer',
      accountId: 'hdfc-1',
      counterpartyAccountId: 'icici-same',
      accountLast4: '1111',
      counterpartyLast4: '1111',
    })
  })

  it('does not pair a Swiggy debit with a salary of the same amount', () => {
    const debit = asMovement(
      'VM-HDFCBK-S',
      'Rs.500.00 debited from A/c XX1111 to swiggy@ybl. UPI Ref 111111111111.',
    )
    const credit = asMovement(
      'JD-ICICIB-T',
      'Rs.500.00 credited to A/c XX2222 by NEFT. Ref N186212345678.',
    )
    expect(complementaryTransfer(debit, credit)).toBe(false)
    expect(mergeTransfer(debit, credit, accounts)).toBeNull()
  })
})

describe('reversalMatches', () => {
  it('requires a full amount and compatible debit identity', () => {
    const debit = {
      upiRef: '210987654321',
      amountPaise: 50000,
      direction: 'debit' as const,
      institution: 'hdfc' as const,
      accountLast4: '1111',
    }
    expect(reversalMatches(debit, { ...debit })).toBe(true)
    expect(reversalMatches(debit, { ...debit, upiRef: '999999999999' })).toBe(false)
    expect(reversalMatches(debit, { ...debit, amountPaise: 10000 })).toBe(false)
    expect(reversalMatches(debit, { ...debit, institution: 'icici' })).toBe(false)
    expect(reversalMatches(debit, { ...debit, accountLast4: '2222' })).toBe(false)
    expect(reversalMatches({ ...debit, direction: 'credit' }, debit)).toBe(false)
    expect(reversalMatches({ ...debit, upiRef: null }, { ...debit, upiRef: null })).toBe(false)
  })
})
