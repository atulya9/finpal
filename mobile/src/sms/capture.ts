import type { AccountIconKey, TxInstrument, TxKind } from '../db/types'
import {
  draftSms,
  mergeTransfer,
  reversalMatches,
  type SavedAccountRef,
  type SmsBook,
} from './draft'
import { SMS_UNREFERENCED_PAIR_WINDOW_MS } from './matchWindow'
import { parseSms, type SmsMovement, type SmsReview } from './parseSms'
import { parseLinkedSms } from './smsText'

/** One bank text from Android SMS or an iPhone Shortcut, retained with its ledger row. */
export type IncomingSms = {
  id: string
  sender: string
  body: string
  /** Inbox or Shortcut timestamp, epoch milliseconds. */
  receivedAt: number
  source?: 'live' | 'inbox' | 'saved' | 'shortcut'
  /** Immutable extraction retained with the source event. */
  parsed?: SmsMovement
}

/** A recent SMS row, plus its original bank texts rather than ledger directions. */
export type OpenSms = {
  id: string
  originRef: string | null
  kind: TxKind
  direction: 'debit' | 'credit'
  amountPaise: number
  accountLast4: string | null
  institution: AccountIconKey | null
  counterpartyLast4: string | null
  counterpartyInstitution?: AccountIconKey | null
  upiRef: string | null
  instrument: TxInstrument | null
  ignored: boolean
  /** Missing means the row is already booked. A review is stored with this false. */
  confirmed?: boolean
  receivedAt?: number
  smsBody?: string | null
  messages?: readonly IncomingSms[]
}

export type SmsDecision =
  | { type: 'skip' }
  | { type: 'void'; ids: string[] }
  | { type: 'insert'; originRef: string; book: SmsBook }
  | { type: 'replace'; id: string; book: SmsBook }
  | { type: 'attach'; id: string }
  | { type: 'review'; review: SmsReview }

type Leg = { movement: SmsMovement; receivedAt: number | undefined }

function originalLegs(row: OpenSms): Leg[] {
  // Rows from before message IDs were stored can still recover the real direction
  // and full masks from their retained bank text. Do not infer a transfer's first
  // SMS direction from its canonical debit direction.
  const messages: { sender: string; body: string; receivedAt?: number; parsed?: SmsMovement }[] = [...(row.messages ?? [])]
  for (const text of parseLinkedSms(row.smsBody ?? '')) {
    if (!messages.some((message) => message.sender.trim() === text.sender &&
        message.body.trim().slice(0, 4000) === text.body)) {
      messages.push({ ...text, receivedAt: row.receivedAt })
    }
  }
  const legs: Leg[] = []
  for (const message of messages) {
    const parsed = 'parsed' in message && message.parsed ? { outcome: 'movement' as const, ...message.parsed } : parseSms(message)
    if (parsed.outcome === 'movement') {
      legs.push({ movement: parsed, receivedAt: message.receivedAt })
    }
  }
  if (legs.length === 0 && row.kind !== 'transfer') {
    legs.push({
      receivedAt: row.receivedAt,
      movement: {
        direction: row.direction,
        amountPaise: row.amountPaise,
        instrument: row.instrument ?? 'other',
        accountLast4: row.accountLast4,
        counterpartyLast4: row.counterpartyLast4,
        balanceAfterPaise: null,
        upiRef: row.upiRef,
        merchant: null,
        selfTransfer: false,
        cardPayment: false,
        creditCard: false,
        institution: row.institution,
      },
    })
  }
  return legs
}

function fits(value: string | null, expected: string | null): boolean {
  return !value || !expected || value === expected ||
    value.endsWith(expected) || expected.endsWith(value)
}

