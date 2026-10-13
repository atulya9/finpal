import type { IncomingSms } from './capture'
import { readSmsAccess, requestSmsAccess } from './permissions'
import {
  countSmsLedger,
  markSmsReload,
  replaceSmsLedger,
  smsReloadInProgress,
  type SmsReloadCounts,
  type SmsReloadProgress,
  type SmsReloadSource,
} from './reloadLedger'

type InboxNative = {
  countInbox?: () => Promise<number>
  readInboxPage?: (offset: number, limit: number) => Promise<unknown>
}

const PAGE = 40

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
  }>(
    `SELECT message_id, sender, body, received_at
     FROM sms_messages
     ORDER BY received_at ASC, message_id ASC`,
  )
  return rows.map((row) => ({
    id: row.message_id,
    sender: row.sender,
    body: row.body,
    receivedAt: row.received_at,
  }))
}

async function deviceInbox(
  native: InboxNative,
  onProgress: (progress: SmsReloadProgress) => void,
): Promise<IncomingSms[] | null> {
  if (typeof native.countInbox !== 'function' || typeof native.readInboxPage !== 'function') return null
  const total = await native.countInbox()
  onProgress({ phase: 'reading', done: 0, total })
  const messages: IncomingSms[] = []
  for (let offset = 0; offset < total; offset += PAGE) {
    messages.push(...readBatch(await native.readInboxPage(offset, PAGE)))
    onProgress({ phase: 'reading', done: Math.min(total, offset + PAGE), total })
  }
  return messages
}

export type SmsReloadOutcome = {
  source: SmsReloadSource
  counts: SmsReloadCounts
}

/**
 * Read the phone inbox again and book it with the current parser.
 * Texts already added from SMS are replaced. Typed entries stay.
 * An older install that cannot read the inbox reprocesses texts already saved.
 */
export async function reloadSmsInbox(
  onProgress: (progress: SmsReloadProgress) => void,
): Promise<SmsReloadOutcome> {
  if (smsReloadInProgress()) {
    return { source: 'saved', counts: await countSmsLedger(0) }
  }
  markSmsReload(true)
  try {
    const access = await readSmsAccess()
    if (access.platform === 'android' && !access.read) await requestSmsAccess()
    const native = (await import('expo')).requireOptionalNativeModule<InboxNative>('FinpalSms')
    const inbox = native ? await deviceInbox(native, onProgress) : null
    const source: SmsReloadSource = inbox ? 'inbox' : 'saved'
    const messages = inbox ?? (await storedMessages())
    await replaceSmsLedger(messages, (progress) => {
      onProgress({ phase: 'booking', done: progress.done, total: progress.total })
    })
    return { source, counts: await countSmsLedger(messages.length) }
  } finally {
    markSmsReload(false)
  }
}
