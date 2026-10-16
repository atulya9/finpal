import type { SQLiteDatabase } from 'expo-sqlite'
import {
  createAccountRecord,
  loadAccountLinkRows,
  patchAccountIdentity,
} from '../db/accounts'
import {
  matchableIdentities,
  survivorAccountId,
  tombstoneIdentities,
  type AccountLinkRow,
} from '../db/accountLink'
import { getDb } from '../db/client'
import { normalizeLast4 } from '../db/accountFields'
import { isAccountIconKey, type AccountIconKey, type AccountType } from '../db/types'
import { nowIso } from '../db/util'
import {
  accountDraftForSms,
  accountIdentityPatch,
  accountTypeForSms,
  findAccountForSms,
  isSuppressedSmsAccount,
  type SmsAccountRef,
} from './accountFromSms'
import type { SmsBook } from './draft'
import { parseSms, type SmsParse } from './parseSms'
import { parseLinkedSms } from './smsText'

function toRef(row: AccountLinkRow): SmsAccountRef {
  return {
    id: row.id,
    name: row.name,
    last4: row.last4,
    iconKey: row.icon_key && isAccountIconKey(row.icon_key) ? row.icon_key : null,
    institution: row.institution,
    type: row.type,
  }
}

type Ensured = {
  id: string | null
  rows: AccountLinkRow[]
  /** The text names an account the user deleted. Do not create another. */
  suppressed: boolean
}

async function ensure(
  rows: AccountLinkRow[],
  last4: string | null,
  iconKey: AccountIconKey | null,
  type: AccountType,
  database?: SQLiteDatabase,
): Promise<Ensured> {
  const suffix = normalizeLast4(last4)
  if (!suffix || suffix.length < 3) return { id: null, rows, suppressed: false }
  // Matching a saved account needs only a unique, compatible suffix. Creating
  // an account still requires four visible digits; never invent a missing digit.
  const identity = { last4: suffix, icon_key: iconKey, type }
  const draft = accountDraftForSms({ last4: suffix, iconKey, type })
  const foundId = findAccountForSms(identity, matchableIdentities(rows))
  if (foundId) {
    const survivorId = survivorAccountId(foundId, rows)
    if (!survivorId) return { id: null, rows, suppressed: true }
    const survivor = rows.find((row) => row.id === survivorId)
    // Fill a placeholder only when the text matched that visible account itself.
    if (survivor && foundId === survivor.id && draft) {
      const patch = accountIdentityPatch(toRef(survivor), draft)
      if (patch) {
        await patchAccountIdentity(survivor.id, patch, database)
        rows = rows.map((row) =>
          row.id === survivor.id
            ? { ...row, name: patch.name, institution: patch.institution, icon_key: patch.icon_key }
            : row,
        )
      }
    }
    return { id: survivorId, rows, suppressed: false }
  }
  if (isSuppressedSmsAccount(identity, tombstoneIdentities(rows))) {
    return { id: null, rows, suppressed: true }
  }
  if (!draft) return { id: null, rows, suppressed: false }
  const created = await createAccountRecord(draft, database)
  if (!created) return { id: null, rows, suppressed: false }
  return {
    id: created.id,
    rows: [...rows, { ...created, archived_at: null, merged_into_id: null }],
    suppressed: false,
  }
}

function keptAccountId(id: string | null, rows: readonly AccountLinkRow[]): string | null {
  if (!id) return null
  return survivorAccountId(id, rows)
}

/** Attach saved accounts to a booked text, creating any that the text names. */
export async function linkBookAccounts(book: SmsBook, database?: SQLiteDatabase): Promise<SmsBook> {
  let rows = await loadAccountLinkRows(database)
  let accountId = keptAccountId(book.accountId, rows)
  if (book.accountLast4) {
    const primary = await ensure(
      rows,
      book.accountLast4,
      book.institution,
      accountTypeForSms(book.creditCard),
      database,
    )
    rows = primary.rows
    if (primary.suppressed || primary.id) accountId = primary.id
  }
  let counterpartyAccountId = keptAccountId(book.counterpartyAccountId, rows)
  if (book.kind === 'transfer' && book.counterpartyLast4) {
    const other = await ensure(
      rows,
      book.counterpartyLast4,
      book.counterpartyInstitution,
      accountTypeForSms(book.counterpartyIsCard),
      database,
    )
    rows = other.rows
    if (other.suppressed || other.id) counterpartyAccountId = other.id
  }
  if (accountId && accountId === counterpartyAccountId) counterpartyAccountId = null
  return { ...book, accountId, counterpartyAccountId }
}