/** A credit must name the destination bank; a debit must name the source bank. */
function agreesWithTransfer(parsed: SmsMovement, row: OpenSms, legs: readonly Leg[]): boolean {
  if (parsed.amountPaise !== row.amountPaise) return false
  const debitBank = row.institution ??
    legs.find((leg) => leg.movement.direction === 'debit')?.movement.institution
  const creditBank = row.counterpartyInstitution ??
    legs.find((leg) => leg.movement.direction === 'credit')?.movement.institution
  const ownEnd = parsed.direction === 'debit' ? row.accountLast4 : row.counterpartyLast4
  const otherEnd = parsed.direction === 'debit' ? row.counterpartyLast4 : row.accountLast4
  const ownBank = parsed.direction === 'debit' ? debitBank : creditBank
  if (ownBank && parsed.institution && ownBank !== parsed.institution) return false
  return fits(parsed.accountLast4, ownEnd) && fits(parsed.counterpartyLast4, otherEnd)
}

function closeInTime(left: number | undefined, right: number): boolean {
  return Boolean(left && Number.isFinite(left) && Number.isFinite(right) && right > 0 &&
    Math.abs(left - right) <= SMS_UNREFERENCED_PAIR_WINDOW_MS)
}

/** Pair an unmatched opposite bank leg once, preserving the identity of every SMS. */
export function decideSmsCapture(
  message: IncomingSms,
  accounts: readonly SavedAccountRef[],
  open: readonly OpenSms[],
): SmsDecision {
  if (!message.id) return { type: 'skip' }
  if (open.some((row) => row.originRef === message.id || row.messages?.some((sms) => sms.id === message.id))) {
    return { type: 'skip' }
  }

  const parsed = parseSms(message)
  if (parsed.outcome === 'ignore') return { type: 'skip' }
  if (parsed.outcome === 'review') return { type: 'review', review: parsed }
  if (parsed.outcome === 'reversal') {
    const ids = open.filter((row) => !row.ignored && reversalMatches(row, parsed)).map((row) => row.id)
    return ids.length > 0 ? { type: 'void', ids } : { type: 'skip' }
  }

  const candidates: { row: OpenSms; book: SmsBook }[] = []
  for (const row of open) {
    if (row.ignored || row.confirmed === false || row.amountPaise !== parsed.amountPaise) continue
    if (row.upiRef && parsed.upiRef && row.upiRef !== parsed.upiRef) continue
    const legs = originalLegs(row)
    if (row.kind === 'transfer' && !agreesWithTransfer(parsed, row, legs)) continue
    const sharedReference = Boolean(parsed.upiRef && parsed.upiRef === row.upiRef)
    // A reference identifies repeat alerts. Without one, a row that already has
    // this direction belongs to a different transfer, even if amount/endings match.
    const hasDirection = legs.some((leg) => leg.movement.direction === parsed.direction)
    if (hasDirection && (!sharedReference || row.kind === 'transfer')) continue
    for (const leg of legs) {
      if (!sharedReference && !closeInTime(leg.receivedAt, message.receivedAt)) continue
      if (!sharedReference && parsed.instrument !== 'other' && leg.movement.instrument !== 'other' &&
          parsed.instrument !== leg.movement.instrument) continue
      const book = mergeTransfer(parsed, leg.movement, accounts)
      if (!book) continue
      candidates.push({ row, book })
      break
    }
  }
  // Multiple unreferenced candidates cannot establish which payment this is.
  const referenced = candidates.filter(({ row }) => parsed.upiRef && parsed.upiRef === row.upiRef)
  const matches = referenced.length ? referenced : candidates
  if (matches.length === 1) {
    const match = matches[0]!
    return { type: 'replace', id: match.row.id, book: match.book }
  }

  if (parsed.upiRef) {
    const sameRef = open.find((row) => row.confirmed !== false && row.upiRef === parsed.upiRef)
    if (sameRef && !sameRef.ignored && sameRef.kind === 'transfer' &&
        agreesWithTransfer(parsed, sameRef, originalLegs(sameRef))) {
      return { type: 'attach', id: sameRef.id }
    }
    if (sameRef) return { type: 'skip' }
  }

  const drafted = draftSms(parsed, accounts)
  if (drafted.action !== 'book' || drafted.amountPaise <= 0) return { type: 'skip' }
  return { type: 'insert', originRef: message.id, book: drafted }
}
