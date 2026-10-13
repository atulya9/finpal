import type { SenderClass } from './sender'
import { senderMatchesPrefix } from './sender'
import { SHIPPED_MERCHANT_RULES } from './merchantDictionary'
import type { SmsEnrichment, SmsEnrichmentFacts, SmsRule, SmsRuleWhen } from './smsRule'

export type { SmsEnrichment, SmsEnrichmentFacts, SmsRule, SmsRuleThen, SmsRuleWhen } from './smsRule'

const LEGAL_TOKENS = new Set(['PRIVATE', 'PVT', 'LTD', 'LIMITED', 'LLP', 'INC', 'CORP', 'CO', 'PLC'])

const KEEP: SmsEnrichment = {
  action: 'keep',
  displayMerchant: null,
  categoryName: null,
  labelName: null,
  accountId: null,
  ruleId: null,
}

/** Uppercase words with legal suffixes removed, for dictionary matching. */
export function merchantTokens(raw: string): string[] {
  return raw
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !LEGAL_TOKENS.has(token))
}

/** The local part of a VPA. `swiggy@ybl` is `swiggy`. */
export function vpaHandle(raw: string): string | null {
  const match = /([A-Za-z0-9][A-Za-z0-9._-]*)@/.exec(raw)
  if (!match?.[1]) return null
  return match[1].toLowerCase()
}

function phraseIn(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false
  for (let start = 0; start <= haystack.length - needle.length; start++) {
    if (needle.every((word, index) => haystack[start + index] === word)) return true
  }
  return false
}

function handleMatches(handle: string, fragment: string): boolean {
  if (handle === fragment) return true
  // `ola.stores` matches `ola`. `olacabs` does not, so short names stay exact.
  return fragment.length >= 4 && (handle.startsWith(`${fragment}.`) || handle.startsWith(`${fragment}_`) || handle.startsWith(`${fragment}-`))
}

export type MerchantHit = { matched: boolean; length: number }

/** Longest matching fragment. Length breaks ties between shipped rules. */
export function merchantHit(raw: string | null, fragments: readonly string[] | undefined): MerchantHit {
  if (!raw || !fragments || fragments.length === 0) return { matched: false, length: 0 }
  const tokens = merchantTokens(raw)
  const handle = vpaHandle(raw)
  let length = 0
  for (const fragment of fragments) {
    const words = merchantTokens(fragment)
    const key = words.join(' ')
    if (!key) continue
    const nameMatched = phraseIn(tokens, words)
    const handleMatched = Boolean(handle && handleMatches(handle, key.toLowerCase().replace(/\s+/g, '')))
    if (nameMatched || handleMatched) length = Math.max(length, key.length)
  }
  return { matched: length > 0, length }
}

function specificity(when: SmsRuleWhen): number {
  let count = 0
  if (when.senderPrefixes && when.senderPrefixes.length > 0) count += 1
  if (when.merchantContains && when.merchantContains.length > 0) count += 1
  if (when.merchantIs?.trim()) count += 1
  if (when.accountLast4) count += 1
  if (when.direction) count += 1
  if (when.instrument) count += 1
  if (when.amountMinPaise != null) count += 1
  if (when.amountMaxPaise != null) count += 1
  if (when.amountLessThanPaise != null) count += 1
  if (when.amountGreaterThanPaise != null) count += 1
  if (when.amountIsPaise != null) count += 1
  if (when.bodyContains && when.bodyContains.trim()) count += 1
  if (when.bodyIs?.trim()) count += 1
  return count
}

function senderHit(facts: SmsEnrichmentFacts, prefixes: readonly string[] | undefined): boolean {
  if (!prefixes || prefixes.length === 0) return true
  const sender: SenderClass = {
    trust: 'bank',
    iconKey: null,
    header: facts.header,
    family: facts.family,
  }
  return prefixes.some((prefix) => senderMatchesPrefix(sender, prefix))
}

