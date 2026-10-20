import type { SQLiteDatabase } from 'expo-sqlite'
import { loadAccountLinkRows } from '../db/accounts'
import { matchableIdentities, survivorAccountId } from '../db/accountLink'
import { getDb, trackDbWork } from '../db/client'
import { addTransactionLabel, ensureLabel } from '../db/labels'
import { loadSmsRules } from '../db/smsRules'
import { isAccountIconKey, type TxInstrument, type TxKind } from '../db/types'
import { newId, nowIso } from '../db/util'
import { decideSmsCapture, type IncomingSms, type OpenSms } from './capture'
import type { SmsBook } from './draft'
import { blockedSenderPrefixes, enrichSms, type SmsEnrichment } from './enrich'
import { enrichmentFacts } from './enrichmentFacts'
import { messageEnrichment, enrichmentCategoryId, applyEnrichmentProjection } from '../db/smsEnrichment'
import { linkBookAccounts } from './linkAccounts'
import { smsMatchSince } from './matchWindow'
import { linkedSmsText } from './smsText'
import { AMOUNT_CAP_PAISE, parseSms, type SmsParse, type SmsReview } from './parseSms'
import type { SmsRule } from './smsRule'
import { readParsedEvent, saveSmsEvent, seenSmsEvent } from './events'
import { reconcileSmsReversals } from './reversals'

const INSTRUMENTS: readonly TxInstrument[] = [
  'upi',
  'card',
  'neft',
  'imps',
  'cash',
  'other',
]

function parseKind(value: string): TxKind {
  if (value === 'invest') return 'transfer'
  if (
    value === 'spend' ||
    value === 'income' ||
    value === 'transfer' ||
    value === 'unknown'
  ) {
    return value
  }
  return 'unknown'
}

function parseInstrument(value: string | null): TxInstrument | null {
  if (value && (INSTRUMENTS as readonly string[]).includes(value)) {
    return value as TxInstrument
  }
  return null
}

function isUnique(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err)
  return /unique/i.test(message)
}

async function loadRecentSms(
  sinceIso: string,
  reference: string | null,
  db: SQLiteDatabase,
): Promise<OpenSms[]> {
  const rows = await db.getAllAsync<{
    id: string
    origin_ref: string | null
    kind: string
    direction: string
    amount_paise: number
    account_last4: string | null
    account_icon_key: string | null
    counterparty_icon_key: string | null
    received_at: string
    sms_body: string | null
    upi_ref: string | null
    instrument: string | null
    ignored_at: string | null
    confirmed_at: string | null
    counterparty_last4: string | null
  }>(
    `SELECT t.id, t.origin_ref, t.kind, t.direction, t.amount_paise,
            COALESCE(t.account_last4, a.last4) AS account_last4,
            CASE
              WHEN a.last4 IS NOT NULL AND a.last4 = COALESCE(t.account_last4, a.last4) THEN a.icon_key
              ELSE COALESCE(
                (SELECT al.icon_key FROM accounts al
                 WHERE al.merged_into_id = t.account_id
                   AND al.last4 = COALESCE(t.account_last4, a.last4)
                 LIMIT 1),
                a.icon_key
              )
            END AS account_icon_key,
            CASE
              WHEN cp.last4 IS NOT NULL AND cp.last4 = COALESCE(t.counterparty_last4, cp.last4) THEN cp.icon_key
              ELSE COALESCE(
                (SELECT cl.icon_key FROM accounts cl
                 WHERE cl.merged_into_id = t.counterparty_account_id
                   AND cl.last4 = COALESCE(t.counterparty_last4, cp.last4)
                 LIMIT 1),
                cp.icon_key
              )
            END AS counterparty_icon_key,
            t.received_at, t.sms_body,
            t.upi_ref, t.instrument, t.ignored_at, t.confirmed_at,
            COALESCE(t.counterparty_last4, cp.last4) AS counterparty_last4
     FROM transactions t
     LEFT JOIN accounts a ON a.id = t.account_id
     LEFT JOIN accounts cp ON cp.id = t.counterparty_account_id
     WHERE t.origin = 'sms' AND (t.received_at >= ? OR t.upi_ref = ?)
     ORDER BY CASE WHEN t.upi_ref = ? THEN 0 ELSE 1 END, t.received_at DESC
     LIMIT 300`,
    sinceIso,
    reference,
    reference,
  )
  const messages = rows.length ? await db.getAllAsync<{
    message_id: string
    transaction_id: string
    sender: string
    body: string
    received_at: number
    parsed_json: string | null
  }>(
    `SELECT m.message_id, m.transaction_id, m.sender, m.body, m.received_at, e.parsed_json
     FROM sms_messages m LEFT JOIN sms_events e ON e.message_id = m.message_id WHERE m.transaction_id IN (${rows.map(() => '?').join(',')})`,
    ...rows.map((row) => row.id),
  ) : []
  return rows.map((row) => ({
    id: row.id,
    originRef: row.origin_ref,
    kind: parseKind(row.kind),
    direction: row.direction === 'credit' ? 'credit' : 'debit',
    amountPaise: row.amount_paise,
    accountLast4: row.account_last4,
    institution:
      row.account_icon_key && isAccountIconKey(row.account_icon_key)
        ? row.account_icon_key
        : null,
    counterpartyLast4: row.counterparty_last4,
    counterpartyInstitution: row.counterparty_icon_key && isAccountIconKey(row.counterparty_icon_key)
      ? row.counterparty_icon_key : null,
    receivedAt: Date.parse(row.received_at),
    smsBody: row.sms_body,
    messages: messages.filter((sms) => sms.transaction_id === row.id).map((sms) => ({
      id: sms.message_id, sender: sms.sender, body: sms.body, receivedAt: sms.received_at,
      parsed: (() => { const p = readParsedEvent(sms.parsed_json, sms.sender, sms.body); return p.outcome === 'movement' ? p : undefined })(),
    })),
    upiRef: row.upi_ref,
    instrument: parseInstrument(row.instrument),
    ignored: row.ignored_at != null,
    confirmed: row.confirmed_at != null,
  }))
}

