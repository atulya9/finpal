import type { AccountIconKey, TxInstrument, TxKind } from '../db/types'
import {
  draftSms,
  fullerLast4,
  mergeTransfer,
  reversalMatches,
  type SavedAccountRef,
  type SmsBook,
} from './draft'
import { SMS_UNREFERENCED_PAIR_WINDOW_MS } from './matchWindow'
import { parseSms, type SmsMovement, type SmsParse, type SmsReview } from './parseSms'

export const SMS_SOURCES = ['live', 'inbox', 'saved', 'shortcut'] as const
export type SmsSource = (typeof SMS_SOURCES)[number]

/** One bank text from Android SMS, an iPhone Shortcut, or a paste. */
export type IncomingSms = {
  id: string
  sender: string
  body: string
  /** Inbox or Shortcut timestamp, epoch milliseconds. */
  receivedAt: number
  /** Absent values stay out of cross-source matching. Saving an event requires one. */
  source?: SmsSource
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
  messages?: readonly IncomingSms[]
}

export type SmsDecision =
  | { type: 'skip' }
  | { type: 'void'; ids: string[] }
  | { type: 'insert'; originRef: string; book: SmsBook }
  | { type: 'replace'; id: string; book: SmsBook; promote?: boolean }
  | { type: 'attach'; id: string; balanceAfterPaise?: number | null }
  | { type: 'review'; review: SmsReview }

type Leg = { movement: SmsMovement; receivedAt: number | undefined }

