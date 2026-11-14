import type { AccountIconKey, AccountType, TxConfidence, TxInstrument, TxKind } from '../db/types'
import { directionForPurpose } from '../txnKind'
import { findAccountForSms, preferAccountType } from './accountFromSms'
import type { IgnoreReason, SmsMovement, SmsParse } from './parseSms'

/**
 * One saved account the draft can attach a last-4 to.
 * The same last-4 at another bank is a different account.
 */
export type SavedAccountRef = {
  id: string
  last4: string | null
  iconKey?: AccountIconKey | null
  type?: 'cash' | 'bank' | 'credit_card' | 'wallet' | 'other' | null
}

export type SmsBook = {
  action: 'book'
  kind: Extract<TxKind, 'spend' | 'income' | 'transfer'>
  direction: 'debit' | 'credit'
  amountPaise: number
  accountId: string | null
  counterpartyAccountId: string | null
  accountLast4: string | null
  counterpartyLast4: string | null
  merchant: string | null
  instrument: TxInstrument
  upiRef: string | null
  balanceAfterPaise: number | null
  /** Bank mark for `accountLast4`, when the text's sender is that account. */
  institution: AccountIconKey | null
  /** Bank mark for `counterpartyLast4`, when this text is from that account. */
  counterpartyInstitution: AccountIconKey | null
  /** The other last-4 is a card being paid, not another deposit account. */
  counterpartyIsCard: boolean
  /** `accountLast4` is a credit card. A debit card stays a bank account. */
  creditCard: boolean
  confidence: TxConfidence
}

export type SmsReverse = {
  action: 'reverse'
  amountPaise: number | null
  upiRef: string | null
  accountLast4: string | null
  institution: AccountIconKey | null
}

export type SmsDraft =
  | { action: 'ignore'; reason: IgnoreReason }
  | { action: 'review'; institution: AccountIconKey | null }
  | SmsReverse
  | SmsBook

type AccountMatch = {
  account: SavedAccountRef | null
  ambiguous: boolean
}

function matchAccount(
  last4: string | null,
  institution: AccountIconKey | null,
  accounts: readonly SavedAccountRef[],
  type?: AccountType | null,
): AccountMatch {
  if (!last4) return { account: null, ambiguous: false }
  if (last4.length === 3) {
    const id = findAccountForSms({ last4, icon_key: institution, type: type ?? null }, accounts)
    const hits = accounts.filter((account) => account.last4?.endsWith(last4))
    return {
      account: id ? (accounts.find((account) => account.id === id) ?? null) : null,
      ambiguous: !id && hits.length > 1,
    }
  }
  const id = findAccountForSms({ last4, icon_key: institution, type: type ?? null }, accounts)
  const compatible = preferAccountType(
    accounts.filter((account) => {
      if (account.last4 !== last4) return false
      if (institution && account.iconKey && account.iconKey !== institution) return false
      if (type && account.type && account.type !== type) return false
      return true
    }),
    type,
  )
  if (!id) return { account: null, ambiguous: compatible.length > 1 }
  return {
    account: accounts.find((account) => account.id === id) ?? null,
    ambiguous: compatible.length > 1,
  }
}

function counterpartyType(movement: SmsMovement): AccountType | null {
  if (!movement.counterpartyLast4) return null
  return movement.cardPayment && movement.direction === 'debit' ? 'credit_card' : 'bank'
}

