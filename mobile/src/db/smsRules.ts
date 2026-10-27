import type { SQLiteDatabase } from 'expo-sqlite'
import type { TxInstrument } from './types'
import { getDb } from './client'
import { newId, nowIso } from './util'
import type { SmsRule, SmsRuleThen, SmsRuleWhen } from '../sms/smsRule'

const INSTRUMENTS: readonly TxInstrument[] = ['upi', 'card', 'neft', 'imps', 'cash', 'other']

export type SmsRuleInput = {
  id?: string
  when: SmsRuleWhen
  then: SmsRuleThen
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

  const then = input.then
  if (then.action === 'label') {
    const merchant = then.merchant?.trim() || undefined
    const category = then.category?.trim() || undefined
    const label = then.label?.trim() || undefined
    const accountId = then.accountId?.trim() || undefined
    if (!merchant && !category && !label && !accountId) return null
    return {
      id,
      source: 'user',
      when,
      then: { action: 'label', merchant, category, label, accountId },
    }
  }
  if (then.action === 'ignore' || then.action === 'transfer' || then.action === 'review') {
    return { id, source: 'user', when, then: { action: then.action } }
  }
  return null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function parseStored(id: string, whenJson: string, thenJson: string): SmsRule | null {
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
  const rows = await db.getAllAsync<{ id: string; when_json: string; then_json: string }>(
    `SELECT id, when_json, then_json FROM sms_rules ORDER BY position ASC, created_at ASC`,
  )
  return rows.flatMap((row) => {
    const rule = parseStored(row.id, row.when_json, row.then_json)
    return rule ? [rule] : []
  })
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
        `INSERT INTO sms_rules (id, position, when_json, then_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        rule.id,
        index,
        JSON.stringify(rule.when),
        JSON.stringify(rule.then),
        now,
        now,
      )
    }
  })
  await refreshSmsEnrichment()
  return stored
}