function ruleMatches(rule: SmsRule, facts: SmsEnrichmentFacts): MerchantHit | null {
  if (specificity(rule.when) === 0) return null
  const when = rule.when
  if (!senderHit(facts, when.senderPrefixes)) return null
  const merchant = merchantHit(facts.merchant, when.merchantContains)
  if (when.merchantContains && when.merchantContains.length > 0 && !merchant.matched) return null
  if (when.merchantIs?.trim()) {
    const wanted = merchantTokens(when.merchantIs).join(' ')
    const got = merchantTokens(facts.merchant ?? '').join(' ')
    if (!wanted || got !== wanted) return null
  }
  if (when.accountLast4) {
    const wanted = when.accountLast4.replace(/\D/g, '')
    const got = facts.accountLast4?.replace(/\D/g, '') ?? ''
    if (!wanted || got !== wanted) return null
  }
  if (when.direction && facts.direction !== when.direction) return null
  if (when.instrument && facts.instrument !== when.instrument) return null
  if (
    when.amountMinPaise != null ||
    when.amountMaxPaise != null ||
    when.amountLessThanPaise != null ||
    when.amountGreaterThanPaise != null ||
    when.amountIsPaise != null
  ) {
    if (facts.amountPaise == null) return null
    if (when.amountMinPaise != null && facts.amountPaise < when.amountMinPaise) return null
    if (when.amountMaxPaise != null && facts.amountPaise > when.amountMaxPaise) return null
    if (when.amountLessThanPaise != null && facts.amountPaise >= when.amountLessThanPaise) return null
    if (when.amountGreaterThanPaise != null && facts.amountPaise <= when.amountGreaterThanPaise) return null
    if (when.amountIsPaise != null && facts.amountPaise !== when.amountIsPaise) return null
  }
  if (when.bodyContains && when.bodyContains.trim()) {
    if (!facts.body.toLowerCase().includes(when.bodyContains.trim().toLowerCase())) return null
  }
  if (when.bodyIs?.trim()) {
    if (facts.body.trim().toLowerCase() !== when.bodyIs.trim().toLowerCase()) return null
  }
  return merchant
}

function fromThen(rule: SmsRule): SmsEnrichment {
  const then = rule.then
  if (then.action === 'ignore') {
    return { ...KEEP, action: 'ignore', ruleId: rule.id }
  }
  if (then.action === 'review') {
    return { ...KEEP, action: 'review', ruleId: rule.id }
  }
  if (then.action === 'transfer') {
    return { ...KEEP, action: 'transfer', ruleId: rule.id }
  }
  return {
    action: 'keep',
    displayMerchant: then.merchant?.trim() || null,
    categoryName: then.category?.trim() || null,
    labelName: then.label?.trim() || null,
    accountId: then.accountId?.trim() || null,
    ruleId: rule.id,
  }
}

/**
 * User rules win in the order the user arranged them.
 * Shipped rules then prefer more conditions, and a longer merchant fragment.
 * The raw merchant is not rewritten here.
 */
export function enrichSms(
  facts: SmsEnrichmentFacts,
  userRules: readonly SmsRule[],
  shipped: readonly SmsRule[] = SHIPPED_MERCHANT_RULES,
): SmsEnrichment {
  for (const rule of userRules) {
    if (rule.source === 'shipped') continue
    if (ruleMatches(rule, facts)) return fromThen(rule)
  }
  let best: { rule: SmsRule; score: number; length: number; index: number } | null = null
  for (let index = 0; index < shipped.length; index++) {
    const rule = shipped[index]
    if (!rule) continue
    const hit = ruleMatches(rule, facts)
    if (!hit) continue
    const score = specificity(rule.when)
    const better =
      !best ||
      score > best.score ||
      (score === best.score && hit.length > best.length) ||
      (score === best.score && hit.length === best.length && index < best.index)
    if (better) best = { rule, score, length: hit.length, index }
  }
  return best ? fromThen(best.rule) : KEEP
}

/**
 * Sender-only ignores belong to admission, before any amount is read.
 * A rule that also names a merchant or an amount waits for enrichment.
 */
export function blockedSenderPrefixes(rules: readonly SmsRule[]): string[] {
  const prefixes: string[] = []
  for (const rule of rules) {
    if (rule.source !== 'user' || rule.then.action !== 'ignore') continue
    const when = rule.when
    if (!when.senderPrefixes || when.senderPrefixes.length === 0) continue
    if (specificity(when) !== 1) continue
    prefixes.push(...when.senderPrefixes)
  }
  return prefixes
}
