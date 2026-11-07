import { requireOptionalNativeModule } from 'expo'
import { trackDbWork } from '../db/client'
import { dismissLivePreview, notifyLiveBooking } from '../notifications/liveHook'
import { applyIncomingSms } from './applySms'
import type { IncomingSms } from './capture'
import { readSmsAccess } from './permissions'
import { smsReloadInProgress } from './reloadLedger'
import { normalizeShortcutDelivery } from './shortcut'

type SmsSubscription = { remove: () => void }

type FinpalSmsNative = {
  peekPending: () => Promise<unknown>
  ack: (ids: string[]) => Promise<void>
  clearPending: () => Promise<void>
  addListener: (event: 'onSms', listener: () => void) => SmsSubscription
}

const native = requireOptionalNativeModule<FinpalSmsNative>('FinpalSms')

let chain: Promise<void> = Promise.resolve()
let pump: (() => void) | null = null

export function smsListenerInstalled(): boolean {
  return native != null
}

export function registerSmsPump(fn: () => void): () => void {
  pump = fn
  return () => {
    if (pump === fn) pump = null
  }
}

export function pumpSmsCapture(): void {
  pump?.()
}

export function subscribeSms(listener: () => void): SmsSubscription | null {
  return native?.addListener('onSms', listener) ?? null
}

function readBatch(value: unknown): IncomingSms[] {
  if (!Array.isArray(value)) return []
  const out: IncomingSms[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (typeof row.id !== 'string' || row.id.length === 0) continue
    const receivedAt = typeof row.receivedAt === 'number' ? row.receivedAt : Number(row.receivedAt)
    const message: IncomingSms = {
      id: row.id,
      sender: typeof row.sender === 'string' ? row.sender : '',
      body: typeof row.body === 'string' ? row.body : '',
      receivedAt: Number.isFinite(receivedAt) ? receivedAt : 0,
      source: row.source === 'shortcut' ? 'shortcut' : 'live',
    }
    if (message.source === 'shortcut') {
      const normalized = normalizeShortcutDelivery(message)
      if (normalized) out.push(normalized)
      continue
    }
    out.push(message)
  }
  return out
}

async function drainOnce(onChange: () => void): Promise<boolean> {
  if (!native) return false
  const batch = readBatch(await native.peekPending())
  const done: string[] = []
  let changed = false
  for (const message of batch) {
    try {
      const booked = await applyIncomingSms(message)
      changed = booked || changed
      done.push(message.id)
      // Manual entries never come through here. Reloads are not source `live`.
      if (message.source === 'live') {
        if (booked) await notifyLiveBooking(message.id)
        else await dismissLivePreview(message.id)
      }
    } catch {
      break
    }
  }
  if (done.length > 0) await native.ack(done)
  if (changed) onChange()
  return batch.length > 0 && done.length === batch.length
}

function enqueue(task: () => Promise<void>): Promise<void> {
  const run = chain.then(task, task)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/**
 * Book queued texts. Android drops the queue when SMS access is off.
 * iPhone has no inbox permission, so Shortcut texts are still booked.
 */
export function drainIfAllowed(onChange: () => void): Promise<void> {
  return enqueue(() =>
    trackDbWork(async () => {
      if (!native) return
      const access = await readSmsAccess()
      // Android turns capture off by dropping the queue. iPhone has no inbox
      // permission; a Shortcut text stays until it is booked.
      if (access.platform === 'android') {
        if (smsReloadInProgress()) return
        if (!access.receive) {
          await native.clearPending()
          return
        }
      }
      while (!smsReloadInProgress() && (await drainOnce(onChange))) {
        /* All pages must be acknowledged before draining the next. */
      }
    }),
  )
}
