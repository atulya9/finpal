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
  /** Saved account for an Account condition. Empty means match on the last digits. */
  ifAccountId?: string
  thenField: ThenField
  thenValue: string
}

/** Label fields the single-clause builder is not showing. They are kept on save. */
export type PreservedLabel = {
  category?: string
  label?: string
  merchant?: string
  accountId?: string
}

export type RuleDraft = {
  clause: RuleClause
  /** The if side cannot be shown as one clause, so saving keeps `preservedWhen`. */
  lockIf: boolean
  preservedWhen: SmsRuleWhen
  preservedLabel: PreservedLabel
  /** Kept until the person picks Apply to past. */
  appliesFrom?: number
  /** Kept for a past-only rule. The builder does not edit that rule. */
  appliesUntil?: number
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
  if (clause.ifField === 'account') {
    const accountId = clause.ifAccountId?.trim()
    if (accountId) return { when: { accountId } }
    const last4 = value.replace(/\D/g, '').slice(-4)
    if (last4.length < 3) return { error: 'Choose an account, or enter its last digits.' }
    return { when: { accountLast4: last4 } }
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

const BLANK_CLAUSE: RuleClause = {
  ifField: 'amount',
  condition: 'less',
  ifValue: '',
  ifAccountId: '',
  thenField: 'category',
  thenValue: '',
}

function copyWhen(when: SmsRuleWhen): SmsRuleWhen {
  return {
    ...when,
    ...(when.merchantContains ? { merchantContains: [...when.merchantContains] } : {}),
    ...(when.senderPrefixes ? { senderPrefixes: [...when.senderPrefixes] } : {}),
  }
}

function omitWhen(when: SmsRuleWhen, key: keyof SmsRuleWhen): SmsRuleWhen {
  const next = copyWhen(when)
  delete next[key]
  return next
}

/** The one condition the builder shows. Amount bounds stay in the preserved when. */
function shownWhen(when: SmsRuleWhen): {
  lockIf: boolean
  ifClause: Pick<RuleClause, 'ifField' | 'condition' | 'ifValue' | 'ifAccountId'>
  preservedWhen: SmsRuleWhen
} {
  const blank = {
    ifField: 'amount' as const,
    condition: 'less',
    ifValue: '',
    ifAccountId: '',
  }
  if (when.amountLessThanPaise != null) {
    return {
      lockIf: false,
      ifClause: {
        ...blank,
        condition: 'less',
        ifValue: formatPaiseForInput(when.amountLessThanPaise),
      },
      preservedWhen: omitWhen(when, 'amountLessThanPaise'),
    }
  }
  if (when.amountGreaterThanPaise != null) {
    return {
      lockIf: false,
      ifClause: {
        ...blank,
        condition: 'greater',
        ifValue: formatPaiseForInput(when.amountGreaterThanPaise),
      },
      preservedWhen: omitWhen(when, 'amountGreaterThanPaise'),
    }
  }
  if (when.amountIsPaise != null) {
    return {
      lockIf: false,
      ifClause: { ...blank, condition: 'is', ifValue: formatPaiseForInput(when.amountIsPaise) },
      preservedWhen: omitWhen(when, 'amountIsPaise'),
    }
  }
  if (when.merchantIs) {
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'merchant', condition: 'is', ifValue: when.merchantIs },
      preservedWhen: omitWhen(when, 'merchantIs'),
    }
  }
  const words = when.merchantContains ?? []
  if (words.length > 0) {
    const [first, ...rest] = words
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'merchant', condition: 'contains', ifValue: first ?? '' },
      preservedWhen: {
        ...omitWhen(when, 'merchantContains'),
        ...(rest.length > 0 ? { merchantContains: rest } : {}),
      },
    }
  }
  if (when.bodyContains) {
    return {
      lockIf: false,
      ifClause: {
        ...blank,
        ifField: 'description',
        condition: 'contains',
        ifValue: when.bodyContains,
      },
      preservedWhen: omitWhen(when, 'bodyContains'),
    }
  }
  if (when.bodyIs) {
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'description', condition: 'is', ifValue: when.bodyIs },
      preservedWhen: omitWhen(when, 'bodyIs'),
    }
  }
  if (when.accountId) {
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'account', condition: 'is', ifAccountId: when.accountId },
      preservedWhen: omitWhen(when, 'accountId'),
    }
  }
  if (when.accountLast4) {
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'account', condition: 'is', ifValue: when.accountLast4 },
      preservedWhen: omitWhen(when, 'accountLast4'),
    }
  }
  const senders = when.senderPrefixes ?? []
  if (senders.length > 0) {
    const [first, ...rest] = senders
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'sender', condition: 'is', ifValue: first ?? '' },
      preservedWhen: {
        ...omitWhen(when, 'senderPrefixes'),
        ...(rest.length > 0 ? { senderPrefixes: rest } : {}),
      },
    }
  }
  if (when.direction) {
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'direction', condition: 'is', ifValue: when.direction },
      preservedWhen: omitWhen(when, 'direction'),
    }
  }
  if (when.instrument) {
    return {
      lockIf: false,
      ifClause: { ...blank, ifField: 'instrument', condition: 'is', ifValue: when.instrument },
      preservedWhen: omitWhen(when, 'instrument'),
    }
  }
  return { lockIf: true, ifClause: blank, preservedWhen: copyWhen(when) }
}

