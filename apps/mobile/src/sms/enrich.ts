import { amountMatches } from '../filter/evaluate'
import { smsConditionFromWhen, type SmsCondition } from '../filter/sms'
import { accountConditionMatches, ruleAppliesAt, type RuleAccountRef } from './accountRule'
import type { SenderClass } from './sender'
import { senderMatchesPrefix } from './sender'
import type {
  SmsEnrichment,
  SmsEnrichmentFacts,
  SmsRule,
  SmsRuleWhen,
  EnrichmentValues,
  MerchantPreference,
  EnrichmentEvidence,
} from './smsRule'
import {
  merchantTokens,
  merchantHit,
  merchantKeyForFacts,
  resolveMerchant,
  type MerchantHit,
} from './merchantIdentity'
import { MERCHANT_CATALOG, MERCHANT_CATALOG_VERSION } from './merchantCatalog'

export type {
  SmsEnrichment,
  SmsEnrichmentFacts,
  SmsRule,
  SmsRuleThen,
  SmsRuleWhen,
} from './smsRule'

/** The catalogue in user-rule shape, for rule tooling; resolution uses typed aliases. */
export const SHIPPED_MERCHANT_RULES: readonly SmsRule[] = MERCHANT_CATALOG.map((merchant) => ({
  id: `shipped.${merchant.id.replace('merchant:', '')}`,
  source: 'shipped',
  when: { merchantContains: merchant.aliases.map((alias) => alias.value) },
  then: {
    action: 'label',
    merchant: merchant.name,
    ...(merchant.category ? { category: merchant.category } : {}),
  },
}))

const KEEP: SmsEnrichment = {
  action: 'keep',
  displayMerchant: null,
  categoryName: null,
  labelName: null,
  accountId: null,
  ruleId: null,
}

export { merchantTokens, merchantHit, vpaHandle } from './merchantIdentity'
export type { MerchantHit } from './merchantIdentity'

/** How many conditions are set. Each amount bound counts on its own. */
/** Rules are matched against every text during a rebuild; build each condition once. */
const conditionCache = new WeakMap<SmsRuleWhen, SmsCondition>()

function conditionOf(when: SmsRuleWhen): SmsCondition {
  let condition = conditionCache.get(when)
  if (!condition) {
    condition = smsConditionFromWhen(when)
    conditionCache.set(when, condition)
  }
  return condition
}

function specificity(when: SmsRuleWhen): number {
  return conditionSpecificity(conditionOf(when))
}

