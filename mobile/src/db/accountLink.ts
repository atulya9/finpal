import { isAccountIconKey, type AccountIconKey, type AccountType } from './types'

/** One account row, including rows hidden by a delete or a merge. */
export type AccountLinkRow = {
  id: string
  name: string
  type: AccountType
  institution: string | null
  last4: string | null
  icon_key: string | null
  emoji: string | null
  archived_at: string | null
  merged_into_id: string | null
}

/**
 * Identity a text can match. `id` is this row, including a merged-away account.
 * Callers follow `merged_into_id` when they need the account that stays visible.
 */
export type AccountIdentity = {
  id: string
  last4: string | null
  iconKey: AccountIconKey | null
  type: AccountType | null
}

/** The visible account at the end of a merge chain. Null when the account was deleted, or the chain loops. */
export function survivorAccountId(
  id: string,
  rows: readonly { id: string; archived_at: string | null; merged_into_id: string | null }[],
): string | null {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const seen = new Set<string>()
  let current: string | null = id
  while (current && !seen.has(current)) {
    seen.add(current)
    const row = byId.get(current)
    if (!row) return null
    if (row.merged_into_id) {
      current = row.merged_into_id
      continue
    }
    if (row.archived_at) return null
    return current
  }
  return null
}

/** Visible accounts, plus merged accounts under their own id. Deleted accounts are omitted. */
export function matchableIdentities(rows: readonly AccountLinkRow[]): AccountIdentity[] {
  return rows.flatMap((row) => {
    if (!survivorAccountId(row.id, rows)) return []
    return [identityOf(row)]
  })
}

/**
 * Deleted accounts, and merged accounts whose keeper was deleted.
 * A later text that matches one of these must not create a new visible account.
 */
export function tombstoneIdentities(rows: readonly AccountLinkRow[]): AccountIdentity[] {
  return rows.flatMap((row) => {
    const visible = !row.archived_at && !row.merged_into_id
    if (visible) return []
    if (row.merged_into_id && survivorAccountId(row.id, rows)) return []
    return [identityOf(row)]
  })
}

function identityOf(row: AccountLinkRow): AccountIdentity {
  return {
    id: row.id,
    last4: row.last4,
    iconKey: row.icon_key && isAccountIconKey(row.icon_key) ? row.icon_key : null,
    type: row.type,
  }
}
