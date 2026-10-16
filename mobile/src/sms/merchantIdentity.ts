import { MERCHANT_CATALOG, type MerchantRecord } from './merchantCatalog'

const LEGAL_TOKENS = new Set(['PRIVATE', 'PVT', 'LTD', 'LIMITED', 'LLP', 'INC', 'CORP', 'CO', 'PLC'])

export function merchantTokens(raw: string): string[] {
  return raw.normalize('NFKC').toUpperCase().replace(/&/g, ' AND ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter(token => token.length > 0 && !LEGAL_TOKENS.has(token))
}

export function vpaHandle(raw: string): string | null {
  return /([A-Za-z0-9][A-Za-z0-9._-]*)@/.exec(raw)?.[1]?.toLowerCase() ?? null
}

function phraseIn(haystack: readonly string[], needle: readonly string[]): boolean {
  return needle.length > 0 && haystack.some((_, start) => needle.every((word, index) => haystack[start + index] === word))
}

function handleMatches(handle: string, fragment: string): boolean {
  return handle === fragment || fragment.length >= 4 && ['.', '_', '-'].some(separator => handle.startsWith(fragment + separator))
}

export type MerchantHit = { matched: boolean; length: number }
export function merchantHit(raw: string | null, fragments: readonly string[] | undefined): MerchantHit {
  if (!raw || !fragments?.length) return { matched: false, length: 0 }
  const tokens = merchantTokens(raw.replace(/@[A-Za-z0-9.-]+/g, ''))
  const handle = vpaHandle(raw)
  let length = 0
  for (const fragment of fragments) {
    const words = merchantTokens(fragment)
    if (phraseIn(tokens, words) || handle && handleMatches(handle, words.join('').toLowerCase())) length = Math.max(length, words.join(' ').length)
  }
  return { matched: length > 0, length }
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

const compiledCatalogues = new WeakMap<readonly MerchantRecord[], {
  record: MerchantRecord; aliases: { value: string; mode?: string; words: string[]; key: string; compact: string }[];
}[]>()

function compiled(catalogue: readonly MerchantRecord[]) {
  let entries = compiledCatalogues.get(catalogue)
  if (!entries) {
    entries = catalogue.map(record => ({ record, aliases: record.aliases.map(alias => {
      const words = merchantTokens(alias.value)
      return { ...alias, words, key: words.join(' '), compact: words.join('').toLowerCase() }
    }) }))
    compiledCatalogues.set(catalogue, entries)
  }
  return entries
}

/** Resolve only the extracted payee, never unrelated words in the SMS or its footer. */
export function resolveMerchant(raw: string | null, catalogue: readonly MerchantRecord[] = MERCHANT_CATALOG): MerchantIdentity {
  const words = merchantTokens(raw ?? '')
  const normalized = words.join(' ')
  const descriptor = (raw ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase()
  const unknown = { id: null, key: normalized ? `raw:${descriptor}` : null, name: null, match: null, reason: 'No known merchant alias', record: null }
  if (!normalized) return unknown
  const handle = vpaHandle(raw ?? '')
  const compactRaw = words.join('').toLowerCase()
  const candidates: { record: MerchantRecord; alias: string; score: number }[] = []
  for (const { record, aliases } of compiled(catalogue)) {
    let best: { alias: string; score: number } | null = null
    for (const alias of aliases) {
      const { key, compact } = alias
      // Some banks remove all spaces from a legal payee. Accept the complete
      // alias plus a legal suffix, never an arbitrary substring of that name.
      const legalTail = compactRaw.startsWith(compact) ? compactRaw.slice(compact.length) : null
      const exact = handle ? handle === compact : normalized === key || compactRaw === compact
        || compact.length >= 8 && legalTail !== null && /^(?:(?:private|pvt)(?:limited|ltd)?|limited|ltd|llp)$/.test(legalTail)
      const prefix = alias.mode === 'prefix' && key.length >= 8 && (handle ?? compactRaw).startsWith(compact)
      const matched = alias.mode === 'exact' ? exact : alias.mode === 'prefix' ? prefix
        : handle ? handleMatches(handle, compact) : exact || phraseIn(words, alias.words)
      if (!matched) continue
      const score = key.length + (exact ? 1000 : 0)
      if (!best || score > best.score) best = { alias: alias.value, score }
    }
    if (best) candidates.push({ record, ...best })
  }
  const merchants = candidates.filter(candidate => candidate.record.role === 'merchant')
  const pool = merchants.length ? merchants : candidates
  pool.sort((a, b) => b.score - a.score)
  const winner = pool[0]
  if (!winner) return unknown
  if (pool.some(candidate => candidate.record.id !== winner.record.id && candidate.score === winner.score)) {
    return { ...unknown, reason: 'Several merchant identities match equally well' }
  }
  if (merchants.some(candidate => candidate.record.id !== winner.record.id
    && !merchantHit(winner.alias, [candidate.alias]).matched
    && !merchantHit(candidate.alias, [winner.alias]).matched)) {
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
