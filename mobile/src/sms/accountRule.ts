import { survivorAccountId, type AccountLinkRow } from '../db/accountLink'
import type { AccountType } from '../db/types'
import { findAccountForSms } from './accountFromSms'
import type { SmsEnrichmentFacts, SmsRule } from './smsRule'

/** One saved account a rule can name. Deleted rows stay so a merge can be followed. */
export type RuleAccountRef = {
  id: string
  last4: string | null
  iconKey?: string | null
  type?: AccountType | null
  archivedAt?: string | null
  mergedIntoId?: string | null
}

/** Every saved account row, deleted and merged ones included, as rules see them. */
export function ruleAccountRefs(rows: readonly AccountLinkRow[]): RuleAccountRef[] {
  return rows.map((row) => ({
    id: row.id,
    last4: row.last4,
    iconKey: row.icon_key,
    type: row.type,
    archivedAt: row.archived_at,
    mergedIntoId: row.merged_into_id,
  }))
}

function digits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}

/**
 * True when this text belongs to `accountId`: the account the caller resolved
 * for it, else the one last-4 linking would book it on. A text the linker cannot
 * place (an "other" account, two accounts sharing the digits) matches nothing,
 * so a rule cannot fire on first ingest and stop once the bank account exists.
 * A deleted account matches nothing.
 */
export function accountConditionMatches(
  accountId: string,
  facts: SmsEnrichmentFacts,
  accounts: readonly RuleAccountRef[] = [],
): boolean {
  const wanted = accountId.trim()
  if (!wanted) return false
  const linkRows = toLinkRows(accounts)
  if (facts.accountId) {
    // A saved row is followed through merges; a deleted one is gone. With no
    // list, the caller's id is all there is.
    const known = linkRows.some((row) => row.id === facts.accountId)
    const resolved = known ? survivorAccountId(facts.accountId, linkRows) : facts.accountId
    return resolved === wanted
  }
  if (survivorAccountId(wanted, linkRows) !== wanted) return false
  return linkedAccountId(facts, accounts) === wanted
}

/**
 * The account last-4 linking would book this text on, before a rule assigns one.
 * `facts.accountId` is ignored: that may already be an account a rule wrote.
 */
export function linkedAccountId(
  facts: SmsEnrichmentFacts,
  accounts: readonly RuleAccountRef[],
): string | null {
  const last4 = digits(facts.accountLast4)
  if (last4.length < 3) return null
  const textType = facts.creditCard == null ? null : facts.creditCard ? 'credit_card' : 'bank'
  const linkRows = toLinkRows(accounts)
  // Same pool `linkAccounts` matches: visible accounts and merged aliases. A
  // deleted account is not a match, and must not make a live one ambiguous.
  const found = findAccountForSms(
    {
      last4: last4.length > 4 ? last4.slice(-4) : last4,
      icon_key: facts.accountIconKey ?? null,
      type: textType,
    },
    accounts
      .filter((account) => survivorAccountId(account.id, linkRows) !== null)
      .map((account) => ({
        id: account.id,
        last4: account.last4,
        iconKey: account.iconKey ?? null,
        type: account.type ?? null,
      })),
  )
  return found ? survivorAccountId(found, linkRows) : null
}

function toLinkRows(accounts: readonly RuleAccountRef[]) {
  return accounts.map((account) => ({
    id: account.id,
    archived_at: account.archivedAt ?? null,
    merged_into_id: account.mergedIntoId ?? null,
  }))
}

/**
 * A rule matches a text when its window contains `receivedAt`.
 * No `appliesFrom` means the start is open. No `appliesUntil` means the end is open.
 * `appliesUntil` is exclusive.
 */
export function ruleAppliesAt(
  rule: Pick<SmsRule, 'appliesFrom' | 'appliesUntil'>,
  receivedAt: number | null | undefined,
): boolean {
  const at = typeof receivedAt === 'number' && Number.isFinite(receivedAt) ? receivedAt : null
  if (rule.appliesFrom != null && (at == null || at < rule.appliesFrom)) return false
  if (rule.appliesUntil != null && (at == null || at >= rule.appliesUntil)) return false
  return true
}

/** Rules that are allowed to see a text received at `receivedAt`. */
export function rulesEffectiveAt<T extends Pick<SmsRule, 'appliesFrom' | 'appliesUntil'>>(
  rules: readonly T[],
  receivedAt: number | null | undefined,
): readonly T[] {
  if (rules.every((rule) => rule.appliesFrom == null && rule.appliesUntil == null)) return rules
  return rules.filter((rule) => ruleAppliesAt(rule, receivedAt))
}
