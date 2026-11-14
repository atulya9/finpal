import type { SQLiteDatabase } from 'expo-sqlite'
import {
  accountBalances,
  type AccountBalance,
  type BalanceAccount,
  type BalanceTxn,
} from '../accountBalance'
import { isAccountType, normalizeOpening, NO_OPENING, type AccountOpening } from './accountFields'
import { getDb } from './client'
import type { AccountType, TxDirection, TxKind } from './types'

type OpeningRow = {
  id: string
  type: string
  opening_balance_paise: number | null
  opening_balance_at: string | null
  credit_limit_paise: number | null
}

type BalanceTxnRow = {
  id: string
  account_id: string | null
  counterparty_account_id: string | null
  kind: TxKind
  direction: TxDirection
  amount_paise: number
  received_at: string
  created_at: string
  balance_after_paise: number | null
}

function toBalanceAccount(row: OpeningRow): BalanceAccount {
  const type: AccountType = isAccountType(row.type) ? row.type : 'other'
  return {
    id: row.id,
    type,
    ...normalizeOpening(
      {
        openingBalancePaise: row.opening_balance_paise,
        openingBalanceAt: row.opening_balance_at,
        creditLimitPaise: row.credit_limit_paise,
      },
      type,
    ),
  }
}

function toBalanceTxn(row: BalanceTxnRow): BalanceTxn {
  return {
    id: row.id,
    accountId: row.account_id,
    counterpartyAccountId: row.counterparty_account_id,
    kind: row.kind,
    direction: row.direction,
    amountPaise: row.amount_paise,
    receivedAt: row.received_at,
    createdAt: row.created_at,
    balanceAfterPaise: row.balance_after_paise,
  }
}

const OPENING_COLUMNS = 'id, type, opening_balance_paise, opening_balance_at, credit_limit_paise'
const TXN_COLUMNS = `id, account_id, counterparty_account_id, kind, direction, amount_paise,
  received_at, created_at, balance_after_paise`

/** The saved opening for one visible account; empty when there is none. */
export async function loadAccountOpening(id: string): Promise<AccountOpening> {
  const db = await getDb()
  const row = await db.getFirstAsync<OpeningRow>(
    `SELECT ${OPENING_COLUMNS} FROM accounts WHERE id = ? AND archived_at IS NULL`,
    id,
  )
  if (!row) return NO_OPENING
  const account = toBalanceAccount(row)
  return {
    openingBalancePaise: account.openingBalancePaise,
    openingBalanceAt: account.openingBalanceAt,
    creditLimitPaise: account.creditLimitPaise,
  }
}

/** Write the opening fields, normalized for the account's type. */
export async function saveAccountOpening(
  id: string,
  type: AccountType,
  opening: AccountOpening,
  database?: SQLiteDatabase,
): Promise<void> {
  const db = database ?? (await getDb())
  const clean = normalizeOpening(opening, type)
  await db.runAsync(
    `UPDATE accounts
     SET opening_balance_paise = ?, opening_balance_at = ?, credit_limit_paise = ?
     WHERE id = ?`,
    clean.openingBalancePaise,
    clean.openingBalanceAt,
    clean.creditLimitPaise,
    id,
  )
}

/** Current balance of every visible account, keyed by id. */
export async function loadAccountBalances(): Promise<Map<string, AccountBalance>> {
  const db = await getDb()
  const accounts = (
    await db.getAllAsync<OpeningRow>(
      `SELECT ${OPENING_COLUMNS} FROM accounts
       WHERE archived_at IS NULL AND merged_into_id IS NULL`,
    )
  ).map(toBalanceAccount)
  // A debit refunded in full keeps its amount and is ignored, with no credit row: skip it.
  const rows = await db.getAllAsync<BalanceTxnRow>(
    `SELECT ${TXN_COLUMNS} FROM transactions t
     WHERE (account_id IS NOT NULL OR counterparty_account_id IS NOT NULL)
       AND NOT (
         ignored_at IS NOT NULL AND EXISTS (
           SELECT 1 FROM sms_reversal_links l WHERE l.transaction_id = t.id
           GROUP BY l.transaction_id
           HAVING SUM(l.amount_paise) >= MAX(l.original_amount_paise)
         )
       )`,
  )
  return accountBalances(accounts, rows.map(toBalanceTxn))
}
