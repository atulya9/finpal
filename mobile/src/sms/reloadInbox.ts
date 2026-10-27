import { requireOptionalNativeModule } from 'expo'
import type { IncomingSms } from './capture'
import { readSmsAccess, requestSmsAccess } from './permissions'
import {
  countSmsLedger,
  describeReloadTiming,
  markSmsReload,
  replaceSmsLedger,
  smsReloadInProgress,
  type SmsReloadCounts,
  type SmsReloadProgress,
  type SmsReloadSource,
  type SmsReloadTiming,
} from './reloadLedger'

type InboxNative = {
  countInbox?: () => Promise<number>
  readInboxPage?: (offset: number, limit: number) => Promise<unknown>
  readInboxAfter?: (date: number, id: string, limit: number) => Promise<unknown>
}

/** The native reader's own cap. Fewer, larger pages mean fewer bridge round trips. */
const PAGE = 200

function readBatch(value: unknown): IncomingSms[] {
  if (!Array.isArray(value)) return []
  const out: IncomingSms[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id : row.id != null ? String(row.id) : ''
    if (!id) continue
    const receivedAt = typeof row.receivedAt === 'number' ? row.receivedAt : Number(row.receivedAt)
    out.push({
      id,
      sender: typeof row.sender === 'string' ? row.sender : '',
      body: typeof row.body === 'string' ? row.body : '',
      receivedAt: Number.isFinite(receivedAt) ? receivedAt : 0,
      source: 'inbox',
    })
  }
  return out
}

async function storedMessages(): Promise<IncomingSms[]> {
  const { getDb } = await import('../db/client')
  const db = await getDb()
  const rows = await db.getAllAsync<{
    message_id: string
    sender: string
    body: string
    received_at: number
  }>(`SELECT message_id, sender, body, received_at FROM sms_events
      ORDER BY received_at ASC, message_id ASC`)
  return rows.map((row) => ({
    id: row.message_id,
    sender: row.sender,
    body: row.body,
    receivedAt: row.received_at,
    source: 'saved',
  }))
}

/** The source store survives inbox cleanup. One source SMS should be replayed once. */
export function mergeSmsSources(
  saved: readonly IncomingSms[],
  inbox: readonly IncomingSms[],
): IncomingSms[] {
  const messages = [...saved]
  const identities = new Set(saved.map((message) => message.id))
  const content = new Set(
    saved.map((message) =>
      JSON.stringify([
        message.sender.trim().toUpperCase(),
        message.body.trim(),
        message.receivedAt,
      ]),
    ),
  )
  for (const message of inbox) {
    const key = JSON.stringify([
      message.sender.trim().toUpperCase(),
      message.body.trim(),
      message.receivedAt,
    ])
    if (identities.has(message.id) || content.has(key)) continue
    messages.push(message)
    identities.add(message.id)
    content.add(key)
  }
  return messages
}

async function deviceInbox(
  native: InboxNative,
  onProgress: (progress: SmsReloadProgress) => void,
): Promise<{ messages: IncomingSms[]; skipped: number } | null> {
  if (
    typeof native.countInbox !== 'function' ||
    (typeof native.readInboxPage !== 'function' && typeof native.readInboxAfter !== 'function')
  )
    return null
  const total = await native.countInbox()
  onProgress({ phase: 'reading', done: 0, total })
  const messages: IncomingSms[] = []
  let cursorDate = 0
  let cursorId = '0'
  // Inbox rows passed so far. The native reader skips senders that can never book,
  // so a page can cover more rows than it returns.
  let done = 0
  for (let offset = 0; offset < total; offset += PAGE) {
    const page = native.readInboxAfter
      ? await native.readInboxAfter(cursorDate, cursorId, PAGE)
      : await native.readInboxPage!(offset, PAGE)
    messages.push(...readBatch(page))
    if (Array.isArray(page) && page.length) {
      const last = page[page.length - 1] as {
        cursorDate?: number
        cursorId?: string
        scanned?: number
      }
      cursorDate = last.cursorDate ?? cursorDate
      cursorId = last.cursorId ?? cursorId
      done += typeof last.scanned === 'number' ? last.scanned : page.length
    }
    if (native.readInboxAfter && (!Array.isArray(page) || page.length === 0)) break
    onProgress({ phase: 'reading', done: Math.min(total, done), total })
  }
  // The last page cannot report rows native skipped after its last kept text, and
  // an all-skipped tail returns nothing. Reading ran to the end, so every row passed.
  done = Math.max(done, total)
  onProgress({ phase: 'reading', done: total, total })
  // Texts native left behind still count as read; the summary reports them as skipped.
  return { messages, skipped: Math.max(0, done - messages.length) }
}

export type SmsReloadOutcome = {
  source: SmsReloadSource
  counts: SmsReloadCounts
  /** Time spent in each phase, for the summary. Absent when another reload was running. */
  timing?: SmsReloadTiming
}

/**
 * Read the phone inbox again and book it with the current parser.
 * Texts already added from SMS are replaced. Typed entries stay.
 * Saved source events survive inbox cleanup and are included in every rebuild.
 * Without inbox access, reprocess only the texts already saved.
 */
export async function reloadSmsInbox(
  onProgress: (progress: SmsReloadProgress) => void,
): Promise<SmsReloadOutcome> {
  if (smsReloadInProgress()) {
    return { source: 'saved', counts: await countSmsLedger(0) }
  }
  markSmsReload(true)
  try {
    let access = await readSmsAccess()
    if (access.platform === 'android' && !access.read) access = await requestSmsAccess()
    const timing: SmsReloadTiming = { readingMs: 0, bookingMs: 0, linkingMs: 0 }
    let phaseStarted = Date.now()
    const native = requireOptionalNativeModule<InboxNative>('FinpalSms')
    const inbox =
      native && access.platform === 'android' && access.read
        ? await deviceInbox(native, onProgress)
        : null
    const saved = await storedMessages()
    const source: SmsReloadSource = inbox ? (saved.length ? 'combined' : 'inbox') : 'saved'
    const messages = inbox ? mergeSmsSources(saved, inbox.messages) : saved
    const read = messages.length + (inbox?.skipped ?? 0)
    timing.readingMs = Date.now() - phaseStarted
    phaseStarted = Date.now()
    let phase = 'booking' as 'booking' | 'linking'
    await replaceSmsLedger(messages, (progress) => {
      const next = progress.phase === 'linking' ? 'linking' : 'booking'
      if (next !== phase) {
        timing.bookingMs += Date.now() - phaseStarted
        phaseStarted = Date.now()
        phase = next
      }
      onProgress({ phase: next, done: progress.done, total: progress.total })
    })
    if (phase === 'linking') timing.linkingMs += Date.now() - phaseStarted
    else timing.bookingMs += Date.now() - phaseStarted
    console.info(`[finpal] SMS reload of ${read} texts: ${describeReloadTiming(timing)}`, timing)
    return { source, counts: await countSmsLedger(read), timing }
  } finally {
    markSmsReload(false)
  }
}
