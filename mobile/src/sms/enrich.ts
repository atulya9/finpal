import type { SenderClass } from './sender'
import { senderMatchesPrefix } from './sender'
import type { SmsEnrichment, SmsEnrichmentFacts, SmsRule, SmsRuleWhen, EnrichmentValues, MerchantPreference, EnrichmentEvidence } from './smsRule'
import { merchantTokens, merchantHit, resolveMerchant, type MerchantHit } from './merchantIdentity'
import { MERCHANT_CATALOG, MERCHANT_CATALOG_VERSION } from './merchantCatalog'

export type { SmsEnrichment, SmsEnrichmentFacts, SmsRule, SmsRuleThen, SmsRuleWhen } from './smsRule'

/** The catalogue in user-rule shape, for rule tooling; resolution uses typed aliases. */
export const SHIPPED_MERCHANT_RULES: readonly SmsRule[] = MERCHANT_CATALOG.map(merchant => ({
  id: `shipped.${merchant.id.replace('merchant:', '')}`,
  source: 'shipped',
  when: { merchantContains: merchant.aliases.map(alias => alias.value) },
  then: { action: 'label', merchant: merchant.name, ...(merchant.category ? { category: merchant.category } : {}) },
}))

const KEEP: SmsEnrichment = {
  action: 'keep', displayMerchant: null, categoryName: null, labelName: null, accountId: null, ruleId: null,
}

export { merchantTokens, merchantHit, vpaHandle } from './merchantIdentity'
export type { MerchantHit } from './merchantIdentity'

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

/** Resolve names and categories independently, preserving the first user match per field. */
export function enrichSms(
  facts: SmsEnrichmentFacts,
  userRules: readonly SmsRule[],
  shipped: readonly SmsRule[] = SHIPPED_MERCHANT_RULES,
  options: { remembered?: MerchantPreference; overrides?: EnrichmentValues } = {},
): SmsEnrichment {
  const identity = resolveMerchant(facts.merchant)
  const evidence = (source: EnrichmentEvidence['source'], id: string | null, reason: string): EnrichmentEvidence => ({
    source, id, confidence: source === 'raw' ? 'unknown' : 'high', reason,
  })
  const result: SmsEnrichment = {
    ...KEEP, merchantId: identity.id, merchantKey: identity.key, catalogueVersion: MERCHANT_CATALOG_VERSION,
    sourceDirection: facts.direction,
    fields: {
      displayMerchant: evidence('raw', null, 'Original payee from the bank text'),
      category: evidence('raw', null, 'No confident spending category'),
    },
  }
  const fields = result.fields!
  if (shipped === SHIPPED_MERCHANT_RULES) {
    const merchant = identity.record
    if (merchant) {
      result.displayMerchant = merchant.name
      result.ruleId = `shipped.${merchant.id.replace('merchant:', '')}`
      fields.displayMerchant = evidence('catalogue', merchant.id, identity.reason)
      // Only money going out is suggested a type: credits from a broker or registrar can be
      // dividends or refunds, which stay income.
      const suggested = merchant.kind && facts.direction === 'debit' ? merchant.kind : undefined
      if (suggested) {
        result.kind = result.suggestedKind = suggested
        fields.kind = evidence('catalogue', merchant.id, merchant.caution ?? 'Known transaction type for this merchant')
      }
      if (merchant.category && facts.direction === 'debit' && (suggested || !facts.kind || facts.kind === 'spend')) {
        result.categoryKey = merchant.category
        result.categoryName = merchant.category
        fields.category = evidence('catalogue', merchant.id, 'Known merchant service and completed expense')
      } else {
        fields.category = { ...evidence('catalogue', merchant.id, merchant.caution ?? 'Category depends on the transaction purpose'), confidence: 'unknown' }
      }
    }
  } else {
    let best: { rule: SmsRule; score: number; length: number; index: number } | null = null
    for (const [index, rule] of shipped.entries()) {
      const hit = ruleMatches(rule, facts)
      if (!hit) continue
      const score = specificity(rule.when)
      if (!best || score > best.score || score === best.score && hit.length > best.length) best = { rule, score, length: hit.length, index }
    }
    if (best) {
      Object.assign(result, fromThen(best.rule))
      if (result.displayMerchant !== null) fields.displayMerchant = evidence('catalogue', best.rule.id, 'Matched shipped rule')
      if (result.categoryName !== null) fields.category = evidence('catalogue', best.rule.id, 'Matched shipped rule')
    }
  }

  function overlay(values: EnrichmentValues, source: 'remembered' | 'edit') {
    if (Object.hasOwn(values, 'displayMerchant')) {
      result.displayMerchant = values.displayMerchant ?? ''
      fields.displayMerchant = evidence(source, identity.key, source === 'edit' ? 'Your edit to this transaction' : 'Your saved merchant preference')
    }
    if (Object.hasOwn(values, 'categoryId')) {
      result.categoryId = values.categoryId ?? null
      result.categoryName = null
      result.categoryKey = null
      fields.category = evidence(source, identity.key, source === 'edit' ? 'Your edit to this transaction' : 'Your saved merchant preference')
    }
    if (values.kind) {
      result.kind = values.kind
      fields.kind = evidence(source, identity.key, source === 'edit' ? 'Your transaction type' : 'Your saved transaction type')
    }
    if (typeof values.ignored === 'boolean') {
      result.ignored = values.ignored
      fields.ignored = evidence(source, identity.key, source === 'edit' ? 'Your ignored setting' : 'Your saved ignored setting')
    }
  }
  if (options.remembered && options.remembered.key === identity.key) {
    overlay(options.remembered, 'remembered')
    if (options.remembered.labelIds) {
      result.labelIds = [...new Set(options.remembered.labelIds)]
      if (result.labelIds.length) fields.label = evidence('remembered', identity.key, 'Your saved merchant labels')
    }
  }
  let first = true
  const claimed = new Set<string>()
  for (const rule of userRules) {
    if (rule.source === 'shipped' || !ruleMatches(rule, facts)) continue
    if (first) {
      result.action = rule.then.action === 'label' ? 'keep' : rule.then.action
      result.ruleId = rule.id
      if (rule.then.action === 'transfer') {
        result.kind = 'transfer'
        fields.kind = evidence('rule', rule.id, 'Your transfer rule')
      }
      first = false
      if (rule.then.action === 'ignore' || rule.then.action === 'review') break
    }
    if (rule.then.action !== 'label') continue
    const then = rule.then
    if (then.merchant?.trim() && !claimed.has('name')) {
      result.displayMerchant = then.merchant.trim(); claimed.add('name')
      fields.displayMerchant = evidence('rule', rule.id, 'Your merchant naming rule')
    }
    if (then.category?.trim() && !claimed.has('category')) {
      result.categoryName = then.category.trim(); result.categoryKey = null; delete result.categoryId; claimed.add('category')
      fields.category = evidence('rule', rule.id, 'Your category rule')
    }
    if (then.label?.trim() && !claimed.has('label')) {
      result.labelName = then.label.trim(); claimed.add('label')
      fields.label = evidence('rule', rule.id, 'Your label rule')
    }
    if (then.accountId?.trim() && !claimed.has('account')) {
      result.accountId = then.accountId.trim(); claimed.add('account')
      fields.account = evidence('rule', rule.id, 'Your account rule')
    }
  }
  if (options.overrides) overlay(options.overrides, 'edit')
  return result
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
