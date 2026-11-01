import type { SQLiteDatabase } from 'expo-sqlite'
import type { TxInstrument } from './types'
import { loadAccountLinkRows } from './accounts'
import { getDb } from './client'
import { applicableMerchantPreference } from './merchantPreferences'
import { resolveMerchant } from '../sms/merchantIdentity'
import { newId, nowIso } from './util'
import { linkedAccountId, ruleAccountRefs, type RuleAccountRef } from '../sms/accountRule'
import { readParsedEvent } from '../sms/events'
import { enrichmentFacts } from '../sms/enrichmentFacts'
import type { PastSmsRow } from '../sms/pastRule'
import type { TxPurpose } from '../types'
import type {
  EnrichmentValues,
  SmsEnrichmentFacts,
  SmsRule,
  SmsRuleThen,
  SmsRuleWhen,
} from '../sms/smsRule'

const INSTRUMENTS: readonly TxInstrument[] = ['upi', 'card', 'neft', 'imps', 'cash', 'other']

export type SmsRuleInput = {
  id?: string
  when: SmsRuleWhen
  then: SmsRuleThen
  /** Epoch ms. Omit or null to match every text. */
  appliesFrom?: number | null
  /** Epoch ms, exclusive. Omit or null to leave the end open. */
  appliesUntil?: number | null
}

function cleanBound(value: number | null | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const ms = Math.trunc(value)
  return ms > 0 ? ms : undefined
}

function withWindow(rule: SmsRule, appliesFrom?: number, appliesUntil?: number): SmsRule {
  return {
    ...rule,
    ...(appliesFrom != null ? { appliesFrom } : {}),
    ...(appliesUntil != null ? { appliesUntil } : {}),
  }
}

function cleanList(values: readonly string[] | undefined): string[] | undefined {
  if (!values) return undefined
  const next = values.map((value) => value.trim()).filter((value) => value.length > 0)
  return next.length > 0 ? next : undefined
}

