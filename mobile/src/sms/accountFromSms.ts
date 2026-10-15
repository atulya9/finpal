import { findCatalogItem } from '../accountCatalog'
import type { AccountInput } from '../db/accountFields'
import { normalizeLast4 } from '../db/accountFields'
import type { AccountIconKey, AccountType } from '../db/types'

const ACCOUNT_TYPES: readonly AccountType[] = ['bank', 'credit_card', 'wallet']

export type SmsAccountDraft = AccountInput & { last4: string }

export type SmsAccountRef = {
  id: string
  name: string
  last4: string | null
  iconKey: AccountIconKey | null
  institution: string | null
  type?: AccountType | null
}

/** A credit-card alert or a card-bill payment. A debit card stays a bank account. */
export function accountTypeForSms(creditCard: boolean): AccountType {
  return creditCard ? 'credit_card' : 'bank'
}

/**
 * Fields for an account learned from a text.
 * The name is the catalog name so the activity row can show the last 4 instead.
 */
export function accountDraftForSms(input: {
  last4: string | null
  iconKey: AccountIconKey | null
  type: AccountType
}): SmsAccountDraft | null {
  const last4 = normalizeLast4(input.last4)
  if (!last4 || last4.length !== 4) return null
  const catalog = catalogFor(input.iconKey, input.type)
  const placeholder = input.type === 'credit_card' ? 'Card' : 'Account'
  return {
    name: catalog?.name ?? placeholder,
    type: input.type,
    // Same word as the name so the activity row shows the last 4, not "Account".
    institution: catalog?.institution ?? placeholder,
    last4,
    icon_key: input.iconKey,
    emoji: null,
  }
}

/**
 * Exact account type wins. A bank account is not a credit card with the same suffix.
 * A row with no type still matches when nothing of the requested type, or of another type, is saved.
 */
export function preferAccountType<T extends { type?: AccountType | null }>(
  hits: readonly T[],
  type?: AccountType | null,
): T[] {
  if (!type) return [...hits]
  const exact = hits.filter((account) => account.type === type)
  if (exact.length > 0) return exact
  if (hits.some((account) => account.type && account.type !== type)) return []
  return hits.filter((account) => !account.type)
}

/**
 * Reuse an account only when the bank and the account type do not disagree.
 * HDFC 1234 and ICICI 1234 stay separate. So do HDFC bank 1234 and HDFC card 1234.
 * A placeholder with no mark can be filled in.
 */
export function findAccountForSms(
  draft: { last4: string; icon_key: string | null; type?: AccountType | null },
  accounts: readonly {
    id: string
    last4: string | null
    iconKey?: string | null
    type?: AccountType | null
  }[],
): string | null {
  const hits = accounts.filter((account) => {
    if (!account.last4) return false
    // ICICI often prints only three digits, as in Acct XX321.
    if (draft.last4.length === 3) return account.last4.endsWith(draft.last4)
    return account.last4 === draft.last4
  })
  let pool: typeof hits
  if (draft.icon_key) {
    const same = hits.filter((account) => account.iconKey === draft.icon_key)
    if (same.length > 0) pool = same
    else {
      const unmarked = hits.filter((account) => !account.iconKey)
      if (unmarked.length === 1 && unmarked.length === hits.length) pool = unmarked
      else return null
    }
  } else if (hits.length === 1) {
    pool = hits
  } else {
    pool = hits
  }
  const typed = preferAccountType(pool, draft.type)
  if (typed.length === 0) return null
  // A 3-digit mask can end several accounts. Use it only when one remains.
  if (typed.length !== 1 && (draft.last4.length < 4 || !draft.icon_key)) return null
  return typed[0]!.id
}

/**
 * True when this text belongs to an account the user deleted.
 * A deleted placeholder does not block a text that names the bank.
 * A text with no bank mark does not bring a deleted account back.
 */
export function isSuppressedSmsAccount(
  draft: { last4: string; icon_key: string | null; type?: AccountType | null },
  tombstones: readonly {
    id: string
    last4: string | null
    iconKey?: string | null
    type?: AccountType | null
  }[],
): boolean {
  if (tombstones.length === 0) return false
  const sameMark = tombstones.filter((row) => (row.iconKey ?? null) === (draft.icon_key ?? null))
  if (findAccountForSms(draft, sameMark)) return true
  if (draft.icon_key) return false
  return findAccountForSms(draft, tombstones) != null
}

/**
 * Fill a bank mark onto a placeholder row created before the sender was known.
 * A name or mark the user already set stays as it is.
 */
export function accountIdentityPatch(
  existing: SmsAccountRef,
  draft: SmsAccountDraft,
): { name: string; institution: string | null; icon_key: string } | null {
  if (existing.iconKey || !draft.icon_key) return null
  const placeholderName = existing.name === 'Account' || existing.name === 'Card'
  const placeholderInstitution =
    !existing.institution || existing.institution === 'Account' || existing.institution === 'Card'
  return {
    name: placeholderName ? draft.name : existing.name,
    institution: placeholderInstitution ? draft.institution : existing.institution,
    icon_key: draft.icon_key,
  }
}

function catalogFor(
  iconKey: AccountIconKey | null,
  preferred: AccountType,
): { name: string; institution: string } | null {
  const direct = findCatalogItem(preferred, iconKey)
  if (direct) return direct
  for (const type of ACCOUNT_TYPES) {
    const item = findCatalogItem(type, iconKey)
    if (item) return item
  }
  return null
}
