import { formatPaiseForInput, parseRupeesToPaise } from '../format'
import type { TxInstrument } from '../db/types'
import type { SmsRule, SmsRuleThen, SmsRuleWhen } from './smsRule'

export type IfField =
  'amount' | 'merchant' | 'description' | 'account' | 'sender' | 'direction' | 'instrument'

export type ThenField = 'category' | 'label' | 'name' | 'account' | 'ignore' | 'transfer' | 'review'

export type RuleClause = {
  ifField: IfField
  condition: string
  ifValue: string
  thenField: ThenField
  thenValue: string
}

const INSTRUMENTS: readonly TxInstrument[] = ['upi', 'card', 'imps', 'neft', 'cash', 'other']

export const IF_FIELDS: readonly { id: IfField; label: string }[] = [
  { id: 'amount', label: 'Amount' },
  { id: 'merchant', label: 'Merchant' },
  { id: 'description', label: 'Description' },
  { id: 'account', label: 'Account' },
  { id: 'sender', label: 'Sender' },
  { id: 'direction', label: 'Direction' },
  { id: 'instrument', label: 'Instrument' },
]

export const THEN_FIELDS: readonly { id: ThenField; label: string }[] = [
  { id: 'category', label: 'Category' },
  { id: 'label', label: 'Label' },
  { id: 'name', label: 'Name' },
  { id: 'account', label: 'Account' },
  { id: 'ignore', label: 'Ignore' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'review', label: 'Review' },
]

export function conditionsFor(field: IfField): readonly { id: string; label: string }[] {
  if (field === 'amount') {
    return [
      { id: 'less', label: 'less than' },
      { id: 'greater', label: 'greater than' },
      { id: 'is', label: 'is' },
    ]
  }
  if (field === 'merchant' || field === 'description') {
    return [
      { id: 'is', label: 'is' },
      { id: 'contains', label: 'contains' },
    ]
  }
  return [{ id: 'is', label: 'is' }]
}

export function clauseNeedsValue(field: ThenField): boolean {
  return field === 'category' || field === 'label' || field === 'name' || field === 'account'
}

/** One if / condition / then row, stored as the existing SMS rule. */
export function clauseToRule(
  clause: RuleClause,
  id: string,
): { rule: SmsRule } | { error: string } {
  const when = whenFrom(clause)
  if ('error' in when) return when
  const then = thenFrom(clause)
  if ('error' in then) return then
  return { rule: { id, source: 'user', when: when.when, then: then.then } }
}

function whenFrom(clause: RuleClause): { when: SmsRuleWhen } | { error: string } {
  const value = clause.ifValue.trim()
  const condition = clause.condition
  if (clause.ifField === 'amount') {
    const paise = parseRupeesToPaise(value)
    if (paise == null || paise <= 0)
      return { error: 'Enter the amount in rupees, such as 100 or 99.50.' }
    if (condition === 'less') return { when: { amountLessThanPaise: paise } }
    if (condition === 'greater') return { when: { amountGreaterThanPaise: paise } }
    if (condition === 'is') return { when: { amountIsPaise: paise } }
    return { error: 'Choose less than, greater than, or is.' }
  }
  if (!value) return { error: 'Enter what to match.' }
  if (clause.ifField === 'merchant') {
    if (condition === 'is') return { when: { merchantIs: value } }
    if (condition === 'contains') return { when: { merchantContains: [value] } }
    return { error: 'Choose is or contains.' }
  }
  if (clause.ifField === 'description') {
    if (condition === 'contains') return { when: { bodyContains: value } }
    if (condition === 'is') return { when: { bodyIs: value } }
    return { error: 'Choose contains or is.' }
  }
  if (clause.ifField === 'account') {
    const last4 = value.replace(/\D/g, '').slice(-4)
    if (last4.length < 3) return { error: 'Enter the last digits of the account.' }
    return { when: { accountLast4: last4 } }
  }
  if (clause.ifField === 'sender') return { when: { senderPrefixes: [value] } }
  if (clause.ifField === 'direction') {
    if (value !== 'debit' && value !== 'credit') return { error: 'Choose money in or money out.' }
    return { when: { direction: value } }
  }
  if (clause.ifField === 'instrument') {
    if (!INSTRUMENTS.includes(value as TxInstrument))
      return { error: 'Choose how the money moved.' }
    return { when: { instrument: value as TxInstrument } }
  }
  return { error: 'Choose what to match.' }
}

function thenFrom(clause: RuleClause): { then: SmsRuleThen } | { error: string } {
  const value = clause.thenValue.trim()
  if (clause.thenField === 'ignore') return { then: { action: 'ignore' } }
  if (clause.thenField === 'transfer') return { then: { action: 'transfer' } }
  if (clause.thenField === 'review') return { then: { action: 'review' } }
  if (!value) return { error: 'Enter what to set.' }
  if (clause.thenField === 'category') return { then: { action: 'label', category: value } }
  if (clause.thenField === 'label') return { then: { action: 'label', label: value } }
  if (clause.thenField === 'name') return { then: { action: 'label', merchant: value } }
  return { then: { action: 'label', accountId: value } }
}

export function summarizeRule(
  rule: SmsRule,
  accountNames: ReadonlyMap<string, string> = new Map(),
): string {
  const when = whenPhrase(rule.when)
  const then = thenPhrase(rule.then, accountNames)
  if (!when) return then
  return `If ${when}, ${then}`
}

function whenPhrase(when: SmsRuleWhen): string {
  const parts: string[] = []
  if (when.amountLessThanPaise != null)
    parts.push(`amount less than ${formatPaiseForInput(when.amountLessThanPaise)}`)
  if (when.amountGreaterThanPaise != null) {
    parts.push(`amount greater than ${formatPaiseForInput(when.amountGreaterThanPaise)}`)
  }
  if (when.amountIsPaise != null) parts.push(`amount is ${formatPaiseForInput(when.amountIsPaise)}`)
  if (when.amountMinPaise != null)
    parts.push(`amount at least ${formatPaiseForInput(when.amountMinPaise)}`)
  if (when.amountMaxPaise != null)
    parts.push(`amount at most ${formatPaiseForInput(when.amountMaxPaise)}`)
  if (when.merchantIs) parts.push(`merchant is ${when.merchantIs}`)
  if (when.merchantContains?.length)
    parts.push(`merchant contains ${when.merchantContains.join(', ')}`)
  if (when.bodyContains) parts.push(`description contains ${when.bodyContains}`)
  if (when.bodyIs) parts.push(`description is ${when.bodyIs}`)
  if (when.accountLast4) parts.push(`account is ${when.accountLast4}`)
  if (when.senderPrefixes?.length) parts.push(`sender is ${when.senderPrefixes.join(', ')}`)
  if (when.direction)
    parts.push(`direction is ${when.direction === 'debit' ? 'money out' : 'money in'}`)
  if (when.instrument) parts.push(`instrument is ${when.instrument}`)
  return parts.join(' and ')
}

function thenPhrase(then: SmsRuleThen, accountNames: ReadonlyMap<string, string>): string {
  if (then.action === 'ignore') return 'ignore it'
  if (then.action === 'transfer') return 'it is a transfer'
  if (then.action === 'review') return 'review it'
  const parts: string[] = []
  if (then.category) parts.push(`category is ${then.category}`)
  if (then.label) parts.push(`label is ${then.label}`)
  if (then.merchant) parts.push(`name is ${then.merchant}`)
  if (then.accountId)
    parts.push(`account is ${accountNames.get(then.accountId) ?? 'the chosen account'}`)
  return parts.join(' and ') || 'keep it'
}
