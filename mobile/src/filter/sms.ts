import type { SmsRuleWhen } from '../sms/smsRule'
import type { AmountMatch, Filter } from './types'

/**
 * The Filter facets an SMS rule can use.
 * `kinds` is the rule's money direction, not a ledger purpose:
 * debit (money out) is `['spend']`, credit (money in) is `['income']`.
 */
export type SmsFilter = Pick<Filter, 'amount' | 'instruments' | 'kinds'>

/** Conditions that only exist on a raw bank text. */
export type SmsOnly = {
  senderPrefixes?: string[]
  /** Whole-word phrase or UPI-handle match (current merchantContains semantics). Any may match. */
  merchantWords?: string[]
  /** Normalized merchant words equal this name (current merchantIs semantics). */
  merchantIs?: string
  accountLast4?: string
  /** Saved account id (current `when.accountId` semantics). */
  accountId?: string
  bodyContains?: string
  bodyIs?: string
}

export type SmsCondition = { filter: SmsFilter; sms: SmsOnly }

function copyList(values: readonly string[] | undefined): string[] | undefined {
  if (!values || values.length === 0) return undefined
  return [...values]
}

/** Keep a present string, including whitespace. Drop only `''`, which constrains nothing. */
function copyText(value: string | undefined): string | undefined {
  return value ? value : undefined
}

function amountFromWhen(when: SmsRuleWhen): AmountMatch | undefined {
  const amount: AmountMatch = {}
  if (when.amountMinPaise != null) amount.minPaise = when.amountMinPaise
  if (when.amountMaxPaise != null) amount.maxPaise = when.amountMaxPaise
  if (when.amountLessThanPaise != null) amount.lessThanPaise = when.amountLessThanPaise
  if (when.amountGreaterThanPaise != null) amount.greaterThanPaise = when.amountGreaterThanPaise
  if (when.amountIsPaise != null) amount.isPaise = when.amountIsPaise
  return Object.keys(amount).length > 0 ? amount : undefined
}

/**
 * A rule's direction is the money direction, not the ledger purpose.
 * `debit` (money out) is `kinds: ['spend']`. `credit` (money in) is `kinds: ['income']`.
 */
export function smsConditionFromWhen(when: SmsRuleWhen): SmsCondition {
  const filter: SmsFilter = {}
  const amount = amountFromWhen(when)
  if (amount) filter.amount = amount
  if (when.instrument) filter.instruments = [when.instrument]
  if (when.direction === 'debit') filter.kinds = ['spend']
  else if (when.direction === 'credit') filter.kinds = ['income']

  const sms: SmsOnly = {}
  const senderPrefixes = copyList(when.senderPrefixes)
  if (senderPrefixes) sms.senderPrefixes = senderPrefixes
  const merchantWords = copyList(when.merchantContains)
  if (merchantWords) sms.merchantWords = merchantWords
  const merchantIs = copyText(when.merchantIs)
  if (merchantIs) sms.merchantIs = merchantIs
  const accountLast4 = copyText(when.accountLast4)
  if (accountLast4) sms.accountLast4 = accountLast4
  const accountId = copyText(when.accountId?.trim())
  if (accountId) sms.accountId = accountId
  const bodyContains = copyText(when.bodyContains)
  if (bodyContains) sms.bodyContains = bodyContains
  const bodyIs = copyText(when.bodyIs)
  if (bodyIs) sms.bodyIs = bodyIs
  return { filter, sms }
}

/**
 * Null when the condition uses a kind or instrument list a rule cannot store. Dropping it would
 * widen the rule (an ignore rule would hide more texts), so this fails closed like `ruleMatches`.
 */
export function smsWhenFromCondition(condition: SmsCondition): SmsRuleWhen | null {
  const { filter, sms } = condition
  const kinds = filter.kinds ?? []
  if (kinds.length > 1 || (kinds.length === 1 && kinds[0] !== 'spend' && kinds[0] !== 'income'))
    return null
  if ((filter.instruments?.length ?? 0) > 1) return null
  const when: SmsRuleWhen = {}
  const senderPrefixes = copyList(sms.senderPrefixes)
  if (senderPrefixes) when.senderPrefixes = senderPrefixes
  const merchantContains = copyList(sms.merchantWords)
  if (merchantContains) when.merchantContains = merchantContains
  const merchantIs = copyText(sms.merchantIs)
  if (merchantIs) when.merchantIs = merchantIs
  const accountLast4 = copyText(sms.accountLast4)
  if (accountLast4) when.accountLast4 = accountLast4
  const accountId = copyText(sms.accountId?.trim())
  if (accountId) when.accountId = accountId
  if (filter.kinds?.length === 1) {
    if (filter.kinds[0] === 'spend') when.direction = 'debit'
    else if (filter.kinds[0] === 'income') when.direction = 'credit'
  }
  if (filter.instruments?.length === 1) {
    const instrument = filter.instruments[0]
    if (instrument) when.instrument = instrument
  }
  const amount = filter.amount
  if (amount?.minPaise != null) when.amountMinPaise = amount.minPaise
  if (amount?.maxPaise != null) when.amountMaxPaise = amount.maxPaise
  if (amount?.lessThanPaise != null) when.amountLessThanPaise = amount.lessThanPaise
  if (amount?.greaterThanPaise != null) when.amountGreaterThanPaise = amount.greaterThanPaise
  if (amount?.isPaise != null) when.amountIsPaise = amount.isPaise
  const bodyContains = copyText(sms.bodyContains)
  if (bodyContains) when.bodyContains = bodyContains
  const bodyIs = copyText(sms.bodyIs)
  if (bodyIs) when.bodyIs = bodyIs
  return when
}
