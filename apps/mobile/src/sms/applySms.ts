import { parseBillNotice } from './billNotice'
import type { SQLiteDatabase } from 'expo-sqlite'
import { loadAccountLinkRows } from '../db/accounts'
import { matchableIdentities } from '../db/accountLink'
import { getDb, trackDbWork } from '../db/client'
import { addTransactionLabel, ensureLabel } from '../db/labels'
import { loadSmsRules } from '../db/smsRules'
import { isAccountIconKey, type TxInstrument, type TxKind } from '../db/types'
import { newId, nowIso } from '../db/util'
import { decideSmsCapture, type IncomingSms, type OpenSms } from './capture'
import { draftSms, fullerLast4, type SmsBook } from './draft'
import {
  linkedAccountId,
  ruleAccountRefs,
  rulesEffectiveAt,
  type RuleAccountRef,
} from './accountRule'
import { blockedSenderPrefixes, enrichSms, type SmsEnrichment } from './enrich'
import { enrichmentFacts } from './enrichmentFacts'
import {
  messageEnrichment,
  enrichmentCategoryId,
  applyEnrichmentProjection,
  recordSecondaryEnrichment,
} from '../db/smsEnrichment'
import { linkBookAccounts } from './linkAccounts'
import { SMS_MATCH_WINDOW_MS, smsMatchSince } from './matchWindow'
import { smsTransactionAt } from './smsDate'
import {
  AMOUNT_CAP_PAISE,
  parseSms,
  rupeeTextToPaise,
  type SmsParse,
  type SmsReview,
} from './parseSms'
import type { SmsRule } from './smsRule'
import {
  deletedSmsEvent,
  readParsedEvent,
  saveSmsEvent,
  seenSmsEvent,
  SMS_PARSER_VERSION,
} from './events'
import { reconcileSmsReversals } from './reversals'
import { otherAccountColumn, textAccountColumn } from '../txnKind'

const INSTRUMENTS: readonly TxInstrument[] = ['upi', 'card', 'neft', 'imps', 'cash', 'other']

