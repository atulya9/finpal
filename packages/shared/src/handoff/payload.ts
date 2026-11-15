import { isTaxYear, taxYearOfLocalDay } from '../taxYear'
import { HandoffError } from './errors'
import type {
  HandoffConcept,
  HandoffInclude,
  HandoffMonthlySpend,
  HandoffPayload,
  HandoffProfile,
  HandoffTransaction,
  HandoffV1,
} from './types'

/** Payload version this build writes and the newest it reads. */
export const HANDOFF_PAYLOAD_VERSION = 1

/**
 * Size limits for untrusted payloads. A full year of one person's ledger is a few thousand
 * rows; these leave ample headroom while keeping a hostile file cheap to reject.
 */
export const HANDOFF_LIMITS = {
  concepts: 100,
  transactions: 50_000,
  monthlySpend: 24,
  labelsPerTransaction: 20,
  /** ₹1,000 crore per amount; sums of 50,000 of these stay far inside Number.MAX_SAFE_INTEGER. */
  maxPaise: 1_000 * 10_000_000 * 100,
  idLength: 64,
  nameLength: 80,
  noteLength: 500,
  versionLength: 32,
} as const

const AGE_BANDS = ['under60', '60to80', 'over80'] as const
const PARENTS_AGE_BANDS = ['none', 'under60', 'over60'] as const
const REGIME_INTENTS = ['new', 'old', 'undecided'] as const
const INCLUDES = ['totals', 'transactions'] as const
const DIRECTIONS = ['debit', 'credit'] as const
const KINDS = ['spend', 'income', 'transfer'] as const
const CONCEPT_ID = /^[a-z0-9][a-z0-9.-]*$/
const LOCAL_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/

function fail(path: string, why: string): never {
  throw new HandoffError('invalid-payload', `${path}: ${why}`)
}

function tooLarge(path: string): never {
  throw new HandoffError('too-large', `${path}: too many items`)
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    fail(path, 'not an object')
  return value as Record<string, unknown>
}

function list(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value)) fail(path, 'not a list')
  if (value.length > max) tooLarge(path)
  return value
}

function text(value: unknown, path: string, max: number): string {
  if (typeof value !== 'string') fail(path, 'not a string')
  if (value.length > max) fail(path, 'too long')
  return value
}

function optionalText(value: unknown, path: string, max: number): string | undefined {
  if (value === undefined) return undefined
  const result = text(value, path, max).trim()
  return result === '' ? undefined : result
}

function paise(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > HANDOFF_LIMITS.maxPaise
  ) {
    fail(path, 'not a valid amount')
  }
  return value
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    fail(path, 'unexpected value')
  }
  return value as T
}

function bool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'not true or false')
  return value
}

function id(value: unknown, path: string): string {
  const result = text(value, path, HANDOFF_LIMITS.idLength)
  if (result === '') fail(path, 'empty id')
  return result
}

function isoTimestamp(value: unknown, path: string): string {
  const result = text(value, path, 64)
  if (Number.isNaN(Date.parse(result))) fail(path, 'not a date')
  return result
}

function parseProfile(value: unknown): HandoffProfile {
  const p = record(value, 'profile')
  if (p.metro !== null && typeof p.metro !== 'boolean')
    fail('profile.metro', 'not true, false or null')
  return {
    ageBand: oneOf(p.ageBand, AGE_BANDS, 'profile.ageBand'),
    parentsAgeBand: oneOf(p.parentsAgeBand, PARENTS_AGE_BANDS, 'profile.parentsAgeBand'),
    metro: p.metro,
    regimeIntent: oneOf(p.regimeIntent, REGIME_INTENTS, 'profile.regimeIntent'),
  }
}

