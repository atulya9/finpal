import { getDb, trackDbWork } from '../db/client'
import { applyManualEdits } from '../db/manualEdits'
import { applySmsInTransaction } from './applySms'
import { loadSmsRules } from '../db/smsRules'
import { syncQueries } from '../db/syncQueries'
import { dropUnusedAccounts, prepareSmsAccounts } from './prepareAccounts'
import type { SQLiteDatabase } from 'expo-sqlite'
import type { IncomingSms } from './capture'

export type SmsReloadProgress = {
  /**
   * `reading` is the phone inbox. `booking` is the parser writing entries.
   * `linking` reads the texts again after booking saved new accounts.
   */
  phase?: 'reading' | 'booking' | 'linking'
  done: number
  total: number
}

export type SmsReloadSource = 'inbox' | 'saved' | 'combined'

export type SmsReloadTiming = {
  readingMs: number
  bookingMs: number
  /** Second and later reads, after booking saved new accounts. */
  linkingMs: number
}

export type SmsReloadCounts = {
  messages: number
  /** Texts stored with an entry. A paired transfer can keep two texts on one entry. */
  kept: number
  skipped: number
  spend: number
  income: number
  transfer: number
  review: number
  ignored: number
}

let reloading = false

export function smsReloadInProgress(): boolean {
  return reloading
}

export function markSmsReload(active: boolean): void {
  reloading = active
}

const listeners = new Set<() => void>()

/** Activity refreshes when a reload books or replaces texts. */
export function subscribeLedgerRefresh(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyLedgerRefresh(): void {
  for (const listener of listeners) listener()
}

async function clearSmsTransactions(txn: SQLiteDatabase): Promise<void> {
  await txn.runAsync(
    `DELETE FROM transaction_labels
     WHERE transaction_id IN (SELECT id FROM transactions WHERE origin = 'sms')`,
  )
  await txn.runAsync(
    `DELETE FROM sms_messages
     WHERE transaction_id IN (SELECT id FROM transactions WHERE origin = 'sms')`,
  )
  await txn.runAsync(`DELETE FROM transactions WHERE origin = 'sms'`)
}

/** Accounts only grow during a replay, so this settles; the cap guards a bug. */
const MAX_REPLAY_PASSES = 4

/** How often a replay reports progress and yields to the UI. */
const PROGRESS_EVERY_MS = 100

/** What a replay can match a text against. Names and timestamps do not change matching. */
async function accountsSignature(txn: SQLiteDatabase): Promise<string> {
  const rows = await txn.getAllAsync(
    `SELECT id, type, last4, icon_key, archived_at, merged_into_id FROM accounts ORDER BY id`,
  )
  return JSON.stringify(rows)
}

/** Replace SMS-booked rows by reading these texts again, oldest first. */
export function replaceSmsLedger(
  messages: readonly IncomingSms[],
  onProgress: (progress: SmsReloadProgress) => void,
): Promise<number> {
  return trackDbWork(() => rebuildSmsLedger(messages, onProgress))
}

async function rebuildSmsLedger(
  messages: readonly IncomingSms[],
  onProgress: (progress: SmsReloadProgress) => void,
): Promise<number> {
  const ordered = messages
    .slice()
    .sort((a, b) => a.receivedAt - b.receivedAt || a.id.localeCompare(b.id))
  const db = await getDb()
  let booked = 0
  await db.withExclusiveTransactionAsync(async (connection) => {
    // This transaction is the only writer, so repeated reads can come from memory.
    const sync = syncQueries(connection, { cacheReads: true })
    const txn = sync.db
    try {
      const rules = await loadSmsRules(txn)
      const prepared = await prepareSmsAccounts(ordered, rules, txn)
      // Booking a text can still save an account that an earlier text names as its
      // other end. Read the texts again until the accounts settle, so the next
      // rebuild, which starts with those accounts, books the same entries.
      let before = await accountsSignature(txn)
      for (let pass = 0; pass < MAX_REPLAY_PASSES; pass++) {
        await clearSmsTransactions(txn)
        booked = 0
        const phase = pass === 0 ? 'booking' : 'linking'
        onProgress({ phase, done: 0, total: ordered.length })
        let shownAt = Date.now()
        for (let index = 0; index < ordered.length; index++) {
          const message = ordered[index]
          if (message && (await applySmsInTransaction(message, txn, { replay: true, rules })))
            booked += 1
          // Sync queries never give the JS thread back; let the screen draw progress.
          if (Date.now() - shownAt >= PROGRESS_EVERY_MS) {
            onProgress({ phase, done: index + 1, total: ordered.length })
            await new Promise<void>((resolve) => setTimeout(resolve, 0))
            shownAt = Date.now()
          }
        }
        onProgress({ phase, done: ordered.length, total: ordered.length })
        // An account saved up front that nothing booked against was never needed.
        // Dropping it changes the accounts, so the texts are read again without it.
        if (pass === 0) await dropUnusedAccounts(prepared, txn)
        const after = await accountsSignature(txn)
        if (after === before) break
        before = after
      }
      await applyManualEdits(txn)
    } finally {
      sync.close()
    }
  })
  notifyLedgerRefresh()
  return booked
}

function asCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0
}

