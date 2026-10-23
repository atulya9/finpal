import type { SQLiteDatabase } from 'expo-sqlite'
import {
  isAccountType,
  parseAccountInput,
  type AccountInput,
} from './accountFields'
import type { AccountLinkRow } from './accountLink'
import { getDb } from './client'
import { newId, nowIso } from './util'
import { retargetStoredFilters } from './storedFilters'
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
     WHERE archived_at IS NULL AND merged_into_id IS NULL
     ORDER BY name ASC, created_at ASC`,
  )
  return rows.map(normalizeRow)
}

/** Every account row, including ones hidden by a delete or a merge. */
export async function loadAccountLinkRows(database?: SQLiteDatabase): Promise<AccountLinkRow[]> {
  const db = database ?? await getDb()
  const rows = await db.getAllAsync<AccountLinkRow>(
    `SELECT id, name, type, institution, last4, icon_key, emoji, archived_at, merged_into_id
     FROM accounts
     ORDER BY created_at ASC`,
  )
  return rows.map(normalizeLinkRow)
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
  database?: SQLiteDatabase,
): Promise<AccountRecord | null> {
  const parsed = parseAccountInput(input)
  if (!parsed) return null

  const db = database ?? await getDb()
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
  database?: SQLiteDatabase,
): Promise<void> {
  const db = database ?? await getDb()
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

/**
 * Hide these accounts from Customize and clear them on past transactions.
 * The row stays, with no merge target, so a later text does not create it again.
 */
export async function deleteAccounts(ids: string[]): Promise<AccountRecord[]> {
  const remove = [...new Set(ids.filter(Boolean))]
  if (remove.length === 0) return loadAccountRecords()

  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const id of remove) {
      const row = await txn.getFirstAsync<{
        archived_at: string | null
        merged_into_id: string | null
      }>(
        'SELECT archived_at, merged_into_id FROM accounts WHERE id = ?',
        id,
      )
      // A merged account stays an alias of the keeper. Deleting the keeper handles it.
      if (!row || row.merged_into_id || row.archived_at) continue

      await retargetRuleAccounts(txn, [id], null, now)
      // Budgets drop the account (like a deleted category); saved filters keep it and match nothing.
      await retargetStoredFilters(txn, 'account', id, null)
      await txn.runAsync(
        `UPDATE transactions
         SET account_id = NULL, updated_at = ?
         WHERE account_id = ?
            OR account_id IN (SELECT id FROM accounts WHERE merged_into_id = ?)`,
        now,
        id,
        id,
      )
      await txn.runAsync(
        `UPDATE transactions
         SET counterparty_account_id = NULL, updated_at = ?
         WHERE counterparty_account_id = ?
            OR counterparty_account_id IN (SELECT id FROM accounts WHERE merged_into_id = ?)`,
        now,
        id,
        id,
      )
      await txn.runAsync(
        `UPDATE accounts
         SET merged_into_id = NULL,
             archived_at = COALESCE(archived_at, ?),
             updated_at = ?
         WHERE merged_into_id = ?`,
        now,
        now,
        id,
      )
      await txn.runAsync(
        `UPDATE accounts
         SET archived_at = ?, merged_into_id = NULL, updated_at = ?
         WHERE id = ?`,
        now,
        now,
        id,
      )
    }
  })
  return loadAccountRecords()
}

/**
 * Hide `sourceIds` and point them at `intoId`.
 * Past transactions move there. A later text for any of them books there too.
 */
export async function mergeAccounts(
  sourceIds: readonly string[],
  intoId: string,
): Promise<AccountRecord[]> {
  const sources = [...new Set(sourceIds.filter((id) => id && id !== intoId))]
  if (!intoId || sources.length === 0) return loadAccountRecords()

  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    const target = await txn.getFirstAsync<{ id: string }>(
      `SELECT id FROM accounts
       WHERE id = ? AND archived_at IS NULL AND merged_into_id IS NULL`,
      intoId,
    )
    if (!target) return

    const merged: string[] = []
    for (const id of sources) {
      const source = await txn.getFirstAsync<{ id: string }>(
        `SELECT id FROM accounts
         WHERE id = ? AND archived_at IS NULL AND merged_into_id IS NULL`,
        id,
      )
      if (!source) continue

      await txn.runAsync(
        `UPDATE accounts SET merged_into_id = ?, updated_at = ? WHERE merged_into_id = ?`,
        intoId,
        now,
        id,
      )
      await txn.runAsync(
        `UPDATE transactions SET account_id = ?, updated_at = ? WHERE account_id = ?`,
        intoId,
        now,
        id,
      )
      await txn.runAsync(
        `UPDATE transactions
         SET counterparty_account_id = ?, updated_at = ?
         WHERE counterparty_account_id = ?`,
        intoId,
        now,
        id,
      )
      await txn.runAsync(
        `UPDATE accounts
         SET archived_at = ?, merged_into_id = ?, updated_at = ?
         WHERE id = ?`,
        now,
        intoId,
        now,
        id,
      )
      merged.push(id)
    }

    if (merged.length === 0) return
    await retargetRuleAccounts(txn, merged, intoId, now)
    for (const id of merged) await retargetStoredFilters(txn, 'account', id, intoId)
    await txn.runAsync(
      `UPDATE transactions
       SET counterparty_account_id = NULL, updated_at = ?
       WHERE account_id = ? AND counterparty_account_id = ?`,
      now,
      intoId,
      intoId,
    )
  })
  return loadAccountRecords()
}

type RuleThen = {
  action?: string
  accountId?: string
  merchant?: string
  category?: string
  label?: string
}

/** Point SMS rules at the keeper, or drop an account that was deleted. */
async function retargetRuleAccounts(
  txn: SQLiteDatabase,
  fromIds: readonly string[],
  toId: string | null,
  now: string,
): Promise<void> {
  if (fromIds.length === 0) return
  const from = new Set(fromIds)
  const rules = await txn.getAllAsync<{ id: string; then_json: string }>(
    'SELECT id, then_json FROM sms_rules',
  )
  for (const rule of rules) {
    const then = parseRuleThen(rule.then_json)
    if (!then?.accountId || !from.has(then.accountId)) continue
    if (toId) {
      then.accountId = toId
      await txn.runAsync(
        'UPDATE sms_rules SET then_json = ?, updated_at = ? WHERE id = ?',
        JSON.stringify(then),
        now,
        rule.id,
      )
      continue
    }
    delete then.accountId
    const stillUseful =
      then.action !== 'label' ||
      Boolean(then.merchant?.trim() || then.category?.trim() || then.label?.trim())
    if (!stillUseful) {
      await txn.runAsync('DELETE FROM sms_rules WHERE id = ?', rule.id)
      continue
    }
    await txn.runAsync(
      'UPDATE sms_rules SET then_json = ?, updated_at = ? WHERE id = ?',
      JSON.stringify(then),
      now,
      rule.id,
    )
  }
}

function parseRuleThen(raw: string): RuleThen | null {
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    return value as RuleThen
  } catch {
    return null
  }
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

function normalizeLinkRow(row: AccountLinkRow): AccountLinkRow {
  return {
    ...normalizeRow(row),
    archived_at: row.archived_at,
    merged_into_id: row.merged_into_id,
  }
}