function parseConcept(value: unknown, path: string): HandoffConcept {
  const c = record(value, path)
  const conceptId = text(c.id, `${path}.id`, HANDOFF_LIMITS.idLength)
  if (!CONCEPT_ID.test(conceptId)) fail(`${path}.id`, 'not a concept id')
  const totalPaise = paise(c.totalPaise, `${path}.totalPaise`)
  const manualPaise = paise(c.manualPaise, `${path}.manualPaise`)
  if (manualPaise > totalPaise) fail(path, 'manual amount is more than the total')
  const transactionCount = c.transactionCount
  if (
    typeof transactionCount !== 'number' ||
    !Number.isSafeInteger(transactionCount) ||
    transactionCount < 0 ||
    transactionCount > HANDOFF_LIMITS.transactions
  ) {
    fail(`${path}.transactionCount`, 'not a valid count')
  }
  const transactionIds = list(
    c.transactionIds,
    `${path}.transactionIds`,
    HANDOFF_LIMITS.transactions,
  ).map((t, i) => id(t, `${path}.transactionIds[${i}]`))
  const concept: HandoffConcept = {
    id: conceptId,
    mapped: bool(c.mapped, `${path}.mapped`),
    totalPaise,
    manualPaise,
    transactionCount,
    transactionIds,
  }
  const manualNote = optionalText(c.manualNote, `${path}.manualNote`, HANDOFF_LIMITS.noteLength)
  if (manualNote !== undefined) concept.manualNote = manualNote
  return concept
}

function parseTransaction(value: unknown, path: string): HandoffTransaction {
  const t = record(value, path)
  const date = text(t.date, `${path}.date`, 10)
  if (taxYearOfLocalDay(date) === null) fail(`${path}.date`, 'not a YYYY-MM-DD day')
  const row: HandoffTransaction = {
    id: id(t.id, `${path}.id`),
    date,
    amountPaise: paise(t.amountPaise, `${path}.amountPaise`),
    direction: oneOf(t.direction, DIRECTIONS, `${path}.direction`),
    kind: oneOf(t.kind, KINDS, `${path}.kind`),
  }
  const merchant = optionalText(t.merchant, `${path}.merchant`, HANDOFF_LIMITS.nameLength)
  if (merchant !== undefined) row.merchant = merchant
  const category = optionalText(t.category, `${path}.category`, HANDOFF_LIMITS.nameLength)
  if (category !== undefined) row.category = category
  const account = optionalText(t.account, `${path}.account`, HANDOFF_LIMITS.nameLength)
  if (account !== undefined) row.account = account
  if (t.labels !== undefined) {
    const labels = list(t.labels, `${path}.labels`, HANDOFF_LIMITS.labelsPerTransaction).map(
      (l, i) => text(l, `${path}.labels[${i}]`, HANDOFF_LIMITS.nameLength),
    )
    if (labels.length > 0) row.labels = labels
  }
  return row
}

function parseMonthlySpend(value: unknown, path: string): HandoffMonthlySpend {
  const m = record(value, path)
  const month = text(m.month, `${path}.month`, 7)
  if (!LOCAL_MONTH.test(month)) fail(`${path}.month`, 'not a YYYY-MM month')
  return { month, spendPaise: paise(m.spendPaise, `${path}.spendPaise`) }
}

