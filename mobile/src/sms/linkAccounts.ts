import {
  createAccountRecord,
  loadAccountRecords,
  patchAccountIdentity,
  type AccountRecord,
} from '../db/accounts'
import { getDb } from '../db/client'
import { isAccountIconKey, type AccountIconKey, type AccountType } from '../db/types'
import { nowIso } from '../db/util'
import {
  accountDraftForSms,
  accountIdentityPatch,
  accountTypeForSms,
  findAccountForSms,
  type SmsAccountRef,
} from './accountFromSms'
import type { SmsBook } from './draft'

function toRef(row: AccountRecord): SmsAccountRef {
  return {
    id: row.id,
    name: row.name,
    last4: row.last4,
    iconKey: row.icon_key && isAccountIconKey(row.icon_key) ? row.icon_key : null,
    institution: row.institution,
    type: row.type,
  }
}

async function ensure(
  list: AccountRecord[],
  last4: string | null,
  iconKey: AccountIconKey | null,
  type: AccountType,
): Promise<{ id: string | null; list: AccountRecord[] }> {
  const draft = accountDraftForSms({ last4, iconKey, type })
  if (!draft) return { id: null, list }
  const foundId = findAccountForSms(draft, list.map(toRef))
  if (foundId) {
    const existing = list.find((row) => row.id === foundId)
    const patch = existing ? accountIdentityPatch(toRef(existing), draft) : null
    if (patch && existing) {
      await patchAccountIdentity(existing.id, patch)
      list = list.map((row) =>
        row.id === existing.id
          ? { ...row, name: patch.name, institution: patch.institution, icon_key: patch.icon_key }
          : row,
      )
    }
    return { id: foundId, list }
  }
  const created = await createAccountRecord(draft)
  if (!created) return { id: null, list }
  return { id: created.id, list: [...list, created] }
}

/** Attach saved accounts to a booked text, creating any that the text names. */
export async function linkBookAccounts(book: SmsBook): Promise<SmsBook> {
  let list = await loadAccountRecords()
  let accountId = book.accountId
  if (book.accountLast4) {
    const type = accountTypeForSms(book.creditCard)
    const found = findAccountForSms(
      { last4: book.accountLast4, icon_key: book.institution, type },
      list.map(toRef),
    )
    if (found) {
      accountId = found
    } else {
      const primary = await ensure(list, book.accountLast4, book.institution, type)
      list = primary.list
      if (primary.id) accountId = primary.id
    }
  }
  let counterpartyAccountId = book.counterpartyAccountId
  if (book.kind === 'transfer' && book.counterpartyLast4) {
    const other = await ensure(
      list,
      book.counterpartyLast4,
      book.counterpartyInstitution,
      accountTypeForSms(book.counterpartyIsCard),
    )
    if (other.id) counterpartyAccountId = other.id
  }
  return { ...book, accountId, counterpartyAccountId }
}

/**
 * Older SMS rows kept a last-4 and no account.
 * One account per last-4, then the rows point at it.
 */
export async function backfillSmsAccounts(): Promise<boolean> {
  const db = await getDb()
  const rows = await db.getAllAsync<{ account_last4: string }>(
    `SELECT DISTINCT account_last4
     FROM transactions
     WHERE origin = 'sms' AND account_id IS NULL AND account_last4 IS NOT NULL`,
  )
  if (rows.length === 0) return false

  let list = await loadAccountRecords()
  const linked: { last4: string; id: string }[] = []
  for (const row of rows) {
    // The stored row does not say debit card or credit card, so keep a bank account.
    const ensured = await ensure(list, row.account_last4, null, 'bank')
    list = ensured.list
    if (ensured.id) linked.push({ last4: row.account_last4, id: ensured.id })
  }
  if (linked.length === 0) return false

  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const item of linked) {
      await txn.runAsync(
        `UPDATE transactions
         SET account_id = ?, updated_at = ?
         WHERE origin = 'sms' AND account_id IS NULL AND account_last4 = ?`,
        item.id,
        now,
        item.last4,
      )
    }
  })
  return true
}
