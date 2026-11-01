import { survivorAccountId } from '../db/accountLink'
import { enrichSms, type SmsEnrichment } from './enrich'
import type { RuleAccountRef } from './accountRule'
import type { EnrichmentValues, MerchantPreference, SmsEnrichmentFacts, SmsRule } from './smsRule'

/** One past SMS transaction, already reduced to the facts enrichment matches on. */
export type PastSmsRow = {
  facts: SmsEnrichmentFacts
  /** Name, category, purpose and ignore the person set on this transaction. */
  overrides?: EnrichmentValues
  /** The person picked this transaction's labels; rule labels do not change them. */
  labelsPinned?: boolean
  /** The person picked this transaction's account; a rule account does not change it. */
  accountPinned?: boolean
  /** The merchant preference a refresh would apply to this text. */
  remembered?: MerchantPreference
}

/** Review cannot be applied to a row that is already booked. */
export const REVIEW_RULE_NOTICE = 'Review rules apply to new texts only.'

/**
 * The fields a rule can change, as the projection would write them. Provenance,
 * the catalogue id and the rule action are not compared: an ignore or transfer
 * rule shows up as `ignored` or `kind`, and a choice the person pinned wins.
 */
function ruleEffect(
  result: SmsEnrichment,
  row: PastSmsRow,
  accounts: readonly RuleAccountRef[],
): string {
  const labels = row.labelsPinned ? [] : [...(result.labelIds ?? [])].sort()
  const base = row.facts.kind ?? null
  // A review stays in review until the person books it; its type is theirs to set.
  const kind = base === 'unknown' ? 'unknown' : (result.kind ?? base)
  const ruleAccount = result.fields?.account?.source === 'rule' ? result.accountId : null
  return JSON.stringify({
    displayMerchant: result.displayMerchant,
    category: result.categoryId ?? result.categoryName ?? result.categoryKey ?? null,
    label: row.labelsPinned ? null : (result.labelName ?? null),
    labels,
    accountId: row.accountPinned
      ? null
      : (resolvedAccount(ruleAccount, accounts) ?? row.facts.accountId ?? null),
    kind,
    ignored: result.ignored === true,
  })
}

/** A rule's account as the projection books it: through merges, and nothing once deleted. */
function resolvedAccount(
  id: string | null | undefined,
  accounts: readonly RuleAccountRef[],
): string | null {
  const wanted = id?.trim()
  if (!wanted) return null
  if (!accounts.some((account) => account.id === wanted)) return wanted
  return survivorAccountId(
    wanted,
    accounts.map((account) => ({
      id: account.id,
      archived_at: account.archivedAt ?? null,
      merged_into_id: account.mergedIntoId ?? null,
    })),
  )
}

/**
 * How many past SMS rows change when `before` is replaced by `after`.
 * Both lists run in order, first match wins. A row counts only when the
 * visible enrichment changes, including a row the previous rule had matched.
 */
export function countPastRuleChanges(
  before: readonly SmsRule[],
  after: readonly SmsRule[],
  rows: readonly PastSmsRow[],
  accounts: readonly RuleAccountRef[] = [],
): number {
  let count = 0
  for (const row of rows) {
    const options = {
      accounts,
      ...(row.overrides ? { overrides: row.overrides } : {}),
      ...(row.remembered ? { remembered: row.remembered } : {}),
    }
    const was = enrichSms(row.facts, before, undefined, options)
    const next = enrichSms(row.facts, after, undefined, options)
    if (ruleEffect(was, row, accounts) !== ruleEffect(next, row, accounts)) count += 1
  }
  return count
}

/** True when the rule being edited changes at least one past row today. */
export function previousRuleAffectsPast(
  rules: readonly SmsRule[],
  editingId: string | null,
  rows: readonly PastSmsRow[],
  accounts: readonly RuleAccountRef[] = [],
): boolean {
  if (!editingId || !rules.some((rule) => rule.id === editingId)) return false
  const without = rules.filter((rule) => rule.id !== editingId)
  return countPastRuleChanges(rules, without, rows, accounts) > 0
}

