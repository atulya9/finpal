import { MERCHANT_CATALOG, type MerchantRecord } from './merchantCatalog'
import type { SmsEnrichmentFacts } from './smsRule'

const LEGAL_TOKENS = new Set([
  'PRIVATE',
  'PVT',
  'LTD',
  'LIMITED',
  'LLP',
  'INC',
  'CORP',
  'CO',
  'PLC',
])

export function merchantTokens(raw: string): string[] {
  return raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !LEGAL_TOKENS.has(token))
}

export function vpaHandle(raw: string): string | null {
  return /([A-Za-z0-9][A-Za-z0-9._-]*)@/.exec(raw)?.[1]?.toLowerCase() ?? null
}

function phraseIn(haystack: readonly string[], needle: readonly string[]): boolean {
  return (
    needle.length > 0 &&
    haystack.some((_, start) => needle.every((word, index) => haystack[start + index] === word))
  )
}

function handleMatches(handle: string, fragment: string): boolean {
  return (
    handle === fragment ||
    (fragment.length >= 4 &&
      ['.', '_', '-'].some((separator) => handle.startsWith(fragment + separator)))
  )
}

export type MerchantHit = { matched: boolean; length: number }
export function merchantHit(
  raw: string | null,
  fragments: readonly string[] | undefined,
): MerchantHit {
  if (!raw || !fragments?.length) return { matched: false, length: 0 }
  const tokens = merchantTokens(raw.replace(/@[A-Za-z0-9.-]+/g, ''))
  const handle = vpaHandle(raw)
  let length = 0
  for (const fragment of fragments) {
    const words = merchantTokens(fragment)
    if (phraseIn(tokens, words) || (handle && handleMatches(handle, words.join('').toLowerCase())))
      length = Math.max(length, words.join(' ').length)
  }
  return { matched: length > 0, length }
}

const LEGAL_TAILS = ['privatelimited', 'pvtltd', 'limited', 'ltd', 'llp']
/**
 * Card networks print about 15 characters of the payee, cutting words mid-way. Shorter
 * payees are usually complete names (`VIJETHA S` is a person, not a cut-off shop).
 */
const TRUNCATED_MAX = 16
const TRUNCATED_MIN = 11

/**
 * Card descriptors often carry the website form, e.g. `WWW.BIGBASKET.COM`. Only a real
 * web suffix is removed, never the start of `COMPANY` in a cut `NOIDA POWER COM`.
 */
function withoutWebForm(compact: string, raw: string): string {
  const web = /^\s*www\b|\.com\s*$/i.test(raw) || /^www/i.test(compact)
  return web
    ? compact.replace(/^www(?=[a-z0-9]{4})/, '').replace(/(?<=[a-z0-9]{4})com$/, '')
    : compact
}

/**
 * A cut-off card descriptor that ends inside a word of a longer alias (`GOOGLE INDIA DI`),
 * or an alias followed by the start of a legal suffix (`TITAN COMPANY L`). A payee that
 * stops on a word boundary (`NEW DELHI`, `SUPERMARKET`) is a complete name, not a cut.
 */
function truncatedMatch(
  descriptor: string,
  compactRaw: string,
  compact: string,
  words: readonly string[],
): boolean {
  if (
    descriptor.length < TRUNCATED_MIN ||
    descriptor.length > TRUNCATED_MAX ||
    compactRaw === compact
  )
    return false
  if (compact.startsWith(compactRaw)) {
    let boundary = 0
    for (const word of words) {
      const start = boundary
      if ((boundary += word.length) < compactRaw.length) continue
      // One letter of a new word (`RATNADEEP S`) is a person's initial unless the
      // payee runs to the cut length, as in `VIJETHA SUPER M`.
      return (
        boundary > compactRaw.length && (compactRaw.length - start > 1 || descriptor.length >= 14)
      )
    }
    return false
  }
  const tail = compactRaw.startsWith(compact) ? compactRaw.slice(compact.length) : null
  return (
    tail !== null &&
    LEGAL_TAILS.some((legal) => legal.length > tail.length && legal.startsWith(tail))
  )
}

export type MerchantIdentity = {
  id: string | null
  /** Exact opaque descriptors remain separate, including intermediary payments. */
  key: string | null
  name: string | null
  match: string | null
  reason: string
  record: MerchantRecord | null
}

const compiledCatalogues = new WeakMap<
  readonly MerchantRecord[],
  {
    record: MerchantRecord
    aliases: { value: string; mode?: string; words: string[]; key: string; compact: string }[]
  }[]
>()

function compiled(catalogue: readonly MerchantRecord[]) {
  let entries = compiledCatalogues.get(catalogue)
  if (!entries) {
    entries = catalogue.map((record) => ({
      record,
      aliases: record.aliases.map((alias) => {
        const words = merchantTokens(alias.value)
        return { ...alias, words, key: words.join(' '), compact: words.join('').toLowerCase() }
      }),
    }))
    compiledCatalogues.set(catalogue, entries)
  }
  return entries
}