/** Drop an empty condition so a blank rule cannot match every text. */
export function normalizeSmsRule(input: SmsRuleInput, id = input.id ?? newId()): SmsRule | null {
  const when: SmsRuleWhen = {}
  const merchantContains = cleanList(input.when.merchantContains)
  const senderPrefixes = cleanList(input.when.senderPrefixes)
  if (merchantContains) when.merchantContains = merchantContains
  if (senderPrefixes) when.senderPrefixes = senderPrefixes
  const last4 = input.when.accountLast4?.replace(/\D/g, '') ?? ''
  if (last4) when.accountLast4 = last4.slice(-4)
  const accountId = input.when.accountId?.trim()
  if (accountId) when.accountId = accountId
  if (input.when.direction === 'debit' || input.when.direction === 'credit') {
    when.direction = input.when.direction
  }
  if (input.when.instrument && INSTRUMENTS.includes(input.when.instrument)) {
    when.instrument = input.when.instrument
  }
  const merchantIs = input.when.merchantIs?.trim()
  if (merchantIs) when.merchantIs = merchantIs
  if (typeof input.when.amountMinPaise === 'number' && input.when.amountMinPaise > 0) {
    when.amountMinPaise = Math.round(input.when.amountMinPaise)
  }
  if (typeof input.when.amountMaxPaise === 'number' && input.when.amountMaxPaise > 0) {
    when.amountMaxPaise = Math.round(input.when.amountMaxPaise)
  }
  if (typeof input.when.amountLessThanPaise === 'number' && input.when.amountLessThanPaise > 0) {
    when.amountLessThanPaise = Math.round(input.when.amountLessThanPaise)
  }
  if (
    typeof input.when.amountGreaterThanPaise === 'number' &&
    input.when.amountGreaterThanPaise > 0
  ) {
    when.amountGreaterThanPaise = Math.round(input.when.amountGreaterThanPaise)
  }
  if (typeof input.when.amountIsPaise === 'number' && input.when.amountIsPaise > 0) {
    when.amountIsPaise = Math.round(input.when.amountIsPaise)
  }
  const bodyContains = input.when.bodyContains?.trim()
  if (bodyContains) when.bodyContains = bodyContains
  const bodyIs = input.when.bodyIs?.trim()
  if (bodyIs) when.bodyIs = bodyIs
  if (Object.keys(when).length === 0) return null
  const appliesFrom = cleanBound(input.appliesFrom)
  const appliesUntil = cleanBound(input.appliesUntil)

  const then = input.then
  if (then.action === 'label') {
    const merchant = then.merchant?.trim() || undefined
    const category = then.category?.trim() || undefined
    const label = then.label?.trim() || undefined
    const accountId = then.accountId?.trim() || undefined
    if (!merchant && !category && !label && !accountId) return null
    return withWindow(
      {
        id,
        source: 'user',
        when,
        then: { action: 'label', merchant, category, label, accountId },
      },
      appliesFrom,
      appliesUntil,
    )
  }
  if (then.action === 'ignore' || then.action === 'transfer' || then.action === 'review') {
    return withWindow(
      { id, source: 'user', when, then: { action: then.action } },
      appliesFrom,
      appliesUntil,
    )
  }
  return null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function parseStored(
  id: string,
  whenJson: string,
  thenJson: string,
  appliesFrom: number | null,
  appliesUntil: number | null,
): SmsRule | null {
  try {
    const when = asRecord(JSON.parse(whenJson))
    const then = asRecord(JSON.parse(thenJson))
    if (!when || !then || typeof then.action !== 'string') return null
    const action = then.action
    if (action !== 'label' && action !== 'ignore' && action !== 'transfer' && action !== 'review') {
      return null
    }
    return normalizeSmsRule(
      {
        id,
        when: when as SmsRuleWhen,
        then: then as SmsRuleThen,
        appliesFrom,
        appliesUntil,
      },
      id,
    )
  } catch {
    return null
  }
}

/** User rules in the order they should run. Shipped names are not in this table. */
export async function loadSmsRules(database?: SQLiteDatabase): Promise<SmsRule[]> {
  const db = database ?? (await getDb())
  const rows = await db.getAllAsync<{
    id: string
    when_json: string
    then_json: string
    applies_from: number | null
    applies_until: number | null
  }>(
    `SELECT id, when_json, then_json, applies_from, applies_until
     FROM sms_rules ORDER BY position ASC, created_at ASC`,
  )
  return rows.flatMap((row) => {
    const rule = parseStored(
      row.id,
      row.when_json,
      row.then_json,
      row.applies_from,
      row.applies_until,
    )
    return rule ? [rule] : []
  })
}

/**
 * Past SMS rows and every account row (merged and deleted ones too), for counting
 * which past rows a rule change would touch. Not used to apply the rule.
 */
export async function loadPastRuleRows(
  database?: SQLiteDatabase,
): Promise<{ rows: PastSmsRow[]; accounts: RuleAccountRef[] }> {
  const db = database ?? (await getDb())
  const accounts = ruleAccountRefs(await loadAccountLinkRows(db))
  const rows = await loadPastRows(db, accounts)
  return { rows, accounts }
}

/**
 * One facts row per SMS transaction (its primary text), matched the way a
 * refresh matches it: the base kind and the text's own linked account.
 */
export async function loadPastSmsFacts(
  database?: SQLiteDatabase,
  knownAccounts?: readonly RuleAccountRef[],
): Promise<SmsEnrichmentFacts[]> {
  const db = database ?? (await getDb())
  const accounts = knownAccounts ?? ruleAccountRefs(await loadAccountLinkRows(db))
  return (await loadPastRows(db, accounts)).map((row) => row.facts)
}

/** Past rows with the selections a person pinned, so a count skips what a rule cannot change. */
async function loadPastRows(
  db: SQLiteDatabase,
  accounts: readonly RuleAccountRef[],
): Promise<PastSmsRow[]> {
  const rows = await db.getAllAsync<{
    message_id: string
    sender: string
    body: string
    parsed_json: string | null
    parser_version: number | null
    received_at: number
    kind: SmsEnrichmentFacts['kind']
    name_set: number | null
    override_name: string | null
    category_set: number | null
    override_category_id: string | null
    override_kind: TxPurpose | null
    override_ignored: number | null
    override_labels_json: string | null
    result_json: string | null
  }>(
    `SELECT e.message_id, e.sender, e.body, e.parsed_json, e.parser_version, e.received_at,
       COALESCE(s.base_kind, t.kind) AS kind,
       s.name_set, s.override_name, s.category_set, s.override_category_id,
       s.override_kind, s.override_ignored, s.override_labels_json, s.result_json
     FROM transactions t
     JOIN sms_events e ON e.message_id = COALESCE(
       (SELECT message_id FROM sms_messages WHERE transaction_id = t.id AND message_id = t.origin_ref),
       (SELECT m2.message_id FROM sms_messages m2
        JOIN sms_events e2 ON e2.message_id = m2.message_id
        WHERE m2.transaction_id = t.id
        ORDER BY e2.received_at, m2.message_id
        LIMIT 1)
     )
     LEFT JOIN sms_enrichments s ON s.message_id = e.message_id
     WHERE t.origin = 'sms'`,
  )
  const past: PastSmsRow[] = []
  for (const row of rows) {
    const parsed = enrichmentFacts(
      readParsedEvent(row.parsed_json, row.sender, row.body, row.parser_version),
      row.sender,
      row.body,
    )
    if (!parsed) continue
    const receivedAt =
      typeof row.received_at === 'number' ? row.received_at : Number(row.received_at)
    const overrides: EnrichmentValues = {
      ...(row.name_set ? { displayMerchant: row.override_name } : {}),
      ...(row.category_set ? { categoryId: row.override_category_id } : {}),
      ...(row.override_kind ? { kind: row.override_kind } : {}),
      ...(row.override_ignored != null ? { ignored: Boolean(row.override_ignored) } : {}),
    }
    // The same merchant preference a refresh would apply to this text.
    const remembered = await applicableMerchantPreference(
      db,
      resolveMerchant(parsed.merchant).key,
      row.message_id,
      parsed.direction,
    )
    past.push({
      ...(remembered ? { remembered } : {}),
      facts: {
        ...parsed,
        kind: row.kind,
        receivedAt: Number.isFinite(receivedAt) ? receivedAt : null,
        accountId: linkedAccountId(parsed, accounts),
      },
      ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
      ...(labelsPinned(row.override_labels_json) ? { labelsPinned: true } : {}),
      ...(accountPinned(row.result_json) ? { accountPinned: true } : {}),
    })
  }
  return past
}

/** Same reading as the projection: an explicit label selection replaces rule labels. */
function labelsPinned(raw: string | null): boolean {
  if (!raw) return false
  try {
    const value = JSON.parse(raw) as unknown
    if (Array.isArray(value)) return true
    return (
      !!value &&
      typeof value === 'object' &&
      (value as { overrideIds?: unknown }).overrideIds !== undefined
    )
  } catch {
    return false
  }
}

function accountPinned(raw: string | null): boolean {
  if (!raw) return false
  try {
    const value = JSON.parse(raw) as { accountEdited?: unknown; manualAccountId?: unknown } | null
    return Boolean(value && value.accountEdited === true && Object.hasOwn(value, 'manualAccountId'))
  } catch {
    return false
  }
}

/** Replace the user list. Position follows the array, which is the user's order. */
export async function saveUserSmsRules(rules: readonly SmsRuleInput[]): Promise<SmsRule[]> {
  const stored = rules.flatMap((rule) => {
    const normalized = normalizeSmsRule(rule)
    return normalized ? [normalized] : []
  })
  const { refreshSmsEnrichment } = await import('./smsEnrichment')
  // Capture the previous rules' provenance before replacing them, so legacy
  // automatic values are not mistaken for transaction edits under the new list.
  await refreshSmsEnrichment()
  const db = await getDb()
  const now = nowIso()
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM sms_rules')
    await txn.runAsync('UPDATE sms_enrichments SET catalogue_version=0')
    for (let index = 0; index < stored.length; index++) {
      const rule = stored[index]
      if (!rule) continue
      await txn.runAsync(
        `INSERT INTO sms_rules
         (id, position, when_json, then_json, applies_from, applies_until, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        rule.id,
        index,
        JSON.stringify(rule.when),
        JSON.stringify(rule.then),
        rule.appliesFrom ?? null,
        rule.appliesUntil ?? null,
        now,
        now,
      )
    }
  })
  await refreshSmsEnrichment()
  return stored
}