function parseV1(p: Record<string, unknown>): HandoffV1 {
  const app = record(p.app, 'app')
  const schemaVersion = app.schemaVersion
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isSafeInteger(schemaVersion) ||
    schemaVersion < 0
  ) {
    fail('app.schemaVersion', 'not a valid version')
  }
  if (!isTaxYear(p.taxYear)) fail('taxYear', 'not a tax year')
  const include: HandoffInclude = oneOf(p.include, INCLUDES, 'include')

  const concepts = list(p.concepts, 'concepts', HANDOFF_LIMITS.concepts).map((c, i) =>
    parseConcept(c, `concepts[${i}]`),
  )
  const transactions = list(p.transactions, 'transactions', HANDOFF_LIMITS.transactions).map(
    (t, i) => parseTransaction(t, `transactions[${i}]`),
  )

  const conceptIds = new Set<string>()
  for (const c of concepts) {
    if (conceptIds.has(c.id)) fail('concepts', `duplicate concept ${c.id}`)
    conceptIds.add(c.id)
  }
  const rowIds = new Set<string>()
  for (const t of transactions) {
    if (rowIds.has(t.id)) fail('transactions', 'duplicate transaction id')
    rowIds.add(t.id)
  }
  if (include === 'totals') {
    if (transactions.length > 0) fail('transactions', 'totals-only file carries transactions')
    if (concepts.some((c) => c.transactionIds.length > 0)) {
      fail('concepts', 'totals-only file carries transaction ids')
    }
  } else {
    const referenced = new Set<string>()
    for (const c of concepts) {
      if (c.transactionIds.length !== c.transactionCount) {
        fail(`concept ${c.id}`, 'transaction count does not match its ids')
      }
      if (new Set(c.transactionIds).size !== c.transactionIds.length) {
        fail(`concept ${c.id}`, 'duplicate transaction id')
      }
      for (const t of c.transactionIds) {
        if (!rowIds.has(t)) fail(`concept ${c.id}`, 'references a missing transaction')
        referenced.add(t)
      }
    }
    if (referenced.size !== rowIds.size) fail('transactions', 'carries rows no concept references')
  }

  const payload: HandoffV1 = {
    v: 1,
    createdAt: isoTimestamp(p.createdAt, 'createdAt'),
    app: {
      version: text(app.version, 'app.version', HANDOFF_LIMITS.versionLength),
      schemaVersion,
    },
    taxYear: p.taxYear,
    include,
    profile: parseProfile(p.profile),
    concepts,
    transactions,
  }
  if (p.monthlySpend !== undefined) {
    if (include === 'totals') fail('monthlySpend', 'totals-only file carries monthly spend')
    const months = list(p.monthlySpend, 'monthlySpend', HANDOFF_LIMITS.monthlySpend).map((m, i) =>
      parseMonthlySpend(m, `monthlySpend[${i}]`),
    )
    if (new Set(months.map((m) => m.month)).size !== months.length) {
      fail('monthlySpend', 'duplicate month')
    }
    payload.monthlySpend = months
  }
  return payload
}

/**
 * Validates an untrusted, already-decrypted payload and returns a fresh copy with only
 * known fields. Throws `HandoffError`: `newer-version` for a `v` above this build's,
 * `invalid-payload` for anything malformed, `too-large` for lists over the limits.
 *
 * Older versions are upgraded here: add a `case` per old `v` that maps it to the current
 * shape, and keep a frozen fixture of it in the tests.
 */
export function parseHandoffPayload(input: unknown): HandoffPayload {
  const p = record(input, 'payload')
  const v = p.v
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) fail('v', 'not a version')
  if (v > HANDOFF_PAYLOAD_VERSION) {
    throw new HandoffError(
      'newer-version',
      `payload v${v}; this build reads up to v${HANDOFF_PAYLOAD_VERSION}`,
    )
  }
  switch (v) {
    case 1:
      return parseV1(p)
    default:
      return fail('v', 'unknown version')
  }
}

export type BuildHandoffInput = Omit<HandoffV1, 'v'>

/**
 * Builds a v1 payload and checks it with the same parser the website uses, so the app
 * can never write a file the website rejects.
 */
export function buildHandoffPayload(input: BuildHandoffInput): HandoffPayload {
  return parseHandoffPayload({ v: HANDOFF_PAYLOAD_VERSION, ...input })
}

const UPI_ID = /[\w.-]+@[a-z][\w.-]*/gi
const LONG_NUMBER = /(?:[\dXx*•]\s?){6,}/g

/**
 * Display text safe to send: drops UPI ids (name@bank) and runs of six or more digits or
 * masked digits (account numbers, card numbers, references), then tidies spaces. Returns
 * undefined when nothing useful is left.
 */
export function sanitizeHandoffText(
  value: string | null | undefined,
  max: number = HANDOFF_LIMITS.nameLength,
): string | undefined {
  if (!value) return undefined
  const cleaned = value
    .replace(UPI_ID, ' ')
    .replace(LONG_NUMBER, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s·,:;/-]+|[\s·,:;/-]+$/g, '')
    .trim()
    .slice(0, max)
    .trim()
  return cleaned === '' ? undefined : cleaned
}
