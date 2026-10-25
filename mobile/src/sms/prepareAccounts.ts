import type { SQLiteDatabase } from 'expo-sqlite'
import { loadAccountLinkRows } from '../db/accounts'
import type { AccountIconKey } from '../db/types'
import type { IncomingSms } from './capture'
import { messageEnrichment } from '../db/smsEnrichment'
import { blockedSenderPrefixes } from './enrich'
import { enrichmentFacts } from './enrichmentFacts'
import { linkBookAccounts } from './linkAccounts'
import { SMS_UNREFERENCED_PAIR_WINDOW_MS } from './matchWindow'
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
  /** Bank texts that print only a short suffix for their own account, e.g. ICICI's "XX790". */
  const shortEnds: Leg[] = []
  /** Bank texts that print the other end of a payment in full. */
  const otherEnds: Leg[] = []
  for (const message of messages) {
    const parsed = parseSms(message, { blockedSenderPrefixes: blocked })
    if (parsed.outcome === 'ignore' || !parsed.accountLast4) continue
    // Reviews and reversals only save an account when the bank is known.
    if (parsed.outcome !== 'movement' && !parsed.institution) continue
    // A text the user's rules ignore never books, so it never saves an account.
    const facts = enrichmentFacts(parsed, message.sender, message.body)
    if (facts && (await messageEnrichment(db, message.id, facts, rules)).action === 'ignore') continue
    const creditCard = parsed.outcome === 'reversal' ? false : parsed.creditCard
    if (parsed.outcome === 'movement') {
      const leg = {
        institution: parsed.institution, creditCard, direction: parsed.direction,
        amountPaise: parsed.amountPaise, upiRef: parsed.upiRef, receivedAt: message.receivedAt,
      }
      if (parsed.accountLast4.length < 4 && parsed.institution) shortEnds.push({ ...leg, last4: parsed.accountLast4 })
      if (parsed.counterpartyLast4?.length === 4) otherEnds.push({ ...leg, last4: parsed.counterpartyLast4 })
    }
    await saveAccount(db, parsed.accountLast4, parsed.institution, creditCard)
  }
  // Booking pairs a debit naming "XX6790" with the bank's own "XX790" credit for
  // the same payment and saves 6790 at that bank. Do the same for the same pairs,
  // so pairing finds the account already saved.
  for (const other of otherEnds) {
    for (const end of shortEnds) {
      if (other.last4.endsWith(end.last4) && samePayment(other, end)) {
        await saveAccount(db, other.last4, end.institution, end.creditCard)
      }
    }
  }
  const created = new Set<string>()
  for (const row of await loadAccountLinkRows(db)) if (!before.has(row.id)) created.add(row.id)
  return created
}

type Leg = {
  last4: string
  institution: AccountIconKey | null
  creditCard: boolean
  direction: 'debit' | 'credit'
  amountPaise: number
  upiRef: string | null
  receivedAt: number
}

/** The two legs `decideSmsCapture` would pair: one payment seen from both banks. */
function samePayment(left: Leg, right: Leg): boolean {
  if (left.direction === right.direction || left.amountPaise !== right.amountPaise) return false
  if (left.upiRef && right.upiRef) return left.upiRef === right.upiRef
  return Math.abs(left.receivedAt - right.receivedAt) <= SMS_UNREFERENCED_PAIR_WINDOW_MS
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
