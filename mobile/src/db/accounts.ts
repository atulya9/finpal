import {
  isAccountType,
  parseAccountInput,
  type AccountInput,
} from './accountFields'
import { getDb } from './client'
import { newId, nowIso } from './util'
import type { AccountType } from './types'

export type { AccountInput } from './accountFields'

export type AccountRecord = {
  id: string
  name: string
  type: AccountType
  institution: string | null
  last4: string | null
  icon_key: string | null
  emoji: string | null
}

export async function loadAccountRecords(): Promise<AccountRecord[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<AccountRecord>(
    `SELECT id, name, type, institution, last4, icon_key, emoji
     FROM accounts
     WHERE archived_at IS NULL
     ORDER BY name ASC, created_at ASC`,
  )
  return rows.map(normalizeRow)
}

export async function createAccount(
  input: AccountInput,
): Promise<AccountRecord[]> {
  await createAccountRecord(input)
  return loadAccountRecords()
}

/** Insert one account and return it. Null when the name or type is unusable. */
export async function createAccountRecord(
  input: AccountInput,
): Promise<AccountRecord | null> {
  const parsed = parseAccountInput(input)
  if (!parsed) return null

  const db = await getDb()
  const now = nowIso()
  const id = newId()
  await db.runAsync(
    `INSERT INTO accounts
      (id, name, type, institution, last4, icon_key, emoji, archived_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    id,
    parsed.name,
    parsed.type,
    parsed.institution,
    parsed.last4,
    parsed.icon_key,
    parsed.emoji,
    now,
    now,
  )
  return { id, ...parsed }
}

/** Set the bank mark on an account that was created before the sender was known. */
export async function patchAccountIdentity(
  id: string,
  patch: { name: string; institution: string | null; icon_key: string | null },
): Promise<void> {
  const db = await getDb()
  await db.runAsync(
    `UPDATE accounts
     SET name = ?, institution = ?, icon_key = ?, updated_at = ?
     WHERE id = ? AND archived_at IS NULL`,
    patch.name,
    patch.institution,
    patch.icon_key,
    nowIso(),
    id,
  )
}

export async function updateAccount(
  id: string,
  input: AccountInput,
): Promise<AccountRecord[]> {
  const parsed = parseAccountInput(input)
  if (!id || !parsed) return loadAccountRecords()

  const db = await getDb()
  const now = nowIso()
  await db.runAsync(
    `UPDATE accounts
     SET name = ?, type = ?, institution = ?, last4 = ?, icon_key = ?, emoji = ?, updated_at = ?
     WHERE id = ? AND archived_at IS NULL`,
    parsed.name,
    parsed.type,
    parsed.institution,
    parsed.last4,
    parsed.icon_key,
    parsed.emoji,
    now,
    id,
  )
  return loadAccountRecords()
}

export async function deleteAccount(id: string): Promise<AccountRecord[]> {
  return deleteAccounts([id])
}

export async function deleteAccounts(ids: string[]): Promise<AccountRecord[]> {
  const remove = [...new Set(ids.filter(Boolean))]
  if (remove.length === 0) return loadAccountRecords()

  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const id of remove) {
      await txn.runAsync('DELETE FROM accounts WHERE id = ?', id)
    }
  })
  return loadAccountRecords()
}

function normalizeRow(row: AccountRecord): AccountRecord {
  const parsed = parseAccountInput(row)
  return {
    id: row.id,
    name: parsed?.name ?? row.name,
    type: isAccountType(row.type) ? row.type : 'other',
    institution: parsed?.institution ?? null,
    last4: parsed?.last4 ?? null,
    icon_key: parsed?.icon_key ?? null,
    emoji: parsed?.emoji ?? null,
  }
}