function splitThen(then: SmsRuleThen): {
  thenField: ThenField
  thenValue: string
  preservedLabel: PreservedLabel
} {
  if (then.action !== 'label') return { thenField: then.action, thenValue: '', preservedLabel: {} }
  const kept: PreservedLabel = {}
  const category = then.category?.trim()
  const label = then.label?.trim()
  const merchant = then.merchant?.trim()
  const accountId = then.accountId?.trim()
  if (category) {
    if (label) kept.label = label
    if (merchant) kept.merchant = merchant
    if (accountId) kept.accountId = accountId
    return { thenField: 'category', thenValue: category, preservedLabel: kept }
  }
  if (label) {
    if (merchant) kept.merchant = merchant
    if (accountId) kept.accountId = accountId
    return { thenField: 'label', thenValue: label, preservedLabel: kept }
  }
  if (merchant) {
    if (accountId) kept.accountId = accountId
    return { thenField: 'name', thenValue: merchant, preservedLabel: kept }
  }
  if (accountId) return { thenField: 'account', thenValue: accountId, preservedLabel: {} }
  return { thenField: 'category', thenValue: '', preservedLabel: {} }
}

/** Load a stored rule into the single-clause builder without dropping the rest. */
export function ruleToDraft(rule: SmsRule): RuleDraft {
  const shown = shownWhen(rule.when)
  const then = splitThen(rule.then)
  return {
    clause: {
      ...BLANK_CLAUSE,
      ...shown.ifClause,
      thenField: then.thenField,
      thenValue: then.thenValue,
    },
    lockIf: shown.lockIf,
    preservedWhen: shown.preservedWhen,
    preservedLabel: then.preservedLabel,
    ...(rule.appliesFrom != null ? { appliesFrom: rule.appliesFrom } : {}),
    ...(rule.appliesUntil != null ? { appliesUntil: rule.appliesUntil } : {}),
  }
}

function withWindow(rule: SmsRule, draft: RuleDraft): SmsRule {
  if (draft.appliesFrom == null && draft.appliesUntil == null) return rule
  return {
    ...rule,
    ...(draft.appliesFrom != null ? { appliesFrom: draft.appliesFrom } : {}),
    ...(draft.appliesUntil != null ? { appliesUntil: draft.appliesUntil } : {}),
  }
}

/**
 * Preserved keys the shown clause replaces. A clause replaces conditions on its
 * own field that it contradicts: either account condition, "is" against
 * "contains", and an exact amount against bounds. Merchant words and sender
 * prefixes are lists and merge with a contains or sender clause.
 */