function originalLegs(row: OpenSms): Leg[] {
  // A transfer's first direction comes from its linked texts, not the canonical debit.
  const legs: Leg[] = []
  for (const message of row.messages ?? []) {
    const parsed = message.parsed
      ? { outcome: 'movement' as const, ...message.parsed }
      : parseSms(message)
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

/**
 * A payment's plain and referenced alerts are one leg. Combine them before
 * pairing, so the transfer keeps the fuller account tail, the real rail, the
 * reference, and the balance whichever text arrived first.
 */
function combineLegs(legs: readonly Leg[]): Leg | null {
  if (legs.length === 0) return null
  if (legs.length === 1) return legs[0]!
  const ordered = [...legs].sort(
    (left, right) => Number(Boolean(right.movement.upiRef)) - Number(Boolean(left.movement.upiRef)),
  )
  const base = ordered[0]!.movement
  const pick = <T>(read: (movement: SmsMovement) => T | null | undefined): T | null => {
    for (const leg of ordered) {
      const value = read(leg.movement)
      if (value != null) return value
    }
    return null
  }
  const stamps = legs
    .map((leg) => leg.receivedAt)
    .filter((stamp): stamp is number => typeof stamp === 'number' && stamp > 0)
  return {
    receivedAt: stamps.length ? Math.max(...stamps) : ordered[0]!.receivedAt,
    movement: {
      ...base,
      accountLast4: ordered.reduce<string | null>(
        (best, leg) => fullerLast4(best, leg.movement.accountLast4),
        null,
      ),
      counterpartyLast4: ordered.reduce<string | null>(
        (best, leg) => fullerLast4(best, leg.movement.counterpartyLast4),
        null,
      ),
      instrument:
        ordered.find((leg) => leg.movement.instrument !== 'other')?.movement.instrument ??
        base.instrument,
      upiRef: pick((movement) => movement.upiRef),
      balanceAfterPaise: pick((movement) => movement.balanceAfterPaise),
      merchant: pick((movement) => movement.merchant),
      institution: pick((movement) => movement.institution),
    },
  }
}

function fits(value: string | null, expected: string | null): boolean {
  return (
    !value ||
    !expected ||
    value === expected ||
    value.endsWith(expected) ||
    expected.endsWith(value)
  )
}

/** A credit must name the destination bank; a debit must name the source bank. */
function agreesWithTransfer(parsed: SmsMovement, row: OpenSms, legs: readonly Leg[]): boolean {
  if (parsed.amountPaise !== row.amountPaise) return false
  const debitBank =
    row.institution ?? legs.find((leg) => leg.movement.direction === 'debit')?.movement.institution
  const creditBank =
    row.counterpartyInstitution ??
    legs.find((leg) => leg.movement.direction === 'credit')?.movement.institution
  const ownEnd = parsed.direction === 'debit' ? row.accountLast4 : row.counterpartyLast4
  const otherEnd = parsed.direction === 'debit' ? row.counterpartyLast4 : row.accountLast4
  const ownBank = parsed.direction === 'debit' ? debitBank : creditBank
  if (ownBank && parsed.institution && ownBank !== parsed.institution) return false
  return fits(parsed.accountLast4, ownEnd) && fits(parsed.counterpartyLast4, otherEnd)
}

function closeInTime(left: number | undefined, right: number): boolean {
  return Boolean(
    left &&
    Number.isFinite(left) &&
    Number.isFinite(right) &&
    right > 0 &&
    Math.abs(left - right) <= SMS_UNREFERENCED_PAIR_WINDOW_MS,
  )
}

/** XXXXX54321 and XX4321 name one account. A missing side never matches. */
function sameAccountTail(left: string | null, right: string | null): boolean {
  if (!left || !right) return false
  return left === right || left.endsWith(right) || right.endsWith(left)
}

function sameRail(left: TxInstrument, right: TxInstrument): boolean {
  return left === 'other' || right === 'other' || left === right
}

function sameInstitution(left: SmsMovement, right: SmsMovement): boolean {
  return (
    (!left.institution || !right.institution || left.institution === right.institution) &&
    left.creditCard === right.creditCard &&
    sameRail(left.instrument, right.instrument)
  )
}

/**
 * The plain half of a duplicate alert names no payee of its own and no second
 * account. A merchant equal to the referenced text is still the same payment.
 * Anything else (a transfer, a card bill, another shop) must fall through.
 */
function barePlain(plain: SmsMovement, referenced: SmsMovement): boolean {
  if (!sameInstitution(plain, referenced)) return false
  if (plain.counterpartyLast4 || plain.selfTransfer || plain.cardPayment) return false
  if (plain.merchant && plain.merchant !== referenced.merchant) return false
  return true
}

/** A transfer stores the source account's balance. A credit alert is the other one. */
function alertBalance(parsed: SmsMovement, row: OpenSms): number | null {
  if (parsed.balanceAfterPaise == null) return null
  if (row.kind !== 'transfer') return parsed.balanceAfterPaise
  if (parsed.direction !== 'debit' || !sameAccountTail(parsed.accountLast4, row.accountLast4))
    return null
  return parsed.balanceAfterPaise
}

/**
 * One payment often arrives twice: a payee text with a reference, then a plain
 * "has been debited/credited" text. Those are the same direction, so they are
 * not the two legs of a transfer. The plain text joins the one referenced row
 * that shares the amount and account tail and does not already have a plain
 * alert. The nearest row wins when two payments could take it.
 */
function duplicateAlertDecision(
  parsed: Extract<SmsParse, { outcome: 'movement' }>,
  message: IncomingSms,
  accounts: readonly SavedAccountRef[],
  open: readonly OpenSms[],
): SmsDecision | null {
  if (!parsed.accountLast4) return null
  // Another row already holds this reference (say the credit leg of a transfer).
  // Promoting it onto a plain row would put one upi_ref on two rows.
  const referenceHeld = Boolean(
    parsed.upiRef && open.some((other) => other.upiRef === parsed.upiRef),
  )
  const choices: { distance: number; at: number; decision: SmsDecision }[] = []
  for (const row of open) {
    if (row.ignored || row.confirmed === false || row.amountPaise !== parsed.amountPaise) continue
    const legs = originalLegs(row).filter((leg) => leg.movement.direction === parsed.direction)
    if (legs.length === 0) continue
    if (
      legs.some(
        (leg) =>
          (leg.movement.accountLast4 &&
            !sameAccountTail(leg.movement.accountLast4, parsed.accountLast4)) ||
          !sameInstitution(parsed, leg.movement),
      )
    ) {
      continue
    }
    if (!legs.some((leg) => sameAccountTail(leg.movement.accountLast4, parsed.accountLast4)))
      continue
    if (parsed.upiRef && row.upiRef) continue
    const plain = legs.filter((leg) => !leg.movement.upiRef)
    const referenced = legs.filter((leg) => leg.movement.upiRef)
    const rowReferenced = Boolean(row.upiRef) || referenced.length > 0
    const stamps = legs
      .map((leg) => leg.receivedAt)
      .filter((stamp): stamp is number => typeof stamp === 'number' && stamp > 0)
    if (!stamps.some((stamp) => closeInTime(stamp, message.receivedAt))) continue
    const distance = Math.min(...stamps.map((stamp) => Math.abs(stamp - message.receivedAt)))
    const at = row.receivedAt ?? Math.max(...stamps)
    if (!parsed.upiRef) {
      const referencedLeg = referenced[0]?.movement
      if (!rowReferenced || plain.length > 0 || !referencedLeg || !barePlain(parsed, referencedLeg))
        continue
      choices.push({
        distance,
        at,
        decision: { type: 'attach', id: row.id, balanceAfterPaise: alertBalance(parsed, row) },
      })
      continue
    }
    if (referenceHeld || rowReferenced || plain.length !== 1) continue
    // A transfer row made from one plain alert (the user set its type) still takes
    // its referenced alert. A transfer with a second leg, or naming another account, does not.
    if (
      row.kind === 'transfer' &&
      (originalLegs(row).length !== 1 ||
        (parsed.counterpartyLast4 != null &&
          row.counterpartyLast4 != null &&
          !sameAccountTail(parsed.counterpartyLast4, row.counterpartyLast4)))
    )
      continue
    const plainLeg = plain[0]!
    if (!barePlain(plainLeg.movement, parsed)) continue
    const drafted = draftSms(parsed, accounts)
    if (drafted.action !== 'book') continue
    // A transfer from a credit text puts that account on the destination side.
    const creditTransfer = drafted.kind === 'transfer' && parsed.direction === 'credit'
    const plainOwn = plainLeg.movement.accountLast4
    const plainOther = plainLeg.movement.counterpartyLast4
    choices.push({
      distance,
      at,
      decision: {
        type: 'replace',
        id: row.id,
        promote: true,
        book: {
          ...drafted,
          // A transfer row holds the source balance. A credit's balance is the destination's.
          balanceAfterPaise:
            drafted.kind === 'transfer' && parsed.direction === 'credit'
              ? null
              : (drafted.balanceAfterPaise ?? plainLeg.movement.balanceAfterPaise),
          accountLast4: fullerLast4(drafted.accountLast4, creditTransfer ? plainOther : plainOwn),
          counterpartyLast4: fullerLast4(
            drafted.counterpartyLast4,
            creditTransfer ? plainOwn : plainOther,
          ),
        },
      },
    })
  }
  if (choices.length === 0) return null
  choices.sort((left, right) => left.distance - right.distance || right.at - left.at)
  return choices[0]!.decision
}

/** Pair an unmatched opposite bank leg once, preserving the identity of every SMS. */
export function decideSmsCapture(
  message: IncomingSms,
  accounts: readonly SavedAccountRef[],
  open: readonly OpenSms[],
): SmsDecision {
  if (!message.id) return { type: 'skip' }
  if (
    open.some(
      (row) => row.originRef === message.id || row.messages?.some((sms) => sms.id === message.id),
    )
  ) {
    return { type: 'skip' }
  }

  const parsed = parseSms(message)
  if (parsed.outcome === 'ignore') return { type: 'skip' }
  if (parsed.outcome === 'review') return { type: 'review', review: parsed }
  if (parsed.outcome === 'reversal') {
    const ids = open
      .filter((row) => !row.ignored && reversalMatches(row, parsed))
      .map((row) => row.id)
    return ids.length > 0 ? { type: 'void', ids } : { type: 'skip' }
  }

  const duplicate = duplicateAlertDecision(parsed, message, accounts, open)
  if (duplicate) return duplicate

  const candidates: { row: OpenSms; book: SmsBook }[] = []
  for (const row of open) {
    if (row.ignored || row.confirmed === false || row.amountPaise !== parsed.amountPaise) continue
    if (row.upiRef && parsed.upiRef && row.upiRef !== parsed.upiRef) continue
    const legs = originalLegs(row)
    if (row.kind === 'transfer' && !agreesWithTransfer(parsed, row, legs)) continue
    const sharedReference = Boolean(parsed.upiRef && parsed.upiRef === row.upiRef)
    // A reference identifies repeat alerts. Without one, a row that already has
    // this direction belongs to a different transfer, even if amount/endings match.
    // A plain duplicate of a referenced payment is paired above, not here.
    const hasDirection = legs.some((leg) => leg.movement.direction === parsed.direction)
    if (hasDirection && (!sharedReference || row.kind === 'transfer')) continue
    const opposite: Leg[] = legs.filter((leg) => leg.movement.direction !== parsed.direction)
    const combined: Leg | null = opposite.length > 1 ? combineLegs(opposite) : null
    // Two same-direction alerts of one payment pair as one leg; single legs are the fallback.
    const tries: Leg[] = combined ? [combined, ...legs] : legs
    for (const leg of tries) {
      if (
        !sharedReference &&
        !(leg === combined ? opposite : [leg]).some((item: Leg) =>
          closeInTime(item.receivedAt, message.receivedAt),
        )
      )
        continue
      if (
        !sharedReference &&
        parsed.instrument !== 'other' &&
        leg.movement.instrument !== 'other' &&
        parsed.instrument !== leg.movement.instrument
      )
        continue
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
    if (
      sameRef &&
      !sameRef.ignored &&
      sameRef.kind === 'transfer' &&
      agreesWithTransfer(parsed, sameRef, originalLegs(sameRef))
    ) {
      return { type: 'attach', id: sameRef.id }
    }
    if (sameRef) return { type: 'skip' }
  }

  const drafted = draftSms(parsed, accounts)
  if (drafted.action !== 'book' || drafted.amountPaise <= 0) return { type: 'skip' }
  return { type: 'insert', originRef: message.id, book: drafted }
}