function receivedIso(ms: number): string {
  const stamp = Number.isFinite(ms) && ms > 0 ? ms : Date.now()
  return new Date(stamp).toISOString()
}

async function savedAccountId(db: SQLiteDatabase, id: string | null): Promise<string | null> {
  if (!id) return null
  const rows = await db.getAllAsync<{
    id: string
    archived_at: string | null
    merged_into_id: string | null
  }>('SELECT id, archived_at, merged_into_id FROM accounts')
  return survivorAccountId(id, rows)
}

async function ensureRuleLabel(db: SQLiteDatabase, name: string | null): Promise<void> {
  if (!name) return
  await ensureLabel(db, name)
}

async function attachRuleLabel(
  db: SQLiteDatabase,
  id: string,
  enrichment: SmsEnrichment,
): Promise<void> {
  if (!enrichment.labelName) return
  // A later alert for the same transfer must not remove labels the user added.
  await addTransactionLabel(db, id, enrichment.labelName)
}

function shownNote(book: SmsBook, enrichment: SmsEnrichment): string | null {
  if (book.kind === 'transfer') return null
  return enrichment.displayMerchant ?? book.merchant
}

function storedMerchant(book: SmsBook): string | null {
  return book.kind === 'transfer' ? null : book.merchant
}

async function insertSms(
  db: SQLiteDatabase,
  originRef: string,
  receivedAt: number,
  book: SmsBook,
  enrichment: SmsEnrichment,
  categoryId: string | null,
  sender: string,
  smsBody: string,
): Promise<string> {
  const id = newId()
  const now = nowIso()
  await db.runAsync(
    `INSERT INTO transactions (
       id, amount_paise, direction, kind, origin, origin_ref,
       received_at, created_at, updated_at,
       account_id, counterparty_account_id, category_id,
       merchant, note, instrument, upi_ref, account_last4, counterparty_last4,
       sms_body, balance_after_paise, confidence, confirmed_at, ignored_at
     ) VALUES (
       ?, ?, ?, ?, 'sms', ?,
       ?, ?, ?,
       ?, ?, ?,
       ?, ?, ?, ?, ?, ?,
       ?, ?, ?, ?, NULL
     )`,
    id,
    book.amountPaise,
    book.direction,
    book.kind,
    originRef,
    receivedIso(receivedAt),
    now,
    now,
    book.accountId,
    book.counterpartyAccountId,
    categoryId,
    storedMerchant(book),
    shownNote(book, enrichment),
    book.instrument,
    book.upiRef,
    book.accountLast4,
    book.counterpartyLast4,
    linkedSmsText(null, { sender, body: smsBody }),
    book.balanceAfterPaise,
    book.confidence,
    now,
  )
  return id
}