function supersededKeys(fromClause: SmsRuleWhen): (keyof SmsRuleWhen)[] {
  const keys: (keyof SmsRuleWhen)[] = (Object.keys(fromClause) as (keyof SmsRuleWhen)[]).filter(
    (key) => key !== 'merchantContains' && key !== 'senderPrefixes',
  )
  if (fromClause.accountId || fromClause.accountLast4) keys.push('accountId', 'accountLast4')
  if (fromClause.merchantIs) keys.push('merchantContains')
  if (fromClause.merchantContains) keys.push('merchantIs')
  if (fromClause.bodyIs || fromClause.bodyContains) keys.push('bodyIs', 'bodyContains')
  if (fromClause.amountIsPaise != null)
    keys.push('amountLessThanPaise', 'amountGreaterThanPaise', 'amountMinPaise', 'amountMaxPaise')
  if (fromClause.amountLessThanPaise != null) keys.push('amountIsPaise', 'amountMaxPaise')
  if (fromClause.amountGreaterThanPaise != null) keys.push('amountIsPaise', 'amountMinPaise')
  return keys
}

function withoutSuperseded(preserved: SmsRuleWhen, fromClause: SmsRuleWhen): SmsRuleWhen {
  const when = copyWhen(preserved)
  for (const key of supersededKeys(fromClause)) delete when[key]
  return when
}

function mergeWhen(preserved: SmsRuleWhen, fromClause: SmsRuleWhen): SmsRuleWhen {
  const when = withoutSuperseded(preserved, fromClause)
  if (fromClause.amountLessThanPaise != null)
    when.amountLessThanPaise = fromClause.amountLessThanPaise
  if (fromClause.amountGreaterThanPaise != null) {
    when.amountGreaterThanPaise = fromClause.amountGreaterThanPaise
  }
  if (fromClause.amountIsPaise != null) when.amountIsPaise = fromClause.amountIsPaise
  if (fromClause.merchantIs) when.merchantIs = fromClause.merchantIs
  if (fromClause.merchantContains) {
    const primaryWords = fromClause.merchantContains
    const extra = (when.merchantContains ?? []).filter((word) => !primaryWords.includes(word))
    when.merchantContains = [...primaryWords, ...extra]
  }
  if (fromClause.bodyContains) when.bodyContains = fromClause.bodyContains
  if (fromClause.bodyIs) when.bodyIs = fromClause.bodyIs
  if (fromClause.accountId) when.accountId = fromClause.accountId
  if (fromClause.accountLast4) when.accountLast4 = fromClause.accountLast4
  if (fromClause.senderPrefixes) {
    const primarySenders = fromClause.senderPrefixes
    const extra = (when.senderPrefixes ?? []).filter((prefix) => !primarySenders.includes(prefix))
    when.senderPrefixes = [...primarySenders, ...extra]
  }
  if (fromClause.direction) when.direction = fromClause.direction
  if (fromClause.instrument) when.instrument = fromClause.instrument
  return when
}

function mergeThen(clauseThen: SmsRuleThen, kept: PreservedLabel): SmsRuleThen {
  if (clauseThen.action !== 'label') return clauseThen
  const category = clauseThen.category ?? kept.category
  const label = clauseThen.label ?? kept.label
  const merchant = clauseThen.merchant ?? kept.merchant
  const accountId = clauseThen.accountId ?? kept.accountId
  return {
    action: 'label',
    ...(category ? { category } : {}),
    ...(label ? { label } : {}),
    ...(merchant ? { merchant } : {}),
    ...(accountId ? { accountId } : {}),
  }
}

/**
 * Save the builder. The shown if and then replace only those parts.
 * A locked if keeps `preservedWhen` as stored. Ignore, transfer, and review drop label fields.
 */
export function draftToRule(draft: RuleDraft, id: string): { rule: SmsRule } | { error: string } {
  const thenBuilt = thenFrom(draft.clause)
  if ('error' in thenBuilt) return thenBuilt
  const then = mergeThen(thenBuilt.then, draft.preservedLabel)
  if (draft.lockIf) {
    return {
      rule: withWindow({ id, source: 'user', when: copyWhen(draft.preservedWhen), then }, draft),
    }
  }
  const built = clauseToRule(draft.clause, id)
  if ('error' in built) return built
  return {
    rule: withWindow(
      { id, source: 'user', when: mergeWhen(draft.preservedWhen, built.rule.when), then },
      draft,
    ),
  }
}

