import type { AccountType, TxKind } from './db/types'
import type { ManualTransaction, TxDirection, TxPurpose } from './types'

export type AccountSide = {
  id: string | null
  name: string
  institution: string | null
  iconKey: string | null
  last4: string | null
  type: AccountType | null
}

export const EMPTY_ACCOUNT_SIDE: AccountSide = {
  id: null,
  name: '',
  institution: null,
  iconKey: null,
  last4: null,
  type: null,
}

export function accountSideFrom(
  record: {
    id: string
    name: string
    institution: string | null
    icon_key: string | null
    last4: string | null
    type: AccountType
  } | null,
): AccountSide {
  if (!record) return EMPTY_ACCOUNT_SIDE
  return {
    id: record.id,
    name: record.name,
    institution: record.institution,
    iconKey: record.icon_key,
    last4: record.last4,
    type: record.type,
  }
}

export function applyAccountSides(
  from: AccountSide,
  to: AccountSide,
): Pick<
  ManualTransaction,
  | 'accountId'
  | 'accountName'
  | 'accountInstitution'
  | 'accountIconKey'
  | 'accountLast4'
  | 'accountType'
  | 'counterpartyAccountId'
  | 'counterpartyAccountName'
  | 'counterpartyAccountInstitution'
  | 'counterpartyAccountIconKey'
  | 'counterpartyAccountLast4'
  | 'counterpartyAccountType'
> {
  const dest = from.id && to.id && from.id === to.id ? EMPTY_ACCOUNT_SIDE : to
  return {
    accountId: from.id,
    accountName: from.id ? from.name : '',
    accountInstitution: from.id ? from.institution : null,
    accountIconKey: from.id ? from.iconKey : null,
    accountLast4: from.id ? from.last4 : null,
    accountType: from.id ? from.type : null,
    counterpartyAccountId: dest.id,
    counterpartyAccountName: dest.id ? dest.name : '',
    counterpartyAccountInstitution: dest.id ? dest.institution : null,
    counterpartyAccountIconKey: dest.id ? dest.iconKey : null,
    counterpartyAccountLast4: dest.id ? dest.last4 : null,
    counterpartyAccountType: dest.id ? dest.type : null,
  }
}

export const TX_PURPOSES: readonly TxPurpose[] = ['spend', 'income', 'transfer'] as const

export function purposeOf(row: Pick<ManualTransaction, 'kind' | 'direction'>): TxPurpose {
  if (row.kind === 'spend' || row.kind === 'income' || row.kind === 'transfer') {
    return row.kind
  }
  return row.direction === 'credit' ? 'income' : 'spend'
}

export function kindForPurpose(purpose: TxPurpose): TxKind {
  return purpose
}

export function directionForPurpose(purpose: TxPurpose): TxDirection {
  return purpose === 'income' ? 'credit' : 'debit'
}

/** Transfers store source → destination; credits start with the receiving account. */
export function classificationForPurpose<
  T extends {
    kind: TxKind
    direction: TxDirection
    accountId: string | null
    counterpartyAccountId: string | null
    accountLast4: string | null
    counterpartyLast4: string | null
  },
>(row: T, purpose: TxPurpose): T {
  if (row.kind === purpose) return row
  const swap = purpose === 'transfer' && row.kind !== 'transfer' && row.direction === 'credit'
  const bankSide =
    row.kind === 'transfer' && purpose !== 'transfer'
      ? purpose === 'income'
        ? (row.counterpartyAccountId ?? row.accountId)
        : (row.accountId ?? row.counterpartyAccountId)
      : null
  return {
    ...row,
    kind: purpose,
    direction: directionForPurpose(purpose),
    ...(swap
      ? {
          accountId: row.counterpartyAccountId,
          counterpartyAccountId: row.accountId,
          accountLast4: row.counterpartyLast4,
          counterpartyLast4: row.accountLast4,
        }
      : {}),
    ...(row.kind === 'transfer' && purpose !== 'transfer'
      ? {
          accountId: bankSide,
          accountLast4:
            bankSide === row.counterpartyAccountId ? row.counterpartyLast4 : row.accountLast4,
          counterpartyAccountId: null,
          counterpartyLast4: null,
        }
      : {}),
  }
}

/**
 * True when the saved accounts are not what the purpose change would do on its own.
 * A credit becoming a transfer swaps sides; that swap is not an account the person picked.
 */
export function accountChangedByPerson(
  before: {
    kind: TxKind
    direction: TxDirection
    accountId: string | null
    counterpartyAccountId: string | null
    accountLast4: string | null
    counterpartyLast4: string | null
  },
  next: {
    kind: TxKind
    direction: TxDirection
    accountId: string | null
    counterpartyAccountId: string | null
  },
): boolean {
  const classified = classificationForPurpose(before, purposeOf(next))
  return (
    classified.accountId !== next.accountId ||
    classified.counterpartyAccountId !== next.counterpartyAccountId
  )
}

export type AccountColumn = 'accountId' | 'counterpartyAccountId'

/**
 * Which column holds the account a bank text names. A credit text booked or
 * turned into a transfer names the destination; every other text names `accountId`.
 * Manual, rule and base accounts for a text are recorded for this side, so a
 * purpose change that swaps columns does not move them to the wrong account.
 */
export function textAccountColumn(
  kind: TxKind,
  sourceDirection: TxDirection | null | undefined,
): AccountColumn {
  return kind === 'transfer' && sourceDirection === 'credit' ? 'counterpartyAccountId' : 'accountId'
}

export function otherAccountColumn(column: AccountColumn): AccountColumn {
  return column === 'accountId' ? 'counterpartyAccountId' : 'accountId'
}

export function isCashflow(row: Pick<ManualTransaction, 'kind' | 'direction'>): boolean {
  const purpose = purposeOf(row)
  return purpose === 'spend' || purpose === 'income'
}

type Countable = Pick<ManualTransaction, 'kind' | 'direction' | 'ignored'> & {
  confirmed?: boolean
}

function counts(row: Countable): boolean {
  return row.confirmed !== false && !row.ignored
}

export function countsAsSpend(row: Countable): boolean {
  return counts(row) && purposeOf(row) === 'spend'
}

export function countsAsIncome(row: Countable): boolean {
  return counts(row) && purposeOf(row) === 'income'
}

export function countsAsTransfer(row: Countable): boolean {
  return counts(row) && purposeOf(row) === 'transfer'
}

export function purposeLabel(purpose: TxPurpose): string {
  if (purpose === 'spend') return 'Expense'
  if (purpose === 'income') return 'Income'
  return 'Transfer'
}

export function addLabelForPurpose(purpose: TxPurpose): string {
  if (purpose === 'spend') return 'Add expense'
  if (purpose === 'income') return 'Add income'
  return 'Add transfer'
}