async function insertReview(
  db: SQLiteDatabase,
  message: IncomingSms,
  review: SmsReview,
  amountPaise: number,
  accountId: string | null,
  note: string | null,
  categoryId: string | null,
): Promise<string> {
  const id = newId()
  const now = nowIso()
  // The reference stays in the text. A unique upi_ref here would block the later bank alert.
  await db.runAsync(
    `INSERT INTO transactions (
       id, amount_paise, direction, kind, origin, origin_ref,
       received_at, created_at, updated_at,
       account_id, counterparty_account_id, category_id,
       merchant, note, instrument, upi_ref, account_last4, counterparty_last4,
       sms_body, balance_after_paise, confidence, confirmed_at, ignored_at
     ) VALUES (
       ?, ?, ?, 'unknown', 'sms', ?,
       ?, ?, ?,
       ?, NULL, ?,
       ?, ?, ?, NULL, ?, ?,
       ?, ?, 'low', NULL, NULL
     )`,
    id,
    amountPaise,
    review.direction ?? 'debit',
    message.id,
    receivedIso(message.receivedAt),
    now,
    now,
    accountId,
    categoryId,
    review.merchant,
    note,
    review.instrument,
    review.accountLast4,
    review.counterpartyLast4,
    linkedSmsText(null, { sender: message.sender, body: message.body }),
    review.balanceAfterPaise,
  )
  return id
}

async function storeReview(
  db: SQLiteDatabase,
  message: IncomingSms,
  review: SmsReview,
  enrichment: SmsEnrichment,
): Promise<boolean> {
  const amountPaise =
    review.amountPaise != null && review.amountPaise > 0 && review.amountPaise <= AMOUNT_CAP_PAISE
      ? review.amountPaise
      : 0
  let accountId: string | null = null
  if (review.accountLast4 && review.institution) {
    const linked = await linkBookAccounts({
      action: 'book',
      kind: 'spend',
      direction: review.direction ?? 'debit',
      amountPaise,
      accountId: null,
      counterpartyAccountId: null,
      accountLast4: review.accountLast4,
      counterpartyLast4: null,
      merchant: review.merchant,
      instrument: review.instrument ?? 'other',
      upiRef: null,
      balanceAfterPaise: review.balanceAfterPaise,
      institution: review.institution,
      counterpartyInstitution: null,
      counterpartyIsCard: false,
      creditCard: review.creditCard,
      confidence: 'low',
    }, db)
    accountId = linked.accountId
  }
  const chosenAccount = await savedAccountId(db, enrichment.accountId)
  if (chosenAccount) accountId = chosenAccount
  const categoryId = await enrichmentCategoryId(db, enrichment, 'unknown')
  const note = enrichment.displayMerchant ?? review.merchant
  await ensureRuleLabel(db, enrichment.labelName)
  const id = await insertReview(db, message, review, amountPaise, accountId, note, categoryId)
  await attachRuleLabel(db, id, enrichment)
  await db.runAsync(
    `INSERT INTO sms_messages (message_id, transaction_id, sender, body, received_at) VALUES (?, ?, ?, ?, ?)`,
    message.id, id, message.sender, message.body, Date.parse(receivedIso(message.receivedAt)),
  )
  await applyEnrichmentProjection(db, id, message.id, enrichment)
  return true
}

async function appendSms(db: SQLiteDatabase, id: string, sender: string, smsBody: string): Promise<void> {
  const existing = await db.getFirstAsync<{ sms_body: string | null }>(
    'SELECT sms_body FROM transactions WHERE id = ? AND origin = ?',
    id,
    'sms',
  )
  const next = linkedSmsText(existing?.sms_body ?? null, { sender, body: smsBody })
  if (!next || next === existing?.sms_body) return
  await db.runAsync(
    `UPDATE transactions SET sms_body = ?, updated_at = ? WHERE id = ? AND origin = 'sms'`,
    next,
    nowIso(),
    id,
  )
}