/** Null when there is nothing to ask. Otherwise the confirm title. */
export function pastApplyTitle(count: number): string | null {
  if (count <= 0) return null
  const noun = count === 1 ? 'transaction' : 'transactions'
  return `Apply to ${count} past ${noun}?`
}

function withoutWindow(rule: SmsRule): SmsRule {
  const next = { ...rule }
  delete next.appliesFrom
  delete next.appliesUntil
  return next
}

/**
 * The list to save after the person picks Apply to past or Only new texts.
 * An edit that applies only to new texts keeps the previous rule for texts
 * received before `nowMs`, and starts the new rule at `nowMs`. With
 * `keepPrevious: false` (the previous rule changed no past text) no copy is kept.
 */
export function nextRuleList(input: {
  rules: readonly SmsRule[]
  editingId: string | null
  draft: SmsRule
  choice: 'past' | 'new'
  nowMs: number
  pastId: string
  keepPrevious?: boolean
}): SmsRule[] {
  const rules = input.rules
  const open = withoutWindow(input.draft)
  if (input.choice === 'past') {
    if (!input.editingId) return [...rules, open]
    const index = rules.findIndex((rule) => rule.id === input.editingId)
    if (index < 0) return [...rules, { ...open, id: input.editingId }]
    const next = rules.slice()
    next[index] = { ...open, id: input.editingId }
    return next
  }
  const fresh: SmsRule = { ...open, appliesFrom: input.nowMs }
  if (!input.editingId) return [...rules, fresh]
  const index = rules.findIndex((rule) => rule.id === input.editingId)
  if (index < 0) return [...rules, { ...fresh, id: input.editingId }]
  const previous = rules[index]!
  const next = rules.slice()
  // A review rule never changed a booked row, so there is nothing to keep for
  // past texts. Replace it in place; review to review keeps its start.
  if (previous.then.action === 'review') {
    const start =
      input.draft.then.action === 'review' ? (previous.appliesFrom ?? input.nowMs) : input.nowMs
    next[index] = { ...open, id: input.editingId, appliesFrom: start }
    return next
  }
  next[index] = { ...fresh, id: input.editingId }
  if (input.keepPrevious === false) return next
  const pastOnly: SmsRule = { ...previous, id: input.pastId, appliesUntil: input.nowMs }
  next.splice(index + 1, 0, pastOnly)
  return next
}

/** Note for a rule that only matches texts received before `appliesUntil`. */
export function pastOnlyNote(rule: Pick<SmsRule, 'appliesUntil'>): string | null {
  if (rule.appliesUntil == null) return null
  const date = new Date(rule.appliesUntil)
  if (Number.isNaN(date.getTime())) return null
  const label = date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return `Before ${label}`
}

export type RuleSavePlan =
  /** Nothing in the past changes: save the list as is. */
  | { type: 'save'; rules: SmsRule[] }
  /** A review rule: confirm it applies to new texts only, then save. */
  | { type: 'review'; rules: SmsRule[] }
  /** Past texts change: the person picks Apply to past or Only new texts. */
  | { type: 'ask'; title: string; past: SmsRule[]; onlyNew: SmsRule[] }

/**
 * What saving `draft` does to the list. A past-only copy of the rule being
 * edited is kept only when that rule changed a past text. A review rule's start
 * is dropped when it becomes a rule that changes no past text, so it does not
 * silently skip older texts on a later reload.
 */