/**
 * The condition keys the shown clause sets, even before its value is complete,
 * so a kept condition it replaces is not listed while the person is typing.
 */
function clauseShape(clause: RuleClause): SmsRuleWhen {
  const shown = whenFrom(clause)
  if (!('error' in shown)) return shown.when
  const { ifField, condition } = clause
  if (ifField === 'amount') {
    if (condition === 'less') return { amountLessThanPaise: 1 }
    if (condition === 'greater') return { amountGreaterThanPaise: 1 }
    if (condition === 'is') return { amountIsPaise: 1 }
    return {}
  }
  if (ifField === 'account') return { accountLast4: '000' }
  if (ifField === 'merchant') {
    if (condition === 'is') return { merchantIs: ' ' }
    if (condition === 'contains') return { merchantContains: [' '] }
    return {}
  }
  if (ifField === 'description') {
    if (condition === 'contains') return { bodyContains: ' ' }
    if (condition === 'is') return { bodyIs: ' ' }
    return {}
  }
  if (ifField === 'direction') return { direction: 'debit' }
  if (ifField === 'instrument') return { instrument: 'other' }
  // A sender list merges with kept prefixes, so it replaces nothing.
  return {}
}

/** Read-only note for conditions the builder is not editing. Null when nothing is kept. */
export function keptRuleNote(
  draft: RuleDraft,
  accountNames: ReadonlyMap<string, string> = new Map(),
): string | null {
  // Leave out what saving would replace: the field the clause now edits, and
  // label fields when the action is ignore, transfer, or review.
  let preservedWhen = draft.preservedWhen
  if (!draft.lockIf) preservedWhen = withoutSuperseded(preservedWhen, clauseShape(draft.clause))
  const preservedLabel: PreservedLabel = clauseLabelField(draft.clause.thenField)
    ? { ...draft.preservedLabel }
    : {}
  const edited = clauseLabelField(draft.clause.thenField)
  if (edited) delete preservedLabel[edited]
  const when = whenPhrase(preservedWhen, accountNames)
  const then = preservedThenPhrase(preservedLabel, accountNames)
  const parts = [when, then].filter((part) => part.length > 0)
  if (parts.length === 0) return null
  if (draft.lockIf) return `These conditions stay: ${parts.join(', ')}`
  return `Also kept: ${when ? `if ${when}` : ''}${when && then ? ', ' : ''}${then}`
}

/** The label field a then clause edits. Null for ignore, transfer, and review. */
function clauseLabelField(field: ThenField): keyof PreservedLabel | null {
  if (field === 'category') return 'category'
  if (field === 'label') return 'label'
  if (field === 'name') return 'merchant'
  if (field === 'account') return 'accountId'
  return null
}

function preservedThenPhrase(
  label: PreservedLabel,
  accountNames: ReadonlyMap<string, string>,
): string {
  const parts: string[] = []
  if (label.category) parts.push(`category is ${label.category}`)
  if (label.label) parts.push(`label is ${label.label}`)
  if (label.merchant) parts.push(`name is ${label.merchant}`)
  if (label.accountId) {
    parts.push(`account is ${accountNames.get(label.accountId) ?? 'the chosen account'}`)
  }
  return parts.join(' and ')
}

export function summarizeRule(
  rule: SmsRule,
  accountNames: ReadonlyMap<string, string> = new Map(),
): string {
  const when = whenPhrase(rule.when, accountNames)
  const then = thenPhrase(rule.then, accountNames)
  if (!when) return then
  return `If ${when}, ${then}`
}

function whenPhrase(when: SmsRuleWhen, accountNames: ReadonlyMap<string, string>): string {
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
  if (when.accountId)
    parts.push(`account is ${accountNames.get(when.accountId) ?? 'the chosen account'}`)
  if (when.accountLast4) parts.push(`account ending ${when.accountLast4}`)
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