function bookMovement(movement: SmsMovement, accounts: readonly SavedAccountRef[]): SmsBook {
  const current = matchAccount(
    movement.accountLast4,
    movement.institution,
    accounts,
    movement.creditCard ? 'credit_card' : 'bank',
  )
  const other = matchAccount(movement.counterpartyLast4, null, accounts, counterpartyType(movement))
  const bothSaved =
    current.account !== null && other.account !== null && current.account.id !== other.account.id
  const isTransfer = bothSaved || movement.selfTransfer || movement.cardPayment

  const ambiguous = current.ambiguous || other.ambiguous
  if (!isTransfer) {
    const kind = movement.direction === 'credit' ? 'income' : 'spend'
    return {
      action: 'book',
      kind,
      direction: directionForPurpose(kind),
      amountPaise: movement.amountPaise,
      accountId: current.account?.id ?? null,
      counterpartyAccountId: null,
      accountLast4: current.account?.last4 ?? movement.accountLast4,
      counterpartyLast4: movement.counterpartyLast4,
      merchant: movement.merchant,
      instrument: movement.instrument,
      upiRef: movement.upiRef,
      balanceAfterPaise: movement.balanceAfterPaise,
      institution: movement.institution,
      counterpartyInstitution: null,
      counterpartyIsCard: false,
      creditCard: movement.creditCard,
      confidence: ambiguous || !movement.accountLast4 ? 'medium' : 'high',
    }
  }

  const source = movement.direction === 'debit' ? current.account : other.account
  const destination = movement.direction === 'debit' ? other.account : current.account
  const ownLast4 = current.account?.last4 ?? movement.accountLast4
  const otherLast4 = other.account?.last4 ?? movement.counterpartyLast4
  const sourceLast4 = movement.direction === 'debit' ? ownLast4 : otherLast4
  const destinationLast4 = movement.direction === 'debit' ? otherLast4 : ownLast4
  return {
    action: 'book',
    kind: 'transfer',
    direction: directionForPurpose('transfer'),
    amountPaise: movement.amountPaise,
    accountId: source?.id ?? null,
    counterpartyAccountId: destination?.id ?? null,
    accountLast4: sourceLast4,
    counterpartyLast4: destinationLast4,
    merchant: null,
    instrument: movement.instrument,
    upiRef: movement.upiRef,
    // The row's balance is the source account's. A credit text reports the destination's.
    balanceAfterPaise: movement.direction === 'debit' ? movement.balanceAfterPaise : null,
    institution: movement.direction === 'debit' ? movement.institution : (source?.iconKey ?? null),
    counterpartyInstitution:
      movement.direction === 'credit' ? movement.institution : (destination?.iconKey ?? null),
    counterpartyIsCard:
      (movement.direction === 'debit' && movement.cardPayment) ||
      (movement.direction === 'credit' && movement.creditCard),
    creditCard: movement.direction === 'debit' ? movement.creditCard : false,
    confidence: source && destination && !ambiguous ? 'high' : 'medium',
  }
}

/** Attach saved accounts. A transfer is one row, with direction debit from source to destination. */
export function draftSms(parsed: SmsParse, accounts: readonly SavedAccountRef[] = []): SmsDraft {
  if (parsed.outcome === 'movement') return bookMovement(parsed, accounts)
  if (parsed.outcome === 'ignore') return { action: 'ignore', reason: parsed.reason }
  if (parsed.outcome === 'review') return { action: 'review', institution: parsed.institution }
  return {
    action: 'reverse',
    amountPaise: parsed.amountPaise,
    upiRef: parsed.upiRef,
    accountLast4: parsed.accountLast4,
    institution: parsed.institution,
  }
}

/**
 * True when a debit text and a credit text name the same movement.
 * Same amount is not enough: a Swiggy debit and a salary credit can share a rupee value.
 * One side has to name the other account.
 */
export function complementaryTransfer(left: SmsMovement, right: SmsMovement): boolean {
  const pair = oppositeAccounts(left, right)
  if (!pair) return false
  const { debit, credit } = pair
  const debitNamesCredit = Boolean(
    debit.counterpartyLast4 &&
    credit.accountLast4 &&
    sameSuffix(debit.counterpartyLast4, credit.accountLast4),
  )
  const creditNamesDebit = Boolean(
    credit.counterpartyLast4 &&
    debit.accountLast4 &&
    sameSuffix(credit.counterpartyLast4, debit.accountLast4),
  )
  if (!debitNamesCredit && !creditNamesDebit) return false
  return !accountsDisagree(debit, credit)
}

/**
 * True when the two texts are the two legs of one movement.
 * Each bank names only its own account, and they share the reference and the amount.
 * A second debit of the same payment is not this. A different amount is not this.
 */
export function sameReferenceTransfer(left: SmsMovement, right: SmsMovement): boolean {
  if (!left.upiRef || left.upiRef !== right.upiRef) return false
  const pair = oppositeAccounts(left, right)
  if (!pair) return false
  return !accountsDisagree(pair.debit, pair.credit)
}

function oppositeAccounts(
  left: SmsMovement,
  right: SmsMovement,
): { debit: SmsMovement; credit: SmsMovement } | null {
  if (left.upiRef && right.upiRef && left.upiRef !== right.upiRef) return null
  if (left.direction === right.direction) return null
  if (left.amountPaise !== right.amountPaise) return null
  const debit = left.direction === 'debit' ? left : right
  const credit = left.direction === 'credit' ? left : right
  if (!differentAccounts(debit, credit)) return null
  return { debit, credit }
}