/**
 * SMS rows that still have a last-4 and no account.
 * The stored text names the bank and whether it is a card. A last-4 alone does not:
 * a deleted account must not land on another bank that shares it, and must not come
 * back as a new generic account.
 */
export async function backfillSmsAccounts(): Promise<boolean> {
  const db = await getDb()
  const hits = await db.getAllAsync<{
    id: string
    account_last4: string
    sms_body: string | null
    sender: string | null
    body: string | null
  }>(
    `SELECT t.id, t.account_last4, t.sms_body, m.sender, m.body
     FROM transactions t
     LEFT JOIN sms_messages m ON m.transaction_id = t.id
     WHERE t.origin = 'sms' AND t.account_id IS NULL AND t.account_last4 IS NOT NULL`,
  )
  if (hits.length === 0) return false

  const pending = new Map<string, { last4: string; smsBody: string | null; texts: { sender: string; body: string }[] }>()
  for (const hit of hits) {
    let row = pending.get(hit.id)
    if (!row) {
      row = { last4: hit.account_last4, smsBody: hit.sms_body, texts: [] }
      pending.set(hit.id, row)
    }
    if (hit.sender && hit.body) row.texts.push({ sender: hit.sender, body: hit.body })
  }

  let list = await loadAccountLinkRows()
  const groups = new Map<string, { last4: string; icon: AccountIconKey | null; type: AccountType; ids: string[] }>()
  for (const [id, row] of pending) {
    const texts = row.texts.length > 0 ? row.texts : parseLinkedSms(row.smsBody ?? '')
    const identity = identityFromTexts(row.last4, texts)
    const key = `${row.last4}\0${identity.icon ?? ''}\0${identity.type}`
    const group = groups.get(key)
    if (group) group.ids.push(id)
    else groups.set(key, { last4: row.last4, ...identity, ids: [id] })
  }

  const linked: { accountId: string; ids: string[] }[] = []
  for (const group of groups.values()) {
    // No bank mark, and a deleted account already uses this suffix: do not guess.
    if (!group.icon && tombstoneSharesSuffix(list, group.last4)) continue
    const ensured = await ensure(list, group.last4, group.icon, group.type)
    list = ensured.rows
    if (ensured.id) linked.push({ accountId: ensured.id, ids: group.ids })
  }
  if (linked.length === 0) return false

  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const item of linked) {
      for (const id of item.ids) {
        await txn.runAsync(
          `UPDATE transactions
           SET account_id = ?, updated_at = ?
           WHERE id = ? AND origin = 'sms' AND account_id IS NULL`,
          item.accountId,
          now,
          id,
        )
      }
    }
  })
  return true
}

function identityFromTexts(
  last4: string,
  texts: readonly { sender: string; body: string }[],
): { icon: AccountIconKey | null; type: AccountType } {
  const parsed = texts
    .map((text) => parseSms(text))
    .filter((item) => item.outcome !== 'ignore')
  const matched = parsed.filter((item) => sameAccountSuffix(last4, accountLast4Of(item)))
  const chosen = matched[0] ?? (parsed.length === 1 ? parsed[0] : null)
  if (!chosen) return { icon: null, type: 'bank' }
  return {
    icon: chosen.institution,
    type: accountTypeForSms(creditCardOf(chosen)),
  }
}

function accountLast4Of(parsed: Exclude<SmsParse, { outcome: 'ignore' }>): string | null {
  return parsed.accountLast4
}

function creditCardOf(parsed: Exclude<SmsParse, { outcome: 'ignore' }>): boolean {
  return parsed.outcome === 'reversal' ? false : parsed.creditCard
}

function tombstoneSharesSuffix(rows: readonly AccountLinkRow[], last4: string): boolean {
  return tombstoneIdentities(rows).some((row) => sameAccountSuffix(last4, row.last4))
}

function sameAccountSuffix(stored: string, other: string | null): boolean {
  if (!other) return false
  return stored === other || stored.endsWith(other) || other.endsWith(stored)
}
