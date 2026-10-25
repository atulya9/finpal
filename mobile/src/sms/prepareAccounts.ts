import type { SQLiteDatabase } from 'expo-sqlite'
import { loadAccountLinkRows } from '../db/accounts'
import type { AccountIconKey } from '../db/types'
import type { IncomingSms } from './capture'
import { blockedSenderPrefixes } from './enrich'
import { linkBookAccounts } from './linkAccounts'
import { parseSms } from './parseSms'
import type { SmsRule } from './smsRule'

/**
 * Save the account each bank text names before a replay books any of them.
 *
 * A text booked before its account exists books differently: a payment to
 * "XX6336" stays a spend until 6336 is a saved account, and a three-digit
 * "XX790" only links to an existing 6790. Creating accounts first lets one
 * read book what used to take a second. Accounts are created through the same
 * `linkBookAccounts` path as booking, so deleted accounts stay deleted.
 *
 * Returns the ids this created, so the caller can drop any the replay never used.
 */
export async function prepareSmsAccounts(
  messages: readonly IncomingSms[],
  rules: readonly SmsRule[],
  db: SQLiteDatabase,
): Promise<Set<string>> {
  const before = new Set((await loadAccountLinkRows(db)).map((row) => row.id))
  const blocked = blockedSenderPrefixes(rules)
  /** Short suffixes a bank prints for its own account, e.g. ICICI's "XX790". */
  const shortEnds: { suffix: string; institution: AccountIconKey; creditCard: boolean }[] = []
  /** Full numbers other banks print for the other end of a payment. */
  const otherEnds = new Set<string>()
  for (const message of messages) {
    const parsed = parseSms(message, { blockedSenderPrefixes: blocked })
    if (parsed.outcome === 'ignore') continue
    if (parsed.outcome !== 'reversal' && parsed.counterpartyLast4?.length === 4) otherEnds.add(parsed.counterpartyLast4)
    if (!parsed.accountLast4) continue
    // Reviews and reversals only save an account when the bank is known.
    if (parsed.outcome !== 'movement' && !parsed.institution) continue
    const creditCard = parsed.outcome === 'reversal' ? false : parsed.creditCard
    if (parsed.accountLast4.length < 4 && parsed.institution) {
      shortEnds.push({ suffix: parsed.accountLast4, institution: parsed.institution, creditCard })
    }
    await saveAccount(db, parsed.accountLast4, parsed.institution, creditCard)
  }
  // Booking pairs a debit naming "XX6790" with the bank's own "XX790" credit and
  // saves 6790 at that bank. Do the same here, so pairing finds it already saved.
  for (const last4 of otherEnds) {
    for (const end of shortEnds) {
      if (last4.endsWith(end.suffix)) await saveAccount(db, last4, end.institution, end.creditCard)
    }
  }
  const created = new Set<string>()
  for (const row of await loadAccountLinkRows(db)) if (!before.has(row.id)) created.add(row.id)
  return created
}

async function saveAccount(
  db: SQLiteDatabase,
  last4: string,
  institution: AccountIconKey | null,
  creditCard: boolean,
): Promise<void> {
  await linkBookAccounts({
    action: 'book',
    kind: 'spend',
    direction: 'debit',
    amountPaise: 0,
    accountId: null,
    counterpartyAccountId: null,
    accountLast4: last4,
    counterpartyLast4: null,
    merchant: null,
    instrument: 'other',
    upiRef: null,
    balanceAfterPaise: null,
    institution,
    counterpartyInstitution: null,
    counterpartyIsCard: false,
    creditCard,
    confidence: 'low',
  }, db)
}

/** Delete accounts from `ids` that no transaction uses. Returns how many went. */
export async function dropUnusedAccounts(ids: ReadonlySet<string>, db: SQLiteDatabase): Promise<number> {
  let dropped = 0
  for (const id of ids) {
    const used = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM transactions WHERE account_id = ? OR counterparty_account_id = ? LIMIT 1',
      id, id,
    )
    if (used) continue
    const result = await db.runAsync('DELETE FROM accounts WHERE id = ?', id)
    dropped += result.changes
  }
  return dropped
}