/** Resolve only the extracted payee, never unrelated words in the SMS or its footer. */
export function resolveMerchant(
  raw: string | null,
  catalogue: readonly MerchantRecord[] = MERCHANT_CATALOG,
): MerchantIdentity {
  const words = merchantTokens(raw ?? '')
  const normalized = words.join(' ')
  const descriptor = (raw ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase()
  const unknown = {
    id: null,
    key: normalized ? `raw:${descriptor}` : null,
    name: null,
    match: null,
    reason: 'No known merchant alias',
    record: null,
  }
  if (!normalized) return unknown
  const handle = vpaHandle(raw ?? '')
  const compactRaw = withoutWebForm(words.join('').toLowerCase(), raw ?? '')
  type Hit = { record: MerchantRecord; alias: string; score: number }
  const found: Hit[] = [],
    whole: Hit[] = []
  for (const { record, aliases } of compiled(catalogue)) {
    let best: { alias: string; score: number } | null = null
    let bestWhole: { alias: string; score: number } | null = null
    for (const alias of aliases) {
      const { key, compact } = alias
      // Some banks remove all spaces from a legal payee. Accept the complete
      // alias plus a legal suffix, never an arbitrary substring of that name.
      const legalTail = compactRaw.startsWith(compact) ? compactRaw.slice(compact.length) : null
      const exact = handle
        ? handle === compact
        : normalized === key ||
          compactRaw === compact ||
          (compact.length >= 8 &&
            legalTail !== null &&
            /^(?:(?:private|pvt)(?:limited|ltd)?|limited|ltd|llp)$/.test(legalTail))
      const prefix =
        alias.mode === 'prefix' && key.length >= 8 && (handle ?? compactRaw).startsWith(compact)
      const contains =
        alias.mode === 'contains' && compact.length >= 8 && compactRaw.includes(compact)
      const phrase =
        (!alias.mode || alias.mode === 'words') && !handle && phraseIn(words, alias.words)
      const truncated =
        !alias.mode &&
        !handle &&
        !exact &&
        !phrase &&
        truncatedMatch(descriptor, compactRaw, compact, alias.words)
      const matched =
        alias.mode === 'exact'
          ? exact
          : alias.mode === 'prefix'
            ? prefix
            : alias.mode === 'contains'
              ? contains
              : handle
                ? handleMatches(handle, compact)
                : exact || phrase || truncated
      if (!matched) continue
      // A cut-off descriptor scores by what the bank printed, so two merchants
      // sharing that start tie and stay unknown rather than one being guessed.
      const score = exact ? key.length + 1000 : truncated ? compactRaw.length : key.length
      if (!best || score > best.score) best = { alias: alias.value, score }
      if (!truncated && (!bestWhole || score > bestWhole.score))
        bestWhole = { alias: alias.value, score }
    }
    if (best) found.push({ record, ...best })
    if (bestWhole) whole.push({ record, ...bestWhole })
  }
  // A cut-off reading never competes with a payee that names a merchant exactly (`BHARATPE`
  // is not a cut-off `BHARAT PETROLEUM`); it may still beat a shorter phrase inside it.
  const candidates = found.some((candidate) => candidate.score >= 1000) ? whole : found
  const merchants = candidates.filter((candidate) => candidate.record.role === 'merchant')
  // Razorpay, Cashfree and PayU name the rail. They lose when a shop or a group
  // is named beside them. Amazon Pay stays Amazon Pay: that alias contains Amazon.
  const mentioned = candidates.filter((candidate) => candidate.record.role !== 'intermediary')
  const narrowed = candidates.filter(
    (candidate) =>
      candidate.record.role !== 'intermediary' ||
      mentioned.every((other) =>
        phraseIn(
          candidate.alias.toLowerCase().split(/\s+/),
          other.alias.toLowerCase().split(/\s+/),
        ),
      ),
  )
  const pool = merchants.length ? merchants : narrowed.length ? narrowed : candidates
  pool.sort((a, b) => b.score - a.score)
  const winner = pool[0]
  if (!winner) return unknown
  if (
    pool.some(
      (candidate) => candidate.record.id !== winner.record.id && candidate.score === winner.score,
    )
  ) {
    return { ...unknown, reason: 'Several merchant identities match equally well' }
  }
  if (
    merchants.some(
      (candidate) =>
        candidate.record.id !== winner.record.id &&
        !merchantHit(winner.alias, [candidate.alias]).matched &&
        !merchantHit(candidate.alias, [winner.alias]).matched,
    )
  ) {
    return { ...unknown, reason: 'The payee names several different merchants' }
  }
  const record = winner.record
  return {
    id: record.id,
    key: record.role === 'merchant' ? record.id : unknown.key,
    name: record.name,
    match: winner.alias,
    reason: record.caution ?? `Matched merchant alias: ${winner.alias}`,
    record,
  }
}

/**
 * Key a preference is stored under. A named payee keeps its catalogue or `raw:`
 * key. A text with no payee falls back to bank, account and direction, so one
 * preference never reaches a different account or the opposite direction.
 */
export function merchantKeyForFacts(
  facts: Pick<SmsEnrichmentFacts, 'merchant' | 'family' | 'header' | 'accountLast4' | 'direction'>,
  catalogue: readonly MerchantRecord[] = MERCHANT_CATALOG,
): string | null {
  const key = resolveMerchant(facts.merchant, catalogue).key
  if (key) return key
  const bank = (facts.family?.trim() || facts.header?.trim() || '').toUpperCase()
  if (!bank || !facts.direction) return null
  return `unnamed:${bank}:${facts.accountLast4?.trim().slice(-4) || '-'}:${facts.direction}`
}