function parseKind(value: string): TxKind {
  if (value === 'invest') return 'transfer'
  if (value === 'spend' || value === 'income' || value === 'transfer' || value === 'unknown') {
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

/**
 * When a row's text arrived, in epoch ms: its origin event's time. The row's own
 * `received_at` can be the transaction date written in the text, or a manual edit,
 * so matching never reads it. A row with no event falls back to it.
 */
const ARRIVAL_SQL = `COALESCE(e.received_at, CAST(strftime('%s', t.received_at) AS INTEGER) * 1000)`

/**
 * Open SMS rows a bank text can pair with: the newest 300 in its window, then
 * only those with its amount or reference. `decideSmsCapture` ignores the rest,
 * so filtering in SQLite keeps them from crossing into JS.
 */
async function loadRecentSms(
  sinceIso: string,
  reference: string | null,
  amountPaise: number,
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
    arrival: number
    upi_ref: string | null
    instrument: string | null
    ignored_at: string | null
    confirmed_at: string | null
    counterparty_last4: string | null
  }>(
    `WITH arrivals(id, arrival) AS (
       SELECT t.id, e.received_at
       FROM sms_events e CROSS JOIN transactions t ON t.origin_ref = e.message_id
       WHERE e.received_at BETWEEN ? AND ? AND t.origin = 'sms'
       UNION
       SELECT t.id, ${ARRIVAL_SQL}
       FROM transactions t LEFT JOIN sms_events e ON e.message_id = t.origin_ref
       WHERE t.origin = 'sms' AND t.upi_ref = ?
       UNION
       SELECT t.id, ${ARRIVAL_SQL}
       FROM transactions t LEFT JOIN sms_events e ON e.message_id = t.origin_ref
       WHERE t.origin = 'sms' AND e.message_id IS NULL AND t.received_at >= ?
     )
     SELECT * FROM (
     SELECT t.id, t.origin_ref, t.kind, t.direction, t.amount_paise,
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
            c.arrival,
            t.upi_ref, t.instrument, t.ignored_at, t.confirmed_at,
            COALESCE(t.counterparty_last4, cp.last4) AS counterparty_last4
     FROM transactions t
     JOIN arrivals c ON c.id = t.id
     LEFT JOIN accounts a ON a.id = t.account_id
     LEFT JOIN accounts cp ON cp.id = t.counterparty_account_id
     ORDER BY CASE WHEN t.upi_ref = ? THEN 0 ELSE 1 END, c.arrival DESC
     LIMIT 300
     )
     WHERE amount_paise = ? OR upi_ref = ?
     ORDER BY CASE WHEN upi_ref = ? THEN 0 ELSE 1 END, arrival DESC`,
    Date.parse(sinceIso),
    // A reload saves every text up front; only ones near this text can pair with it.
    Date.parse(sinceIso) + 2 * SMS_MATCH_WINDOW_MS,
    reference,
    sinceIso,
    reference,
    amountPaise,
    reference,
    reference,
  )
  const messages = rows.length
    ? await db.getAllAsync<{
        message_id: string
        transaction_id: string
        sender: string
        body: string
        received_at: number
        parsed_json: string | null
        parser_version: number | null
      }>(
        `SELECT m.message_id, m.transaction_id, e.sender, e.body, e.received_at, e.parsed_json,
            e.parser_version
     FROM sms_messages m JOIN sms_events e ON e.message_id = m.message_id
     WHERE m.transaction_id IN (${rows.map(() => '?').join(',')})
     ORDER BY e.received_at, m.message_id`,
        ...rows.map((row) => row.id),
      )
    : []
  return rows.map((row) => ({
    id: row.id,
    originRef: row.origin_ref,
    kind: parseKind(row.kind),
    direction: row.direction === 'credit' ? 'credit' : 'debit',
    amountPaise: row.amount_paise,
    accountLast4: row.account_last4,
    institution:
      row.account_icon_key && isAccountIconKey(row.account_icon_key) ? row.account_icon_key : null,
    counterpartyLast4: row.counterparty_last4,
    counterpartyInstitution:
      row.counterparty_icon_key && isAccountIconKey(row.counterparty_icon_key)
        ? row.counterparty_icon_key
        : null,
    receivedAt: row.arrival,
    messages: messages
      .filter((sms) => sms.transaction_id === row.id)
      .map((sms) => ({
        id: sms.message_id,
        sender: sms.sender,
        body: sms.body,
        receivedAt: sms.received_at,
        parsed: (() => {
          const p = readParsedEvent(sms.parsed_json, sms.sender, sms.body, sms.parser_version)
          return p.outcome === 'movement' ? p : undefined
        })(),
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

/**
 * What rules make of one text: the facts ingest and refresh both give them, its
 * received time and the account last-4 linking puts it on.
 */
async function textEnrichment(
  db: SQLiteDatabase,
  messageId: string,
  parsed: SmsParse,
  text: { sender: string; body: string; receivedAt: number | null },
  rules: readonly SmsRule[],
  accounts?: readonly RuleAccountRef[],
): Promise<SmsEnrichment | null> {
  const facts = enrichmentFacts(parsed, text.sender, text.body)
  if (!facts) return null
  const known = accounts ?? ruleAccountRefs(await loadAccountLinkRows(db))
  return messageEnrichment(
    db,
    messageId,
    {
      ...facts,
      receivedAt:
        typeof text.receivedAt === 'number' && Number.isFinite(text.receivedAt)
          ? text.receivedAt
          : null,
      accountId: linkedAccountId(facts, known),
    },
    rules,
    known,
  )
}

/** A stored text, read again with the current parser and rules. */
async function storedText(
  db: SQLiteDatabase,
  messageId: string,
  rules: readonly SmsRule[],
): Promise<{ parsed: SmsParse; enrichment: SmsEnrichment | null } | null> {
  const event = await db.getFirstAsync<{
    sender: string
    body: string
    received_at: number
    parsed_json: string | null
    parser_version: number | null
  }>(
    'SELECT sender, body, received_at, parsed_json, parser_version FROM sms_events WHERE message_id = ?',
    messageId,
  )
  if (!event) return null
  const parsed = readParsedEvent(event.parsed_json, event.sender, event.body, event.parser_version)
  const receivedAt = Number(event.received_at)
  const enrichment = await textEnrichment(
    db,
    messageId,
    parsed,
    { sender: event.sender, body: event.body, receivedAt },
    rules,
  )
  return { parsed, enrichment }
}

/** The text that decides how a paired transaction looks: its origin, else its first leg. */
async function primaryMessageId(db: SQLiteDatabase, id: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ message_id: string | null }>(
    `SELECT COALESCE(
       (SELECT m.message_id FROM sms_messages m JOIN transactions t ON t.id = m.transaction_id
        WHERE m.transaction_id = ? AND m.message_id = t.origin_ref),
       (SELECT m2.message_id FROM sms_messages m2 JOIN sms_events e2 ON e2.message_id = m2.message_id
        WHERE m2.transaction_id = ? ORDER BY e2.received_at, m2.message_id LIMIT 1)) AS message_id`,
    id,
    id,
  )
  return row?.message_id ?? null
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
  body: string,
  book: SmsBook,
  enrichment: SmsEnrichment,
  categoryId: string | null,
): Promise<string> {
  const id = newId()
  const now = nowIso()
  await db.runAsync(
    `INSERT INTO transactions (
       id, amount_paise, direction, kind, origin, origin_ref,
       received_at, created_at, updated_at,
       account_id, counterparty_account_id, category_id,
       merchant, note, instrument, upi_ref, account_last4, counterparty_last4,
       balance_after_paise, confidence, confirmed_at, ignored_at
     ) VALUES (
       ?, ?, ?, ?, 'sms', ?,
       ?, ?, ?,
       ?, ?, ?,
       ?, ?, ?, ?, ?, ?,
       ?, ?, ?, NULL
     )`,
    id,
    book.amountPaise,
    book.direction,
    book.kind,
    originRef,
    receivedIso(smsTransactionAt(body, receivedAt) ?? receivedAt),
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
       balance_after_paise, confidence, confirmed_at, ignored_at
     ) VALUES (
       ?, ?, ?, 'unknown', 'sms', ?,
       ?, ?, ?,
       ?, NULL, ?,
       ?, ?, ?, NULL, ?, ?,
       ?, 'low', NULL, NULL
     )`,
    id,
    amountPaise,
    review.direction ?? 'debit',
    message.id,
    receivedIso(smsTransactionAt(message.body, message.receivedAt) ?? message.receivedAt),
    now,
    now,
    accountId,
    categoryId,
    review.merchant,
    note,
    review.instrument,
    review.accountLast4,
    review.counterpartyLast4,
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
    const linked = await linkBookAccounts(
      {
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
      },
      db,
    )
    accountId = linked.accountId
  }
  const baseAccountId = accountId
  const categoryId = await enrichmentCategoryId(db, enrichment, 'unknown')
  const note = enrichment.displayMerchant ?? review.merchant
  await ensureRuleLabel(db, enrichment.labelName)
  const id = await insertReview(db, message, review, amountPaise, accountId, note, categoryId)
  await attachRuleLabel(db, id, enrichment)
  await db.runAsync(
    'INSERT INTO sms_messages (message_id, transaction_id) VALUES (?, ?)',
    message.id,
    id,
  )
  await applyEnrichmentProjection(db, id, message.id, enrichment, { baseAccountId })
  return true
}

async function touchSms(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync(
    `UPDATE transactions SET updated_at = ? WHERE id = ? AND origin = 'sms'`,
    nowIso(),
    id,
  )
}

/**
 * A later leg may be the one that writes the date. A row still on a text's arrival
 * time takes it; a date the person or an earlier text set stays.
 */
async function adoptWrittenDate(
  db: SQLiteDatabase,
  id: string,
  message: IncomingSms,
): Promise<void> {
  const written = smsTransactionAt(message.body, message.receivedAt)
  if (written == null) return
  const row = await db.getFirstAsync<{ received_at: string }>(
    'SELECT received_at FROM transactions WHERE id = ?',
    id,
  )
  if (!row) return
  const leg = await db.getFirstAsync<{ message_id: string }>(
    `SELECT e.message_id FROM sms_messages m JOIN sms_events e ON e.message_id = m.message_id
     WHERE m.transaction_id = ? AND e.received_at = ? LIMIT 1`,
    id,
    Date.parse(row.received_at),
  )
  if (!leg) return
  await db.runAsync(
    'UPDATE transactions SET received_at = ? WHERE id = ?',
    receivedIso(written),
    id,
  )
}

async function replaceSms(
  db: SQLiteDatabase,
  id: string,
  book: SmsBook,
  rules: readonly SmsRule[],
): Promise<void> {
  const now = nowIso()
  const existing = await db.getFirstAsync<{
    note: string | null
    merchant: string | null
  }>('SELECT note, merchant FROM transactions WHERE id = ? AND origin = ?', id, 'sms')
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
         merchant = ?,
         note = ?,
         instrument = ?,
         upi_ref = CASE
           WHEN EXISTS (SELECT 1 FROM transactions o WHERE o.upi_ref = ? AND o.id <> ?) THEN upi_ref
           ELSE ?
         END,
         account_last4 = ?,
         counterparty_last4 = ?,
         balance_after_paise = ?,
         confidence = ?,
         updated_at = ?
     WHERE id = ? AND origin = 'sms'`,
    book.amountPaise,
    book.direction,
    book.kind,
    book.accountId,
    book.counterpartyAccountId,
    storedMerchant(book),
    keptNote,
    book.instrument,
    // Another row (an ignored payment, a duplicate) can hold the reference. The
    // unique index would otherwise drop this text, or abort a whole reload.
    book.upiRef,
    id,
    book.upiRef,
    book.accountLast4,
    book.counterpartyLast4,
    book.balanceAfterPaise,
    book.confidence,
    now,
    id,
  )
}

/**
 * The plain alert booked first. The referenced text becomes the primary leg
 * (`origin_ref`) and the plain one is kept as secondary. Fields the user
 * already set, and the plain alert's own balance and account, stay. The user's
 * edits move with the primary role, so a later enrichment refresh keeps them.
 */
async function promoteReferencedSms(
  db: SQLiteDatabase,
  id: string,
  message: IncomingSms,
  parsed: Extract<SmsParse, { outcome: 'movement' }>,
  book: SmsBook,
  rules: readonly SmsRule[],
): Promise<void> {
  const messageId = message.id
  const now = nowIso()
  const existing = await db.getFirstAsync<{
    origin_ref: string | null
    kind: string
    note: string | null
    merchant: string | null
    category_id: string | null
    account_id: string | null
    counterparty_account_id: string | null
    account_last4: string | null
    counterparty_last4: string | null
    instrument: string | null
    direction: string
  }>(
    `SELECT origin_ref, kind, note, merchant, category_id, account_id, counterparty_account_id,
            account_last4, counterparty_last4, instrument, direction
     FROM transactions WHERE id = ? AND origin = 'sms'`,
    id,
  )
  const plainId = existing?.origin_ref ?? null
  // Overrides, projection provenance and the base type belong to the primary leg.
  const moved = plainId ? await movePrimaryEnrichment(db, plainId, messageId) : null
  let plainMerchant: string | null = null
  if (plainId) {
    const plain = await storedText(db, plainId, rules)
    if (plain?.parsed.outcome === 'movement') plainMerchant = plain.parsed.merchant
    if (plain?.enrichment) await recordSecondaryEnrichment(db, plainId, plain.enrichment)
  }
  // Read again now that the user's overrides sit on this text.
  const enrichment = (await textEnrichment(db, messageId, parsed, message, rules))!
  // An unedited plain spend can turn out to be a transfer once the full text names both ends.
  // Compare with the plain text's own type, not one a catalogue projected onto it.
  const kindChanged =
    !moved?.edited && existing != null && (moved?.baseKind ?? existing.kind) !== book.kind
  const sameSide = !kindChanged || existing?.direction === book.direction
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
  // A note or category a rule or the catalogue put on the plain text is not the
  // user's. The referenced text's own enrichment replaces it.
  const userNote = Boolean(
    existing?.note &&
    existing.note !== existing.merchant &&
    existing.note !== autoName &&
    (!moved || moved.nameSet || existing.note !== moved.appliedNote),
  )
  const userCategory = Boolean(
    existing?.category_id &&
    (!moved || moved.categorySet || existing.category_id !== moved.appliedCategoryId),
  )
  const merchant =
    kindChanged || !existing?.merchant || existing.merchant === plainMerchant
      ? storedMerchant(book)
      : existing.merchant
  const accountLast4 = sameSide
    ? fullerLast4(existing?.account_last4 ?? null, book.accountLast4)
    : book.accountLast4
  const counterpartyLast4 = sameSide
    ? fullerLast4(existing?.counterparty_last4 ?? null, book.counterpartyLast4)
    : book.counterpartyLast4
  const instrument =
    !existing?.instrument || existing.instrument === 'other' ? book.instrument : existing.instrument
  // Both alerts name the same own account, so the text's side is the same one
  // whatever the purpose. Keep the plain alert's own account there, not one a
  // rule or the person put on it: the projection below applies those again.
  const kind = (kindChanged ? book.kind : (existing?.kind ?? book.kind)) as TxKind
  const bookTextColumn = textAccountColumn(book.kind, parsed.direction)
  const existingTextColumn = textAccountColumn(
    (existing?.kind ?? book.kind) as TxKind,
    parsed.direction,
  )
  const existingText =
    existingTextColumn === 'accountId'
      ? (existing?.account_id ?? null)
      : (existing?.counterparty_account_id ?? null)
  const existingOther =
    existingTextColumn === 'accountId'
      ? (existing?.counterparty_account_id ?? null)
      : (existing?.account_id ?? null)
  const plainBase =
    moved?.ruleAccount && moved.ruleAccount.id === existingText
      ? moved.ruleAccount.baseId
      : moved?.accountEdited
        ? null
        : existingText
  const baseAccountId = plainBase ?? book[bookTextColumn]
  const otherAccountId =
    (moved?.accountEdited ? null : existingOther) ?? book[otherAccountColumn(bookTextColumn)]
  const textColumn = textAccountColumn(kind, parsed.direction)
  const accountId = textColumn === 'accountId' ? baseAccountId : otherAccountId
  const counterpartyAccountId = textColumn === 'accountId' ? otherAccountId : baseAccountId
  await db.runAsync(
    `UPDATE transactions
     SET merchant = ?,
         note = ?,
         kind = ?,
         direction = ?,
         upi_ref = COALESCE(
           upi_ref,
           CASE WHEN EXISTS (SELECT 1 FROM transactions o WHERE o.upi_ref = ? AND o.id <> ?)
                THEN NULL ELSE ? END
         ),
         instrument = ?,
         account_last4 = ?,
         counterparty_last4 = ?,
         balance_after_paise = CASE WHEN ? THEN ? ELSE COALESCE(balance_after_paise, ?) END,
         account_id = ?,
         counterparty_account_id = ?,
         category_id = CASE WHEN ? THEN NULL ELSE category_id END,
         origin_ref = ?,
         confidence = ?,
         updated_at = ?
     WHERE id = ? AND origin = 'sms'`,
    merchant,
    userNote ? existing!.note : shownNote(book, enrichment),
    kind,
    kindChanged ? book.direction : (existing?.direction ?? book.direction),
    book.upiRef,
    id,
    book.upiRef,
    instrument,
    accountLast4,
    counterpartyLast4,
    // The sides swapped: the plain credit's balance belonged to the other account.
    sameSide ? 0 : 1,
    book.balanceAfterPaise,
    book.balanceAfterPaise,
    accountId,
    counterpartyAccountId,
    kindChanged ? 1 : 0,
    messageId,
    book.confidence,
    now,
    id,
  )
  const before = await db.getFirstAsync<{ kind: string }>(
    'SELECT kind FROM transactions WHERE id = ?',
    id,
  )
  // Manual, rule and base accounts go on the text's side, as on any other booking.
  await applyEnrichmentProjection(db, id, messageId, enrichment, { baseAccountId })
  const after = await db.getFirstAsync<{ kind: string }>(
    'SELECT kind FROM transactions WHERE id = ?',
    id,
  )
  // The projection may reclassify (and swap the last-4 sides). Then its fields stand.
  // Accounts are always the projection's.
  const reclassified = before?.kind !== after?.kind
  await db.runAsync(
    `UPDATE transactions
     SET category_id = CASE WHEN ? THEN COALESCE(?, category_id) ELSE category_id END,
         note = CASE WHEN ? THEN ? ELSE note END,
         merchant = ?,
         account_last4 = CASE WHEN ? THEN ? ELSE account_last4 END,
         counterparty_last4 = CASE WHEN ? THEN ? ELSE counterparty_last4 END,
         origin_ref = ?
     WHERE id = ? AND origin = 'sms'`,
    reclassified || kindChanged || !userCategory ? 0 : 1,
    existing?.category_id ?? null,
    userNote ? 1 : 0,
    userNote ? (existing?.note ?? null) : null,
    merchant,
    reclassified ? 0 : 1,
    accountLast4,
    reclassified ? 0 : 1,
    counterpartyLast4,
    messageId,
    id,
  )
}

type MovedEnrichment = {
  /** The user had set the transaction's type. */
  edited: boolean
  baseKind: string | null
  /** What the projection last wrote for the plain text, to tell it from a user edit. */
  appliedNote: string | null
  appliedCategoryId: string | null
  nameSet: boolean
  categorySet: boolean
  /** The plain text's account provenance, which moves with the rest of its snapshot. */
  accountEdited: boolean
  ruleAccount: { id: string; baseId: string | null } | null
}

function snapshotAccounts(
  raw: string | null,
): Pick<MovedEnrichment, 'accountEdited' | 'ruleAccount'> {
  let value: { accountEdited?: unknown; ruleAccount?: unknown } = {}
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) value = parsed
  } catch {
    /* Optional provenance. */
  }
  const rule = value.ruleAccount as { id?: unknown; baseId?: unknown } | undefined
  return {
    accountEdited: value.accountEdited === true,
    ruleAccount:
      rule && typeof rule === 'object' && typeof rule.id === 'string' && rule.id
        ? {
            id: rule.id,
            baseId: typeof rule.baseId === 'string' && rule.baseId ? rule.baseId : null,
          }
        : null,
  }
}

/**
 * Copy the plain leg's enrichment state (user overrides, base type, what the
 * projection last applied, and its account provenance: `manualAccountId`,
 * `manualOtherAccountId`, `ruleAccount`, `sourceDirection` in `result_json`)
 * onto the referenced leg that becomes primary. Both alerts are the same
 * direction, so the text's side those accounts name does not move.
 * `edited` is true when the user had set the transaction's type.
 */
async function movePrimaryEnrichment(
  db: SQLiteDatabase,
  plainId: string,
  messageId: string,
): Promise<MovedEnrichment | null> {
  const plain = await db.getFirstAsync<{
    override_kind: string | null
    base_kind: string | null
    applied_note: string | null
    applied_category_id: string | null
    name_set: number | null
    category_set: number | null
    result_json: string | null
  }>(
    `SELECT override_kind, base_kind, applied_note, applied_category_id, name_set, category_set,
            result_json
     FROM sms_enrichments WHERE message_id = ?`,
    plainId,
  )
  if (!plain) return null
  await db.runAsync(
    `INSERT INTO sms_enrichments (
       message_id, merchant_id, merchant_key, catalogue_version, result_json,
       applied_note, applied_category_id, applied_label,
       override_name, name_set, override_category_id, category_set, override_labels_json,
       override_kind, override_ignored, base_kind, base_ignored_at, manual_edit_json, updated_at)
     SELECT ?, merchant_id, merchant_key, catalogue_version, result_json,
       applied_note, applied_category_id, applied_label,
       override_name, name_set, override_category_id, category_set, override_labels_json,
       override_kind, override_ignored, base_kind, base_ignored_at, manual_edit_json, ?
     FROM sms_enrichments WHERE message_id = ?
     ON CONFLICT(message_id) DO UPDATE SET
       result_json = excluded.result_json,
       applied_note = excluded.applied_note,
       applied_category_id = excluded.applied_category_id,
       applied_label = excluded.applied_label,
       override_name = excluded.override_name,
       name_set = excluded.name_set,
       override_category_id = excluded.override_category_id,
       category_set = excluded.category_set,
       override_labels_json = excluded.override_labels_json,
       override_kind = excluded.override_kind,
       override_ignored = excluded.override_ignored,
       base_kind = excluded.base_kind,
       base_ignored_at = excluded.base_ignored_at,
       manual_edit_json = COALESCE(excluded.manual_edit_json, manual_edit_json),
       updated_at = excluded.updated_at`,
    messageId,
    nowIso(),
    plainId,
  )
  // One text holds the edit, or a plain text that stops booking would rebook a duplicate.
  await db.runAsync(
    'UPDATE sms_enrichments SET manual_edit_json = NULL WHERE message_id = ?',
    plainId,
  )
  return {
    edited: plain.override_kind != null,
    baseKind: plain.base_kind,
    appliedNote: plain.applied_note,
    appliedCategoryId: plain.applied_category_id,
    nameSet: Boolean(plain.name_set),
    categorySet: Boolean(plain.category_set),
    ...snapshotAccounts(plain.result_json),
  }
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
  // A reversal with no clear verb is money coming back. A null here would be stored as a debit.
  return {
    outcome: 'review',
    institution: parsed.institution,
    amountPaise: parsed.amountPaise,
    direction: parsed.direction ?? 'credit',
    accountLast4: parsed.accountLast4,
    counterpartyLast4: null,
    merchant: parsed.merchant,
    instrument: parsed.instrument ?? null,
    upiRef: parsed.upiRef,
    balanceAfterPaise: parsed.balanceAfterPaise,
    creditCard: parsed.creditCard,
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

/** A failed debit and its reversal often land the same day. Longer than the pair window. */
const REVERSAL_PHANTOM_WINDOW_MS = 24 * 60 * 60 * 1000

const FAILED_DEBIT_WORDS = /\b(?:debited|spent|withdrawn|paid|sent|deducted)\b/i

function firstRupeeAmount(body: string): number | null {
  // "hours 50" is not Rs 50: the currency mark starts a word.
  const match = /(?:\b(?:rs|inr)|₹)\.?\s*[:.]?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(body)
  return match?.[1] ? rupeeTextToPaise(match[1]) : null
}

/**
 * A credit reversal with no reference cannot be matched to a debit later.
 * Book it only when the text says the money was credited to a bank account.
 * A nearby failed or ignored debit of the same amount would make that income
 * phantom, so those stay in review.
 */
async function bookReversalCredit(
  db: SQLiteDatabase,
  message: IncomingSms,
  parsed: Extract<SmsParse, { outcome: 'reversal' }>,
  rules: readonly SmsRule[],
): Promise<'booked' | 'ignored' | null> {
  const movement = reversalAsRefund(parsed)
  if (!movement || (await nearbyFailedOrIgnoredDebit(db, message, movement.amountPaise)))
    return null
  const enrichment = (await textEnrichment(db, message.id, movement, message, rules))!
  if (enrichment.action === 'ignore') {
    await db.runAsync("UPDATE sms_events SET outcome='ignored' WHERE message_id=?", message.id)
    return 'ignored'
  }
  if (enrichment.action === 'review') {
    await db.runAsync("UPDATE sms_events SET outcome='review' WHERE message_id=?", message.id)
    await storeReview(db, message, asStoredReview(movement), enrichment)
    return 'booked'
  }
  const linkRows = await loadAccountLinkRows(db)
  const drafted = draftSms(movement, matchableIdentities(linkRows))
  if (drafted.action !== 'book') return null
  // Same text-side booking as any credit: the projection applies a manual or rule account.
  const book = await linkBookAccounts(withRule(drafted, enrichment), db)
  const baseAccountId = book[textAccountColumn(book.kind, movement.direction)]
  const categoryId = await enrichmentCategoryId(db, enrichment, book.kind)
  await ensureRuleLabel(db, enrichment.labelName)
  const id = await insertSms(
    db,
    message.id,
    message.receivedAt,
    message.body,
    book,
    enrichment,
    categoryId,
  )
  await attachRuleLabel(db, id, enrichment)
  await db.runAsync(
    'INSERT INTO sms_messages (message_id, transaction_id) VALUES (?, ?)',
    message.id,
    id,
  )
  await applyEnrichmentProjection(db, id, message.id, enrichment, { baseAccountId })
  return 'booked'
}

function reversalAsRefund(
  parsed: Extract<SmsParse, { outcome: 'reversal' }>,
): Extract<SmsParse, { outcome: 'movement' }> | null {
  if (parsed.direction !== 'credit' || parsed.creditCard || parsed.upiRef) return null
  if (!parsed.amountPaise || parsed.amountPaise > AMOUNT_CAP_PAISE) return null
  return {
    outcome: 'movement',
    direction: 'credit',
    eventType: 'refund',
    amountPaise: parsed.amountPaise,
    instrument: parsed.instrument ?? 'other',
    accountLast4: parsed.accountLast4,
    counterpartyLast4: null,
    balanceAfterPaise: parsed.balanceAfterPaise,
    upiRef: null,
    merchant: parsed.merchant,
    selfTransfer: false,
    cardPayment: false,
    creditCard: false,
    institution: parsed.institution,
  }
}

async function nearbyFailedOrIgnoredDebit(
  db: SQLiteDatabase,
  message: IncomingSms,
  amountPaise: number,
): Promise<boolean> {
  const since = message.receivedAt - REVERSAL_PHANTOM_WINDOW_MS
  const until = message.receivedAt + REVERSAL_PHANTOM_WINDOW_MS
  const events = await db.getAllAsync<{ body: string; parsed_json: string | null }>(
    `SELECT body, parsed_json FROM sms_events
     WHERE message_id <> ? AND received_at BETWEEN ? AND ? AND outcome = 'ignore'`,
    message.id,
    since,
    until,
  )
  for (const event of events) {
    let reason: string | null = null
    try {
      const parsed = JSON.parse(event.parsed_json ?? '{}') as { reason?: string }
      reason = parsed.reason ?? null
    } catch {
      reason = null
    }
    if (reason !== 'failed') continue
    if (!FAILED_DEBIT_WORDS.test(event.body)) continue
    if (firstRupeeAmount(event.body) === amountPaise) return true
  }
  // A debit a payee rule ignored has an event but no transactions row.
  const ruleIgnored = await db.getAllAsync<{
    sender: string
    body: string
    parsed_json: string | null
    parser_version: number | null
  }>(
    `SELECT sender, body, parsed_json, parser_version FROM sms_events
     WHERE message_id <> ? AND received_at BETWEEN ? AND ? AND outcome = 'ignored'`,
    message.id,
    since,
    until,
  )
  for (const event of ruleIgnored) {
    const parsed = readParsedEvent(
      event.parsed_json,
      event.sender,
      event.body,
      event.parser_version,
    )
    if (
      parsed.outcome === 'movement' &&
      parsed.direction === 'debit' &&
      parsed.amountPaise === amountPaise
    )
      return true
  }
  // Arrival time, not the row's own date, which can be backdated to the text's date.
  const ignored = await db.getFirstAsync<{ id: string }>(
    `SELECT t.id FROM sms_events e JOIN transactions t ON t.origin_ref = e.message_id
     WHERE e.received_at BETWEEN ? AND ?
       AND t.origin = 'sms' AND t.direction = 'debit' AND t.amount_paise = ? AND t.ignored_at IS NOT NULL
     UNION ALL
     SELECT t.id FROM transactions t LEFT JOIN sms_events e ON e.message_id = t.origin_ref
     WHERE e.message_id IS NULL AND t.received_at BETWEEN ? AND ?
       AND t.origin = 'sms' AND t.direction = 'debit' AND t.amount_paise = ? AND t.ignored_at IS NOT NULL
     LIMIT 1`,
    since,
    until,
    amountPaise,
    receivedIso(since),
    receivedIso(until),
    amountPaise,
  )
  return ignored != null
}

/**
 * A failed or rule-ignored debit that arrives after an unreferenced reversal credit
 * was booked makes that credit phantom income. Send it back to review, unless the
 * user already set its type.
 */
async function demotePhantomReversals(
  db: SQLiteDatabase,
  message: IncomingSms,
  amountPaise: number,
): Promise<boolean> {
  const rows = await db.getAllAsync<{ id: string; origin_ref: string }>(
    `SELECT t.id, t.origin_ref FROM transactions t
     JOIN sms_events e ON e.message_id = t.origin_ref
     WHERE t.origin = 'sms' AND e.outcome = 'reversal' AND e.message_id <> ?
       AND t.direction = 'credit' AND t.kind <> 'unknown' AND t.amount_paise = ?
       AND e.received_at BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM sms_reversal_links l WHERE l.event_id = e.message_id)
       AND NOT EXISTS (SELECT 1 FROM sms_enrichments s
                       WHERE s.message_id = e.message_id AND s.override_kind IS NOT NULL)`,
    message.id,
    amountPaise,
    message.receivedAt - REVERSAL_PHANTOM_WINDOW_MS,
    message.receivedAt + REVERSAL_PHANTOM_WINDOW_MS,
  )
  for (const row of rows) {
    await db.runAsync(
      `UPDATE transactions
       SET kind = 'unknown', category_id = NULL, confidence = 'low', confirmed_at = NULL,
           updated_at = ?
       WHERE id = ? AND origin = 'sms'`,
      nowIso(),
      row.id,
    )
    await db.runAsync("UPDATE sms_events SET outcome='review' WHERE message_id=?", row.origin_ref)
  }
  return rows.length > 0
}

/** Rewrite a stored event the parser now ignores. A text with no stored event stays unstored. */
async function refreshIgnoredEvent(
  db: SQLiteDatabase,
  messageId: string,
  parsed: SmsParse,
): Promise<void> {
  await db.runAsync(
    'UPDATE sms_events SET outcome = ?, parsed_json = ?, parser_version = ? WHERE message_id = ?',
    parsed.outcome,
    JSON.stringify(parsed),
    SMS_PARSER_VERSION,
    messageId,
  )
}

/** Drop a replayed text that no longer books, including one left from an older parse. */
function isBillNoticeText(message: IncomingSms, reason: string): boolean {
  if (reason !== 'card_bill' && reason !== 'upcoming') return false
  return parseBillNotice(message) != null
}

async function dropReplayedIgnore(db: SQLiteDatabase, messageId: string): Promise<void> {
  await db.runAsync('DELETE FROM sms_messages WHERE message_id = ?', messageId)
  await db.runAsync(
    `DELETE FROM transactions
     WHERE origin = 'sms' AND origin_ref = ? AND confirmed_at IS NULL
       AND id NOT IN (SELECT transaction_id FROM sms_messages)`,
    messageId,
  )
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
  if (!options.replay && (await seenSmsEvent(db, message))) return false
  const rules = options.rules ?? (await loadSmsRules(db))
  // Most inbox texts are not bank texts. Parsing is pure, so drop them before any query.
  const parsed = parseSms(message, {
    blockedSenderPrefixes: blockedSenderPrefixes(rulesEffectiveAt(rules, message.receivedAt)),
  })
  if (parsed.outcome === 'ignore') {
    if (!message.source) return false
    // A failed debit is kept so a later reversal is not booked as income. A card statement
    // or pre-debit notice is kept for what a recurring bill will cost. No other dropped
    // text (OTPs, balance notices, promos) is ever stored.
    if (parsed.reason === 'failed' || isBillNoticeText(message, parsed.reason))
      await saveSmsEvent(db, message, parsed)
    // A reload refreshes a stored text the parser now drops, and forgets its old entry.
    else if (options.replay) await refreshIgnoredEvent(db, message.id, parsed)
    if (options.replay) await dropReplayedIgnore(db, message.id)
    if (parsed.reason === 'failed' && FAILED_DEBIT_WORDS.test(message.body)) {
      const amountPaise = firstRupeeAmount(message.body)
      // A reload rebuilds every row, so a demotion there is not a booked text.
      if (amountPaise != null)
        return (await demotePhantomReversals(db, message, amountPaise)) && !options.replay
    }
    return false
  }
  // The person deleted what this text booked. A reload must not bring it back.
  if (await deletedSmsEvent(db, message.id)) return false
  const seen = await db.getFirstAsync<{ id: string }>(
    `SELECT message_id AS id FROM sms_messages WHERE message_id = ?
     UNION ALL SELECT id FROM transactions WHERE origin = 'sms' AND origin_ref = ? LIMIT 1`,
    message.id,
    message.id,
  )
  if (seen) return false
  await saveSmsEvent(db, message, parsed)
  const knownAccounts = await loadAccountLinkRows(db)
  const enrichment = (await textEnrichment(
    db,
    message.id,
    parsed,
    message,
    rules,
    ruleAccountRefs(knownAccounts),
  ))!
  // A referenced reversal voids its debit before any rule on the reversal text runs.
  // A rule may review or ignore that text, never keep the refunded debit booked.
  if (parsed.outcome === 'reversal' && parsed.upiRef && enrichment.action !== 'keep') {
    const matched = await reconcileSmsReversals(db)
    const linked = await db.getFirstAsync<{ event_id: string }>(
      'SELECT event_id FROM sms_reversal_links WHERE event_id = ?',
      message.id,
    )
    if (linked) return matched
  }
  if (enrichment.action === 'ignore') {
    await db.runAsync("UPDATE sms_events SET outcome='ignored' WHERE message_id=?", message.id)
    // A rule-ignored debit can arrive after the reversal that refunds it.
    if (parsed.outcome === 'movement' && parsed.direction === 'debit')
      return (await demotePhantomReversals(db, message, parsed.amountPaise)) && !options.replay
    return false
  }
  if (enrichment.action === 'review') {
    await db.runAsync("UPDATE sms_events SET outcome='review' WHERE message_id=?", message.id)
    return storeReview(db, message, asStoredReview(parsed), enrichment)
  }
  if (parsed.outcome === 'reversal') {
    const matched = await reconcileSmsReversals(db)
    const linked = await db.getFirstAsync<{ event_id: string }>(
      'SELECT event_id FROM sms_reversal_links WHERE event_id = ?',
      message.id,
    )
    if (linked) return matched
    // A reference can still meet its debit later. An unreferenced credit to a bank
    // account is booked through the same insert path as any other credit.
    const booked = await bookReversalCredit(db, message, parsed, rules)
    if (booked === 'booked') return true
    if (booked === 'ignored') return false
    await storeReview(db, message, asStoredReview(parsed), enrichment)
    return true
  }
  if (parsed.outcome === 'review') {
    return storeReview(db, message, asStoredReview(parsed), enrichment)
  }
  const open = await loadRecentSms(
    smsMatchSince(message.receivedAt),
    parsed.upiRef,
    parsed.amountPaise,
    db,
  )
  const linkRows = knownAccounts
  const decision = decideSmsCapture(message, matchableIdentities(linkRows), open)
  if (decision.type === 'skip') return false
  if (decision.type === 'review') return storeReview(db, message, decision.review, enrichment)
  if (decision.type === 'void') return false // Reversals are handled from durable events above.
  const shaped = decision.type === 'attach' ? null : withRule(decision.book, enrichment)
  // Book on the text's own accounts. The projection below applies a manual or rule
  // account to the text's side after any purpose change, so a swap cannot misplace it.
  const book = shaped ? await linkBookAccounts(shaped, db) : null
  const baseAccountId = book ? book[textAccountColumn(book.kind, parsed.direction)] : null
  const categoryId = book ? await enrichmentCategoryId(db, enrichment, book.kind) : null
  await ensureRuleLabel(db, enrichment.labelName)
  let id: string
  if (decision.type === 'attach') {
    id = decision.id
    await adoptWrittenDate(db, id, message)
    if (decision.balanceAfterPaise != null) {
      await db.runAsync(
        `UPDATE transactions SET balance_after_paise = COALESCE(balance_after_paise, ?), updated_at = ?
         WHERE id = ? AND origin = 'sms'`,
        decision.balanceAfterPaise,
        nowIso(),
        id,
      )
    } else await touchSms(db, id)
  } else if (decision.type === 'replace' && book) {
    id = decision.id
    await adoptWrittenDate(db, id, message)
    if (decision.promote) await promoteReferencedSms(db, id, message, parsed, book, rules)
    else await replaceSms(db, id, book, rules)
  } else if (decision.type === 'insert' && book) {
    id = await insertSms(
      db,
      decision.originRef,
      message.receivedAt,
      message.body,
      book,
      enrichment,
      categoryId,
    )
  } else throw new Error('Missing SMS book')
  await attachRuleLabel(db, id, enrichment)
  await db.runAsync(
    'INSERT INTO sms_messages (message_id, transaction_id) VALUES (?, ?)',
    message.id,
    id,
  )
  // An attached alert is a second leg. A promoted reference becomes the primary text;
  // promoteReferencedSms already kept the plain alert as the secondary leg.
  if (decision.type === 'attach') await recordSecondaryEnrichment(db, message.id, enrichment)
  else if (decision.type === 'replace' && !decision.promote) {
    // The other leg of a transfer joins as a secondary text. The first text stays
    // primary, so its manual or rule accounts go back on its own side of the new book.
    await recordSecondaryEnrichment(db, message.id, enrichment)
    const primaryId = await primaryMessageId(db, id)
    const primary =
      primaryId && primaryId !== message.id ? await storedText(db, primaryId, rules) : null
    if (primaryId && primary?.enrichment) {
      const primaryDirection = primary.parsed.outcome === 'ignore' ? null : primary.parsed.direction
      await applyEnrichmentProjection(db, id, primaryId, primary.enrichment, {
        baseAccountId: book![textAccountColumn(book!.kind, primaryDirection)],
      })
    } else await applyEnrichmentProjection(db, id, message.id, enrichment, { baseAccountId })
  } else if (decision.type !== 'replace')
    await applyEnrichmentProjection(db, id, message.id, enrichment, { baseAccountId })
  await reconcileSmsReversals(db)
  return true
}