async function replaceSms(
  db: SQLiteDatabase,
  id: string,
  book: SmsBook,
  sender: string,
  smsBody: string,
  rules: readonly SmsRule[],
): Promise<void> {
  const now = nowIso()
  const existing = await db.getFirstAsync<{
    sms_body: string | null
    note: string | null
    merchant: string | null
  }>(
    'SELECT sms_body, note, merchant FROM transactions WHERE id = ? AND origin = ?',
    id,
    'sms',
  )
  const autoName = existing?.merchant
    ? enrichSms(
        {
          family: null,
          header: null,
          body: '',
          merchant: existing.merchant,
          accountLast4: null,
          direction: null,
          instrument: null,
          amountPaise: null,
        },
        rules,
      ).displayMerchant
    : null
  const keptNote =
    existing?.note && existing.note !== existing.merchant && existing.note !== autoName
      ? existing.note
      : null
  await db.runAsync(
    `UPDATE transactions
     SET amount_paise = ?,
         direction = ?,
         kind = ?,
         account_id = ?,
         counterparty_account_id = ?,
         category_id = NULL,
         merchant = NULL,
         note = ?,
         instrument = ?,
         upi_ref = ?,
         account_last4 = ?,
         counterparty_last4 = ?,
         sms_body = ?,
         balance_after_paise = ?,
         confidence = ?,
         updated_at = ?
     WHERE id = ? AND origin = 'sms'`,
    book.amountPaise,
    book.direction,
    book.kind,
    book.accountId,
    book.counterpartyAccountId,
    keptNote,
    book.instrument,
    book.upiRef,
    book.accountLast4,
    book.counterpartyLast4,
    linkedSmsText(existing?.sms_body ?? null, { sender, body: smsBody }),
    book.balanceAfterPaise,
    book.confidence,
    now,
    id,
  )
}

function asStoredReview(parsed: Exclude<SmsParse, { outcome: 'ignore' }>): SmsReview {
  if (parsed.outcome === 'review') return parsed
  if (parsed.outcome === 'movement') {
    return {
      outcome: 'review',
      institution: parsed.institution,
      amountPaise: parsed.amountPaise,
      direction: parsed.direction,
      accountLast4: parsed.accountLast4,
      counterpartyLast4: parsed.counterpartyLast4,
      merchant: parsed.merchant,
      instrument: parsed.instrument,
      upiRef: parsed.upiRef,
      balanceAfterPaise: parsed.balanceAfterPaise,
      creditCard: parsed.creditCard,
    }
  }
  return {
    outcome: 'review',
    institution: parsed.institution,
    amountPaise: parsed.amountPaise,
    direction: null,
    accountLast4: parsed.accountLast4,
    counterpartyLast4: null,
    merchant: null,
    instrument: parsed.instrument ?? null,
    upiRef: parsed.upiRef,
    balanceAfterPaise: null,
    creditCard: false,
  }
}

/**
 * A payee rule can mark one bank text as a transfer without writing a new amount.
 * A transfer row's own account is the source. A credit named the destination, so
 * that account moves to the counterparty side before the direction becomes debit.
 */
function withRule(book: SmsBook, enrichment: SmsEnrichment): SmsBook {
  if (enrichment.action !== 'transfer' || book.kind === 'transfer') return book
  if (book.direction !== 'credit') return { ...book, kind: 'transfer', direction: 'debit' }
  return {
    ...book,
    kind: 'transfer',
    direction: 'debit',
    accountId: book.counterpartyAccountId,
    counterpartyAccountId: book.accountId,
    accountLast4: book.counterpartyLast4,
    counterpartyLast4: book.accountLast4,
    institution: book.counterpartyInstitution,
    counterpartyInstitution: book.institution,
    creditCard: false,
    counterpartyIsCard: book.creditCard || book.counterpartyIsCard,
  }
}

/** A single message and its effects commit together. */
export function applyIncomingSms(message: IncomingSms): Promise<boolean> {
  return trackDbWork(() => bookIncomingSms(message))
}

