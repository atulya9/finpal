import type { AccountType, TxDirection, TxKind } from './db/types'

/**
 * Account balances (#114). Pure: no SQLite, no React.
 *
 * The balance starts from the newer of two anchors, then every later row moves it:
 * - the newest bank text with a balance on this account (`balanceAfterPaise`), or
 * - the opening balance the person entered (`openingBalanceAt`).
 * A bank text is trusted over Finpal's own sum, since texts miss transactions; an opening
 * entered after the newest text wins, so the person can always correct the figure.
 *
 * - Every row counts, ignored and pending included: the question is whether money moved.
 * - A transfer is one row from `accountId` (out) to `counterpartyAccountId` (in), whatever
 *   its direction. Any other row moves `accountId`: credit in, debit out.
 * - A credit card's balance is what is owed: spends raise it, payments lower it.
 * - A text's balance belongs to the row's `accountId`. On a card it is the limit left,
 *   so it is used only when the card has a credit limit.
 */

export type BalanceAccount = {
  id: string
  type: AccountType
  openingBalancePaise: number | null
  openingBalanceAt: string | null
  creditLimitPaise: number | null
}

export type BalanceTxn = {
  id: string
  accountId: string | null
  counterpartyAccountId: string | null
  kind: TxKind
  direction: TxDirection
  amountPaise: number
  receivedAt: string
  createdAt: string
  balanceAfterPaise: number | null
}

export type AccountBalance = {
  accountId: string
  /** True for a credit card: `balancePaise` is the amount owed. */
  owed: boolean
  /** Null when there is neither an opening balance nor a bank text to start from. */
  balancePaise: number | null
  /** What the balance starts from. */
  anchor: 'opening' | 'bank-text' | null
  /** When the newest transaction on this account happened, or null when it has none. */
  lastTxnAt: string | null
}

export function isOwedAccount(type: AccountType): boolean {
  return type === 'credit_card'
}

/** Money into `accountId` from this row: positive in, negative out, 0 when it is not involved. */
export function inflowFor(txn: BalanceTxn, accountId: string): number {
  const amount = txn.amountPaise
  if (txn.kind === 'transfer') {
    let net = 0
    if (txn.accountId === accountId) net -= amount
    if (txn.counterpartyAccountId === accountId) net += amount
    return net
  }
  if (txn.accountId !== accountId) return 0
  return txn.direction === 'credit' ? amount : -amount
}

/** Oldest first: date, then when the row was made, then id, so ties always fall the same way. */
export function sortForBalance<T extends BalanceTxn>(txns: readonly T[]): T[] {
  return txns
    .filter((txn) => Number.isFinite(Date.parse(txn.receivedAt)))
    .map((txn) => ({ txn, at: Date.parse(txn.receivedAt) }))
    .sort(
      (a, b) =>
        a.at - b.at || compare(a.txn.createdAt, b.txn.createdAt) || compare(a.txn.id, b.txn.id),
    )
    .map((entry) => entry.txn)
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** The bank's figure in the account's own terms, or null when it can't be read that way. */
function reportedFor(account: BalanceAccount, balanceAfterPaise: number): number | null {
  if (!isOwedAccount(account.type)) return balanceAfterPaise
  if (account.creditLimitPaise == null || account.creditLimitPaise <= 0) return null
  return account.creditLimitPaise - balanceAfterPaise
}

function deltaFor(account: BalanceAccount, txn: BalanceTxn): number {
  const inflow = inflowFor(txn, account.id)
  return isOwedAccount(account.type) ? -inflow : inflow
}

/** Balance for one account. `sorted` comes from `sortForBalance`. */
export function accountBalance(
  account: BalanceAccount,
  sorted: readonly BalanceTxn[],
): AccountBalance {
  const owed = isOwedAccount(account.type)
  const involved = sorted.filter(
    (txn) => txn.accountId === account.id || txn.counterpartyAccountId === account.id,
  )

  let textIndex = -1
  let textFigure = 0
  for (let i = involved.length - 1; i >= 0; i -= 1) {
    const txn = involved[i]!
    if (txn.accountId !== account.id || txn.balanceAfterPaise == null) continue
    const reported = reportedFor(account, txn.balanceAfterPaise)
    if (reported == null) continue
    textIndex = i
    textFigure = reported
    break
  }

  const lastTxnAt = involved.length > 0 ? involved[involved.length - 1]!.receivedAt : null
  const from = account.openingBalanceAt == null ? Number.NaN : Date.parse(account.openingBalanceAt)
  const hasOpening = account.openingBalancePaise != null && Number.isFinite(from)
  const textWins =
    textIndex >= 0 && (!hasOpening || Date.parse(involved[textIndex]!.receivedAt) >= from)

  if (textWins) {
    let balance = textFigure
    for (const txn of involved.slice(textIndex + 1)) balance += deltaFor(account, txn)
    return { accountId: account.id, owed, balancePaise: balance, anchor: 'bank-text', lastTxnAt }
  }
  if (hasOpening) {
    let balance = account.openingBalancePaise!
    for (const txn of involved) {
      if (Date.parse(txn.receivedAt) >= from) balance += deltaFor(account, txn)
    }
    return { accountId: account.id, owed, balancePaise: balance, anchor: 'opening', lastTxnAt }
  }
  return { accountId: account.id, owed, balancePaise: null, anchor: null, lastTxnAt }
}

/** Balances for every account, keyed by id. */
export function accountBalances(
  accounts: readonly BalanceAccount[],
  txns: readonly BalanceTxn[],
): Map<string, AccountBalance> {
  const sorted = sortForBalance(txns)
  return new Map(accounts.map((account) => [account.id, accountBalance(account, sorted)]))
}