export function planRuleSave(input: {
  rules: readonly SmsRule[]
  editingId: string | null
  draft: SmsRule
  rows: readonly PastSmsRow[]
  accounts?: readonly RuleAccountRef[]
  nowMs: number
  pastId: string
}): RuleSavePlan {
  const { rules, editingId, draft, rows, nowMs, pastId } = input
  const accounts = input.accounts ?? []
  const keepPrevious = () => previousRuleAffectsPast(rules, editingId, rows, accounts)
  const list = (choice: 'past' | 'new', keep?: boolean) =>
    nextRuleList({ rules, editingId, draft, choice, nowMs, pastId, keepPrevious: keep })
  if (draft.then.action === 'review') return { type: 'review', rules: list('new', keepPrevious()) }
  const past = list('past')
  const title = pastApplyTitle(countPastRuleChanges(rules, past, rows, accounts))
  if (title) return { type: 'ask', title, past, onlyNew: list('new', keepPrevious()) }
  const previous = editingId ? rules.find((rule) => rule.id === editingId) : undefined
  let saved: SmsRule = draft
  if (previous?.then.action === 'review') {
    saved = { ...draft }
    delete saved.appliesFrom
  }
  const next = rules.slice()
  const index = editingId ? next.findIndex((rule) => rule.id === editingId) : -1
  if (editingId && index >= 0) next[index] = { ...saved, id: editingId }
  else next.push(editingId ? { ...saved, id: editingId } : saved)
  return { type: 'save', rules: next }
}

/** Null when there is nothing to ask. Otherwise the confirm title for a move or delete. */
export function pastChangeTitle(count: number): string | null {
  if (count <= 0) return null
  const noun = count === 1 ? 'transaction' : 'transactions'
  return `Change ${count} past ${noun}?`
}

export type RuleListPlan =
  /** Nothing in the past changes: save the list as is. */
  | { type: 'save'; rules: SmsRule[] }
  /**
   * Past texts change: confirm before saving `rules`. A delete also offers
   * `onlyNew`, which keeps the rule for texts received before now.
   */
  | { type: 'ask'; title: string; rules: SmsRule[]; onlyNew?: SmsRule[] }

function listPlan(
  before: readonly SmsRule[],
  after: SmsRule[],
  rows: readonly PastSmsRow[],
  accounts: readonly RuleAccountRef[],
): RuleListPlan {
  const title = pastChangeTitle(countPastRuleChanges(before, after, rows, accounts))
  return title ? { type: 'ask', title, rules: after } : { type: 'save', rules: after }
}

/**
 * What moving the rule at `index` by `delta` does. First match wins, so a move
 * can change which rule settles a past text. Null for a move off either end.
 */
export function planRuleMove(input: {
  rules: readonly SmsRule[]
  index: number
  delta: number
  rows: readonly PastSmsRow[]
  accounts?: readonly RuleAccountRef[]
}): RuleListPlan | null {
  const { rules, index, delta, rows } = input
  const target = index + delta
  if (index < 0 || index >= rules.length || target < 0 || target >= rules.length) return null
  const next = rules.slice()
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item!)
  return listPlan(rules, next, rows, input.accounts ?? [])
}

/**
 * What deleting rule `id` does. When it changes a past text, Only new texts
 * keeps the rule for texts received before `nowMs` instead of deleting it.
 */
export function planRuleDelete(input: {
  rules: readonly SmsRule[]
  id: string
  rows: readonly PastSmsRow[]
  accounts?: readonly RuleAccountRef[]
  nowMs: number
}): RuleListPlan {
  const { rules, id, rows, nowMs } = input
  const plan = listPlan(
    rules,
    rules.filter((rule) => rule.id !== id),
    rows,
    input.accounts ?? [],
  )
  const rule = rules.find((item) => item.id === id)
  // A rule that already ends before now matches no new text; keeping it changes nothing.
  if (plan.type === 'save' || !rule || (rule.appliesUntil != null && rule.appliesUntil <= nowMs))
    return plan
  const onlyNew = rules.map((item) => (item.id === id ? { ...item, appliesUntil: nowMs } : item))
  return { ...plan, onlyNew }
}