/** Same suffix is one account, unless the two banks are both known and differ. */
function differentAccounts(debit: SmsMovement, credit: SmsMovement): boolean {
  const banksDiffer = Boolean(
    debit.institution && credit.institution && debit.institution !== credit.institution,
  )
  if (!debit.accountLast4 || !credit.accountLast4) return banksDiffer
  if (sameSuffix(debit.accountLast4, credit.accountLast4)) return banksDiffer
  return true
}

function accountsDisagree(debit: SmsMovement, credit: SmsMovement): boolean {
  if (
    debit.counterpartyLast4 &&
    credit.accountLast4 &&
    !sameSuffix(debit.counterpartyLast4, credit.accountLast4)
  ) {
    return true
  }
  if (
    credit.counterpartyLast4 &&
    debit.accountLast4 &&
    !sameSuffix(credit.counterpartyLast4, debit.accountLast4)
  ) {
    return true
  }
  return false
}

function sameSuffix(a: string, b: string): boolean {
  return a === b || a.endsWith(b) || b.endsWith(a)
}

/** Keep the longer account tail when one mask shows more digits (4321 over 321). */
export function fullerLast4(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  if (a.endsWith(b) && a.length >= b.length) return a
  if (b.endsWith(a) && b.length >= a.length) return b
  return a
}

/** The one transfer row for a debit text and the matching credit text. */
export function mergeTransfer(
  left: SmsMovement,
  right: SmsMovement,
  accounts: readonly SavedAccountRef[] = [],
): SmsBook | null {
  if (!complementaryTransfer(left, right) && !sameReferenceTransfer(left, right)) return null
  const debit = left.direction === 'debit' ? left : right
  const credit = left.direction === 'credit' ? left : right
  const sourceLast4 = fullerLast4(debit.accountLast4, credit.counterpartyLast4)
  const destLast4 = fullerLast4(debit.counterpartyLast4, credit.accountLast4)
  const source = matchAccount(
    sourceLast4,
    debit.institution,
    accounts,
    debit.creditCard ? 'credit_card' : 'bank',
  )
  const destination = matchAccount(
    destLast4,
    credit.institution,
    accounts,
    debit.cardPayment || credit.cardPayment || credit.creditCard ? 'credit_card' : 'bank',
  )
  const ambiguous = source.ambiguous || destination.ambiguous
  return {
    action: 'book',
    kind: 'transfer',
    direction: directionForPurpose('transfer'),
    amountPaise: debit.amountPaise,
    accountId: source.account?.id ?? null,
    counterpartyAccountId: destination.account?.id ?? null,
    accountLast4: source.account?.last4 ?? sourceLast4,
    counterpartyLast4: destination.account?.last4 ?? destLast4,
    merchant: null,
    instrument: debit.instrument,
    upiRef: debit.upiRef ?? credit.upiRef,
    balanceAfterPaise: debit.balanceAfterPaise,
    institution: debit.institution,
    counterpartyInstitution: credit.institution,
    counterpartyIsCard: debit.cardPayment || credit.cardPayment || credit.creditCard,
    creditCard: debit.creditCard,
    confidence: source.account && destination.account && !ambiguous ? 'high' : 'medium',
  }
}

/** Only a compatible full return can void a debit. Partial returns are adjustments. */
export function reversalMatches(
  booked: {
    upiRef: string | null
    amountPaise: number
    direction?: 'debit' | 'credit'
    accountLast4?: string | null
    institution?: AccountIconKey | null
    instrument?: TxInstrument | null
  },
  reversal: {
    upiRef: string | null
    amountPaise: number | null
    accountLast4?: string | null
    institution?: AccountIconKey | null
    instrument?: TxInstrument | null
  },
): boolean {
  if (
    !booked.upiRef ||
    booked.upiRef !== reversal.upiRef ||
    booked.amountPaise !== reversal.amountPaise
  )
    return false
  if (booked.direction === 'credit') return false
  if (booked.institution && reversal.institution && booked.institution !== reversal.institution)
    return false
  if (
    booked.instrument &&
    reversal.instrument &&
    booked.instrument !== 'other' &&
    reversal.instrument !== 'other' &&
    booked.instrument !== reversal.instrument
  )
    return false
  if (
    booked.accountLast4 &&
    reversal.accountLast4 &&
    !sameSuffix(booked.accountLast4, reversal.accountLast4)
  )
    return false
  return true
}