/** What the last reload left in the ledger. `messages` is how many texts were read. */
export async function countSmsLedger(messages: number): Promise<SmsReloadCounts> {
  const db = await getDb()
  const row = await db.getFirstAsync<{
    spend: number | null
    income: number | null
    transfer: number | null
    review: number | null
    ignored: number | null
  }>(
    `SELECT
       SUM(CASE WHEN kind = 'spend' AND confirmed_at IS NOT NULL AND ignored_at IS NULL THEN 1 ELSE 0 END) AS spend,
       SUM(CASE WHEN kind = 'income' AND confirmed_at IS NOT NULL AND ignored_at IS NULL THEN 1 ELSE 0 END) AS income,
       SUM(CASE WHEN kind = 'transfer' AND confirmed_at IS NOT NULL AND ignored_at IS NULL THEN 1 ELSE 0 END) AS transfer,
       SUM(CASE WHEN confirmed_at IS NULL AND ignored_at IS NULL THEN 1 ELSE 0 END) AS review,
       SUM(CASE WHEN ignored_at IS NOT NULL THEN 1 ELSE 0 END) AS ignored
     FROM transactions
     WHERE origin = 'sms'`,
  )
  const keptRow = await db.getFirstAsync<{ n: number | null }>(
    'SELECT COUNT(*) AS n FROM sms_messages',
  )
  const kept = asCount(keptRow?.n)
  const read = asCount(messages)
  return {
    messages: read,
    kept,
    skipped: Math.max(0, read - kept),
    spend: asCount(row?.spend),
    income: asCount(row?.income),
    transfer: asCount(row?.transfer),
    review: asCount(row?.review),
    ignored: asCount(row?.ignored),
  }
}

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  if (seconds < 1) return 'under 1 s'
  if (seconds < 60) return `${seconds} s`
  const rest = seconds % 60
  return rest ? `${Math.floor(seconds / 60)} min ${rest} s` : `${seconds / 60} min`
}

/** One line on how long a reload took, so slow phones can be measured. */
export function describeReloadTiming(timing: SmsReloadTiming): string {
  const total = timing.readingMs + timing.bookingMs + timing.linkingMs
  const parts = [
    `${formatDuration(timing.readingMs)} reading`,
    `${formatDuration(timing.bookingMs)} adding entries`,
    timing.linkingMs > 0 ? `${formatDuration(timing.linkingMs)} linking accounts` : '',
  ].filter(Boolean)
  return `Took ${formatDuration(total)}: ${joinAnd(parts)}.`
}

function formatCount(value: number): string {
  return value.toLocaleString('en-IN')
}

function phrase(count: number, singular: string, plural: string): string {
  return `${formatCount(count)} ${count === 1 ? singular : plural}`
}

function joinAnd(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}

/** Sentences for the Customize result. Counts come from `countSmsLedger`. */
export function describeSmsReload(source: SmsReloadSource, counts: SmsReloadCounts): string[] {
  if (counts.messages === 0) {
    return [
      source === 'inbox'
        ? 'No messages were found on this phone.'
        : 'No saved bank texts to read. Allow SMS access in Privacy, then try again.',
    ]
  }
  const lines = [
    source === 'combined'
      ? `Read ${phrase(counts.messages, 'text', 'texts')} from this phone and Finpal's saved messages.`
      : source === 'inbox'
        ? `Read ${phrase(counts.messages, 'message', 'messages')} on this phone.`
        : `Read ${phrase(counts.messages, 'text', 'texts')} already saved in Finpal. This install could not open the phone inbox.`,
  ]
  const kinds = [
    counts.spend ? phrase(counts.spend, 'spend', 'spends') : '',
    counts.income ? phrase(counts.income, 'income entry', 'income entries') : '',
    counts.transfer ? phrase(counts.transfer, 'transfer', 'transfers') : '',
    counts.review ? phrase(counts.review, 'review', 'reviews') : '',
  ].filter(Boolean)
  lines.push(
    kinds.length === 0
      ? 'None of them became an entry.'
      : `Activity now has ${joinAnd(kinds)} from these texts.`,
  )
  if (counts.review > 0) {
    lines.push(
      'Reviews stay in the list and do not count as spend or income until you confirm them.',
    )
  }
  if (counts.ignored > 0) {
    lines.push(
      `${phrase(counts.ignored, 'reversal was', 'reversals were')} marked ignored and left out of spend.`,
    )
  }
  if (counts.skipped > 0) {
    lines.push(
      `${phrase(counts.skipped, 'message was', 'messages were')} skipped. Codes, offers, wallet alerts, and summaries are not added.`,
    )
  }
  lines.push('Entries you typed and your edits were kept.')
  return lines
}