async function bookIncomingSms(message: IncomingSms): Promise<boolean> {
  const db = await getDb()
  let changed = false
  try {
    await db.withExclusiveTransactionAsync(async (txn) => {
      changed = await applySmsInTransaction(message, txn)
    })
    return changed
  } catch (error) {
    if (isUnique(error)) return false
    throw error
  }
}

/** The reload owns the outer transaction; every helper uses that same connection. */
export async function applySmsInTransaction(
  message: IncomingSms,
  db: SQLiteDatabase,
  options: { replay?: boolean; rules?: readonly SmsRule[] } = {},
): Promise<boolean> {
  if (!message.id) return false
  if (!options.replay && await seenSmsEvent(db, message)) return false
  const seen = await db.getFirstAsync<{ id: string }>(
    `SELECT message_id AS id FROM sms_messages WHERE message_id = ?
     UNION ALL SELECT id FROM transactions WHERE origin = 'sms' AND origin_ref = ? LIMIT 1`,
    message.id, message.id,
  )
  if (seen) return false
  const rules = options.rules ?? await loadSmsRules(db)
  const parsed = parseSms(message, { blockedSenderPrefixes: blockedSenderPrefixes(rules) })
  if (parsed.outcome === 'ignore') return false
  await saveSmsEvent(db, message, parsed)
  const enrichment = await messageEnrichment(db, message.id, enrichmentFacts(parsed, message.sender, message.body)!, rules)
  if (enrichment.action === 'ignore') {
    await db.runAsync("UPDATE sms_events SET outcome='ignored' WHERE message_id=?", message.id)
    return false
  }
  if (enrichment.action === 'review') {
    await db.runAsync("UPDATE sms_events SET outcome='review' WHERE message_id=?", message.id)
    return storeReview(db, message, asStoredReview(parsed), enrichment)
  }
  if (parsed.outcome === 'reversal') {
    const matched = await reconcileSmsReversals(db)
    const linked = await db.getFirstAsync<{ event_id: string }>('SELECT event_id FROM sms_reversal_links WHERE event_id = ?', message.id)
    if (!linked) await storeReview(db, message, { ...asStoredReview(parsed), direction: 'credit' }, enrichment)
    return matched || !linked
  }
  if (parsed.outcome === 'review') {
    return storeReview(db, message, asStoredReview(parsed), enrichment)
  }
  const [linkRows, open] = await Promise.all([
    loadAccountLinkRows(db), loadRecentSms(smsMatchSince(message.receivedAt), parsed.upiRef, db),
  ])
  const decision = decideSmsCapture(message, matchableIdentities(linkRows), open)
  if (decision.type === 'skip') return false
  if (decision.type === 'review') return storeReview(db, message, decision.review, enrichment)
  if (decision.type === 'void') return false // Reversals are handled from durable events above.
  const shaped = decision.type === 'attach' ? null : withRule(decision.book, enrichment)
  let book = shaped ? await linkBookAccounts(shaped, db) : null
  const chosenAccount = book ? await savedAccountId(db, enrichment.accountId) : null
  if (book && chosenAccount) book = { ...book, accountId: chosenAccount }
  const categoryId = book ? await enrichmentCategoryId(db, enrichment, book.kind) : null
  await ensureRuleLabel(db, enrichment.labelName)
  let id: string
  if (decision.type === 'attach') {
    id = decision.id
    await appendSms(db, id, message.sender, message.body)
  } else if (decision.type === 'replace' && book) {
    id = decision.id
    await replaceSms(db, id, book, message.sender, message.body, rules)
  } else if (decision.type === 'insert' && book) {
    id = await insertSms(db, decision.originRef, message.receivedAt, book, enrichment, categoryId, message.sender, message.body)
  } else throw new Error('Missing SMS book')
  await attachRuleLabel(db, id, enrichment)
  await db.runAsync(
    `INSERT INTO sms_messages (message_id, transaction_id, sender, body, received_at) VALUES (?, ?, ?, ?, ?)`,
    message.id, id, message.sender, message.body, Date.parse(receivedIso(message.receivedAt)),
  )
  await applyEnrichmentProjection(db, id, message.id, enrichment)
  await reconcileSmsReversals(db)
  return true
}