function conditionSpecificity(condition: SmsCondition): number {
  const { filter, sms } = condition
  let count = 0
  if (sms.senderPrefixes && sms.senderPrefixes.length > 0) count += 1
  if (sms.merchantWords && sms.merchantWords.length > 0) count += 1
  if (sms.merchantIs?.trim()) count += 1
  if (sms.accountLast4) count += 1
  if (sms.accountId?.trim()) count += 1
  if (filter.kinds && filter.kinds.length > 0) count += 1
  if (filter.instruments && filter.instruments.length > 0) count += 1
  if (filter.amount?.minPaise != null) count += 1
  if (filter.amount?.maxPaise != null) count += 1
  if (filter.amount?.lessThanPaise != null) count += 1
  if (filter.amount?.greaterThanPaise != null) count += 1
  if (filter.amount?.isPaise != null) count += 1
  if (sms.bodyContains && sms.bodyContains.trim()) count += 1
  if (sms.bodyIs?.trim()) count += 1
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

/**
 * Merchant hit when every set condition holds, otherwise null.
 * A rule with no conditions never matches.
 * Direction on the filter is the money direction (`spend` debit, `income` credit),
 * not `facts.kind`, which may be transfer or unknown.
 */
export function ruleMatches(
  rule: SmsRule,
  facts: SmsEnrichmentFacts,
  accounts: readonly RuleAccountRef[] = [],
): MerchantHit | null {
  if (!ruleAppliesAt(rule, facts.receivedAt)) return null
  const { direction } = rule.when
  // Unnormalized rules may carry another direction; it can never hold.
  if (direction != null && direction !== 'debit' && direction !== 'credit') return null
  const condition = conditionOf(rule.when)
  if (conditionSpecificity(condition) === 0) return null
  const { filter, sms } = condition
  if (!senderHit(facts, sms.senderPrefixes)) return null
  const merchant = merchantHit(facts.merchant, sms.merchantWords)
  if (sms.merchantWords && sms.merchantWords.length > 0 && !merchant.matched) return null
  if (sms.merchantIs?.trim()) {
    const wanted = merchantTokens(sms.merchantIs).join(' ')
    const got = merchantTokens(facts.merchant ?? '').join(' ')
    if (!wanted || got !== wanted) return null
  }
  if (sms.accountLast4) {
    const wanted = sms.accountLast4.replace(/\D/g, '')
    const got = facts.accountLast4?.replace(/\D/g, '') ?? ''
    if (!wanted || got !== wanted) return null
  }
  if (sms.accountId?.trim() && !accountConditionMatches(sms.accountId, facts, accounts)) return null
  if (filter.kinds && filter.kinds.length > 0) {
    const wanted = moneyDirection(filter.kinds)
    if (!wanted || facts.direction !== wanted) return null
  }
  if (filter.instruments && filter.instruments.length > 0) {
    const wanted = filter.instruments.length === 1 ? filter.instruments[0] : undefined
    if (!wanted || facts.instrument !== wanted) return null
  }
  if (filter.amount) {
    if (facts.amountPaise == null) return null
    if (!amountMatches(facts.amountPaise, filter.amount)) return null
  }
  if (sms.bodyContains && sms.bodyContains.trim()) {
    if (!facts.body.toLowerCase().includes(sms.bodyContains.trim().toLowerCase())) return null
  }
  if (sms.bodyIs?.trim()) {
    if (facts.body.trim().toLowerCase() !== sms.bodyIs.trim().toLowerCase()) return null
  }
  return merchant
}

/** `spend` is money out, `income` is money in. Any other kind list is not a direction. */
function moneyDirection(
  kinds: NonNullable<SmsCondition['filter']['kinds']>,
): 'debit' | 'credit' | undefined {
  if (kinds.length !== 1) return undefined
  if (kinds[0] === 'spend') return 'debit'
  if (kinds[0] === 'income') return 'credit'
  return undefined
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
  options: {
    remembered?: MerchantPreference
    overrides?: EnrichmentValues
    accounts?: readonly RuleAccountRef[]
  } = {},
): SmsEnrichment {
  const identity = resolveMerchant(facts.merchant)
  const key = merchantKeyForFacts(facts)
  const evidence = (
    source: EnrichmentEvidence['source'],
    id: string | null,
    reason: string,
  ): EnrichmentEvidence => ({
    source,
    id,
    confidence: source === 'raw' ? 'unknown' : 'high',
    reason,
  })
  const result: SmsEnrichment = {
    ...KEEP,
    merchantId: identity.id,
    merchantKey: key,
    catalogueVersion: MERCHANT_CATALOG_VERSION,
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
      // Money going out takes the merchant's type. Money coming in stays income unless the
      // merchant only ever pays back the user's own money (a clearing corporation).
      const suggested =
        facts.direction === 'debit'
          ? merchant.kind
          : facts.direction === 'credit'
            ? merchant.creditKind
            : undefined
      if (suggested) {
        result.kind = result.suggestedKind = suggested
        fields.kind = evidence(
          'catalogue',
          merchant.id,
          merchant.caution ?? 'Known transaction type for this merchant',
        )
      }
      if (
        merchant.category &&
        facts.direction === 'debit' &&
        (suggested || !facts.kind || facts.kind === 'spend')
      ) {
        result.categoryKey = merchant.category
        result.categoryName = merchant.category
        fields.category = evidence(
          'catalogue',
          merchant.id,
          'Known merchant service and completed expense',
        )
      } else {
        fields.category = {
          ...evidence(
            'catalogue',
            merchant.id,
            merchant.role === 'intermediary'
              ? (merchant.caution ?? 'Payment service; the bank text does not name the shop')
              : (merchant.caution ?? 'Category depends on the transaction purpose'),
          ),
          confidence: 'unknown',
        }
      }
    }
  } else {
    let best: { rule: SmsRule; score: number; length: number; index: number } | null = null
    for (const [index, rule] of shipped.entries()) {
      const hit = ruleMatches(rule, facts, options.accounts)
      if (!hit) continue
      const score = specificity(rule.when)
      if (!best || score > best.score || (score === best.score && hit.length > best.length))
        best = { rule, score, length: hit.length, index }
    }
    if (best) {
      Object.assign(result, fromThen(best.rule))
      if (result.displayMerchant !== null)
        fields.displayMerchant = evidence('catalogue', best.rule.id, 'Matched shipped rule')
      if (result.categoryName !== null)
        fields.category = evidence('catalogue', best.rule.id, 'Matched shipped rule')
    }
  }

  function overlay(values: EnrichmentValues, source: 'remembered' | 'edit') {
    if (Object.hasOwn(values, 'displayMerchant')) {
      result.displayMerchant = values.displayMerchant ?? ''
      fields.displayMerchant = evidence(
        source,
        key,
        source === 'edit' ? 'Your edit to this transaction' : 'Your saved merchant preference',
      )
    }
    if (Object.hasOwn(values, 'categoryId')) {
      result.categoryId = values.categoryId ?? null
      result.categoryName = null
      result.categoryKey = null
      fields.category = evidence(
        source,
        key,
        source === 'edit' ? 'Your edit to this transaction' : 'Your saved merchant preference',
      )
    }
    if (values.kind) {
      result.kind = values.kind
      fields.kind = evidence(
        source,
        key,
        source === 'edit' ? 'Your transaction type' : 'Your saved transaction type',
      )
    }
    if (typeof values.ignored === 'boolean') {
      result.ignored = values.ignored
      fields.ignored = evidence(
        source,
        key,
        source === 'edit' ? 'Your ignored setting' : 'Your saved ignored setting',
      )
    }
  }
  if (options.remembered && options.remembered.key === key) {
    overlay(options.remembered, 'remembered')
    if (options.remembered.labelIds) {
      result.labelIds = [...new Set(options.remembered.labelIds)]
      if (result.labelIds.length)
        fields.label = evidence('remembered', key, 'Your saved merchant labels')
    }
  }
  let first = true
  const claimed = new Set<string>()
  for (const rule of userRules) {
    if (rule.source === 'shipped' || !ruleMatches(rule, facts, options.accounts)) continue
    if (first) {
      result.action = rule.then.action === 'label' ? 'keep' : rule.then.action
      result.ruleId = rule.id
      if (rule.then.action === 'transfer') {
        result.kind = 'transfer'
        fields.kind = evidence('rule', rule.id, 'Your transfer rule')
      }
      if (rule.then.action === 'ignore') {
        result.ignored = true
        fields.ignored = evidence('rule', rule.id, 'Your ignore rule')
      }
      first = false
      if (rule.then.action === 'ignore' || rule.then.action === 'review') break
    }
    if (rule.then.action !== 'label') continue
    const then = rule.then
    if (then.merchant?.trim() && !claimed.has('name')) {
      result.displayMerchant = then.merchant.trim()
      claimed.add('name')
      fields.displayMerchant = evidence('rule', rule.id, 'Your merchant naming rule')
    }
    if (then.category?.trim() && !claimed.has('category')) {
      result.categoryName = then.category.trim()
      result.categoryKey = null
      delete result.categoryId
      claimed.add('category')
      fields.category = evidence('rule', rule.id, 'Your category rule')
    }
    if (then.label?.trim() && !claimed.has('label')) {
      result.labelName = then.label.trim()
      claimed.add('label')
      fields.label = evidence('rule', rule.id, 'Your label rule')
    }
    if (then.accountId?.trim() && !claimed.has('account')) {
      result.accountId = then.accountId.trim()
      claimed.add('account')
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
