import type { SQLiteDatabase } from 'expo-sqlite'
import type {
  ManualTransaction,
  TransactionEnrichment,
  TxKind,
  TxDirection,
  TxPurpose,
} from '../types'
import { classificationForPurpose } from '../txnKind'
import { enrichSms } from '../sms/enrich'
import { enrichmentFacts } from '../sms/enrichmentFacts'
import {
  ENRICHMENT_CATEGORIES,
  MERCHANT_CATALOG,
  MERCHANT_CATALOG_VERSION,
  type MerchantCategoryKey,
} from '../sms/merchantCatalog'
import { resolveMerchant } from '../sms/merchantIdentity'
import { readParsedEvent } from '../sms/events'
import type { EnrichmentValues, SmsEnrichment, SmsEnrichmentFacts, SmsRule } from '../sms/smsRule'
import {
  applicableMerchantPreference,
  merchantPreferenceDirection,
  saveMerchantPreference,
  type RememberField,
} from './merchantPreferences'
import { getDb } from './client'
import { ensureCategoryId } from './categories'
import { ensureLabel, replaceTransactionLabels } from './labels'
import { loadSmsRules } from './smsRules'
import { nowIso } from './util'

type EnrichmentRow = {
  message_id: string
  merchant_id: string | null
  merchant_key: string | null
  catalogue_version: number
  result_json: string
  applied_note: string | null
  applied_category_id: string | null
  applied_label: string | null
  override_name: string | null
  name_set: number
  override_category_id: string | null
  category_set: number
  override_labels_json: string | null
  override_kind: TxPurpose | null
  override_ignored: number | null
  base_kind: TxKind | null
  base_ignored_at: string | null
}
type ProjectionRow = {
  id: string
  kind: TxKind
  direction: TxDirection
  note: string | null
  merchant: string | null
  category_id: string | null
  account_id: string | null
  counterparty_account_id: string | null
  account_last4: string | null
  counterparty_last4: string | null
  confirmed_at: string | null
  ignored_at: string | null
}

function overrides(row: EnrichmentRow | null): EnrichmentValues {
  return {
    ...(row?.name_set ? { displayMerchant: row.override_name } : {}),
    ...(row?.category_set ? { categoryId: row.override_category_id } : {}),
    ...(row?.override_kind ? { kind: row.override_kind } : {}),
    ...(row?.override_ignored !== null && row?.override_ignored !== undefined
      ? { ignored: Boolean(row.override_ignored) }
      : {}),
  }
}

async function activeCategory(db: SQLiteDatabase, id: string | null): Promise<string | null> {
  if (!id) return null
  const row = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM categories WHERE id = ? AND archived_at IS NULL',
    id,
  )
  return row?.id ?? null
}

/** Stable local category IDs follow renames/merges; a null mapping means disabled. */
export async function catalogueCategoryId(
  db: SQLiteDatabase,
  key: MerchantCategoryKey,
): Promise<string | null> {
  const mapped = await db.getFirstAsync<{ category_id: string | null }>(
    'SELECT category_id FROM merchant_category_mappings WHERE category_key = ?',
    key,
  )
  if (mapped) return activeCategory(db, mapped.category_id)
  const category = ENRICHMENT_CATEGORIES[key]
  const existing = await db.getFirstAsync<{ id: string; archived_at: string | null }>(
    'SELECT id, archived_at FROM categories WHERE id = ? OR name = ? COLLATE NOCASE ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END LIMIT 1',
    `cat:${key}`,
    category.name,
    `cat:${key}`,
  )
  let id = existing && !existing.archived_at ? existing.id : null
  if (!existing) {
    id = `cat:${key}`
    const now = nowIso()
    await db.runAsync(
      `INSERT INTO categories (id, name, emoji, kind, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order),-1)+1 FROM categories), ?, ?)`,
      id,
      category.name,
      category.emoji,
      'kind' in category ? category.kind : 'spend',
      now,
      now,
    )
  }
  await db.runAsync(
    'INSERT INTO merchant_category_mappings (category_key, category_id) VALUES (?, ?)',
    key,
    id,
  )
  return id
}

export async function enrichmentCategoryId(
  db: SQLiteDatabase,
  result: SmsEnrichment,
  kind: string,
): Promise<string | null> {
  const source = result.fields?.category?.source
  // The catalogue's category still applies when the final type is the one it suggested, even
  // after an edit (edits always record the type).
  const catalogueType = source === 'catalogue' && result.suggestedKind === kind
  if (kind !== 'spend' && !catalogueType && !['rule', 'edit', 'remembered'].includes(source ?? ''))
    return null
  if (Object.hasOwn(result, 'categoryId')) return activeCategory(db, result.categoryId ?? null)
  if (result.categoryKey) return catalogueCategoryId(db, result.categoryKey)
  return result.categoryName ? ensureCategoryId(db, result.categoryName) : null
}

export async function messageEnrichment(
  db: SQLiteDatabase,
  messageId: string,
  facts: SmsEnrichmentFacts,
  rules: readonly SmsRule[],
): Promise<SmsEnrichment> {
  const key = resolveMerchant(facts.merchant).key
  const state = await db.getFirstAsync<EnrichmentRow>(
    'SELECT * FROM sms_enrichments WHERE message_id = ?',
    messageId,
  )
  const remembered = await applicableMerchantPreference(db, key, messageId, facts.direction)
  return enrichSms(facts, rules, undefined, { remembered, overrides: overrides(state) })
}

/** Apply explicit classifications without changing amounts, original texts or review decisions. */
/** Keep a secondary leg's evidence without letting it rewrite the transaction it joined. */
export async function recordSecondaryEnrichment(
  db: SQLiteDatabase,
  messageId: string,
  result: SmsEnrichment,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sms_enrichments (message_id, catalogue_version, merchant_id, merchant_key, result_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(message_id) DO UPDATE SET catalogue_version=excluded.catalogue_version, merchant_id=excluded.merchant_id,
      merchant_key=excluded.merchant_key, result_json=excluded.result_json`,
    messageId,
    MERCHANT_CATALOG_VERSION,
    result.merchantId ?? null,
    result.merchantKey ?? null,
    JSON.stringify(result),
    nowIso(),
  )
}

export async function applyEnrichmentProjection(
  db: SQLiteDatabase,
  transactionId: string,
  messageId: string,
  result: SmsEnrichment,
): Promise<boolean> {
  const row = await db.getFirstAsync<ProjectionRow>(
    "SELECT * FROM transactions WHERE id = ? AND origin = 'sms'",
    transactionId,
  )
  if (!row) return false
  const state = await db.getFirstAsync<EnrichmentRow>(
    'SELECT * FROM sms_enrichments WHERE message_id = ?',
    messageId,
  )
  let previous: {
    appliedKind?: TxKind
    appliedIgnoredAt?: string | null
    appliedLabelIds?: unknown
  } = {}
  try {
    const parsed: unknown = JSON.parse(state?.result_json ?? '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) previous = parsed
  } catch {
    /* Optional provenance. */
  }
  const baseKind =
    !state?.base_kind || (previous.appliedKind && previous.appliedKind !== row.kind)
      ? row.kind
      : state.base_kind
  const baseIgnoredAt =
    state?.base_kind && previous.appliedIgnoredAt === row.ignored_at
      ? state.base_ignored_at
      : row.ignored_at
  const requestedKind = result.kind ?? baseKind
  // A preference cannot turn a proven account/card transfer into spending, nor confirm a review.
  const kind =
    row.confirmed_at &&
    requestedKind !== 'unknown' &&
    !(
      baseKind === 'transfer' &&
      result.fields?.kind?.source === 'remembered' &&
      requestedKind !== 'transfer'
    )
      ? requestedKind
      : row.kind
  const classified = classificationForPurpose(
    {
      kind: row.kind,
      direction: row.direction,
      accountId: row.account_id,
      counterpartyAccountId: row.counterparty_account_id,
      accountLast4: row.account_last4,
      counterpartyLast4: row.counterparty_last4,
    },
    kind === 'unknown' ? (row.direction === 'credit' ? 'income' : 'spend') : kind,
  )
  const fullReversal = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM (
    SELECT 1 FROM sms_reversal_links WHERE transaction_id=? GROUP BY transaction_id HAVING SUM(amount_paise)>=MAX(original_amount_paise))`,
    row.id,
  )
  const ignoredAt = fullReversal?.n
    ? row.ignored_at
    : baseIgnoredAt && result.fields?.ignored?.source === 'remembered' && result.ignored === false
      ? baseIgnoredAt
      : result.ignored === true
        ? (row.ignored_at ?? nowIso())
        : result.ignored === false
          ? null
          : baseIgnoredAt
  const category = await enrichmentCategoryId(db, result, kind)
  const namedByUser = ['edit', 'rule', 'remembered'].includes(
    result.fields?.displayMerchant?.source ?? '',
  )
  // A transfer the catalogue suggested (investing) is still named after the merchant.
  const namedTransfer = namedByUser || result.suggestedKind === 'transfer'
  const note =
    kind === 'transfer' && !namedTransfer ? row.note : (result.displayMerchant ?? row.merchant)
  let changed =
    note !== row.note ||
    category !== row.category_id ||
    kind !== row.kind ||
    ignoredAt !== row.ignored_at
  if (changed)
    await db.runAsync(
      `UPDATE transactions SET note=?,category_id=?,kind=?,direction=?,
    account_id=?,counterparty_account_id=?,account_last4=?,counterparty_last4=?,ignored_at=?,updated_at=? WHERE id=?`,
      note,
      category,
      kind,
      kind === 'unknown' ? row.direction : classified.direction,
      classified.accountId,
      classified.counterpartyAccountId,
      classified.accountLast4,
      classified.counterpartyLast4,
      ignoredAt,
      nowIso(),
      row.id,
    )
  const labelsBefore = await db.getAllAsync<{ label_id: string }>(
    'SELECT label_id FROM transaction_labels WHERE transaction_id=? ORDER BY label_id',
    row.id,
  )
  let labelsOverridden = false
  const retainedIds = new Set<string>()
  if (state?.override_labels_json) {
    try {
      const labels = JSON.parse(state.override_labels_json) as unknown
      // Read early development snapshots; new selections use stable label IDs.
      if (Array.isArray(labels) && labels.every((label) => typeof label === 'string')) {
        await replaceTransactionLabels(db, row.id, labels)
        labelsOverridden = true
      } else if (labels && typeof labels === 'object') {
        const selection = labels as { overrideIds?: unknown; retainedIds?: unknown }
        const ids = selection.overrideIds ?? selection.retainedIds
        if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) {
          labelsOverridden = selection.overrideIds !== undefined
          if (!labelsOverridden) for (const id of ids) retainedIds.add(id)
          if (labelsOverridden)
            await db.runAsync('DELETE FROM transaction_labels WHERE transaction_id=?', row.id)
          for (const id of ids)
            await db.runAsync(
              'INSERT OR IGNORE INTO transaction_labels (transaction_id,label_id) SELECT ?,id FROM labels WHERE id=?',
              row.id,
              id,
            )
        }
      }
    } catch {
      /* Damaged optional metadata must not alter the ledger. */
    }
  }
  const automaticLabelIds = new Set<string>()
  if (!labelsOverridden) {
    for (const id of result.labelIds ?? []) automaticLabelIds.add(id)
    if (result.labelName) {
      await ensureLabel(db, result.labelName)
      const ruleLabel = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM labels WHERE name=? COLLATE NOCASE',
        result.labelName,
      )
      if (ruleLabel) automaticLabelIds.add(ruleLabel.id)
    }
    const previousIds = new Set<string>()
    try {
      const previous = JSON.parse(state?.result_json ?? '{}') as { appliedLabelIds?: unknown }
      if (Array.isArray(previous.appliedLabelIds))
        for (const id of previous.appliedLabelIds) if (typeof id === 'string') previousIds.add(id)
    } catch {
      /* Older snapshots can still identify their single rule label below. */
    }
    if (state?.applied_label) {
      const oldRuleLabel = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM labels WHERE name=? COLLATE NOCASE',
        state.applied_label,
      )
      if (oldRuleLabel) previousIds.add(oldRuleLabel.id)
    }
    for (const id of previousIds)
      if (!automaticLabelIds.has(id) && !retainedIds.has(id)) {
        await db.runAsync(
          'DELETE FROM transaction_labels WHERE transaction_id=? AND label_id=?',
          row.id,
          id,
        )
      }
    for (const id of automaticLabelIds)
      await db.runAsync(
        'INSERT OR IGNORE INTO transaction_labels (transaction_id,label_id) SELECT ?,id FROM labels WHERE id=?',
        row.id,
        id,
      )
  }
  const labelsAfter = await db.getAllAsync<{ label_id: string }>(
    'SELECT label_id FROM transaction_labels WHERE transaction_id=? ORDER BY label_id',
    row.id,
  )
  changed = changed || JSON.stringify(labelsBefore) !== JSON.stringify(labelsAfter)
  await db.runAsync(
    `INSERT INTO sms_enrichments
    (message_id, merchant_id, merchant_key, catalogue_version, result_json, applied_note, applied_category_id, applied_label, base_kind,base_ignored_at,updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(message_id) DO UPDATE SET merchant_id=excluded.merchant_id, merchant_key=excluded.merchant_key,
      catalogue_version=excluded.catalogue_version, result_json=excluded.result_json, applied_note=excluded.applied_note,
      applied_category_id=excluded.applied_category_id, applied_label=excluded.applied_label,
      base_kind=excluded.base_kind,base_ignored_at=excluded.base_ignored_at,updated_at=excluded.updated_at`,
    messageId,
    result.merchantId ?? null,
    result.merchantKey ?? null,
    MERCHANT_CATALOG_VERSION,
    JSON.stringify({
      ...result,
      appliedKind: kind,
      appliedIgnoredAt: ignoredAt,
      appliedLabelIds: [...automaticLabelIds],
      fields: {
        ...result.fields,
        ...(labelsOverridden
          ? {
              label: {
                source: 'edit',
                id: messageId,
                confidence: 'high',
                reason: 'Your label selection for this transaction',
              },
            }
          : {}),
      },
    }),
    note,
    category,
    result.labelName,
    baseKind,
    baseIgnoredAt,
    nowIso(),
  )
  return changed
}

let refreshing = false

/** Apply eligible preferences in place; never rebuild or automatically confirm transactions. */
export async function refreshSmsEnrichment(): Promise<boolean> {
  if (refreshing) return false
  refreshing = true
  try {
    const db = await getDb()
    let changed = false
    await db.withExclusiveTransactionAsync(async (txn) => {
      changed = await refreshSmsEnrichmentInTransaction(txn)
    })
    return changed
  } finally {
    refreshing = false
  }
}

/** Also used inside an editor save so the preference and past updates commit atomically. */
export async function refreshSmsEnrichmentInTransaction(txn: SQLiteDatabase): Promise<boolean> {
  let changed = false
  const rows = await txn.getAllAsync<
    ProjectionRow & {
      primary_message_id: string
      message_id: string
      sender: string
      body: string
      parsed_json: string | null
    }
  >(
    `SELECT t.*, m.message_id, e.sender, e.body, e.parsed_json,
      COALESCE((SELECT message_id FROM sms_messages WHERE transaction_id=t.id AND message_id=t.origin_ref),
        (SELECT m2.message_id FROM sms_messages m2 JOIN sms_events e2 ON e2.message_id=m2.message_id
         WHERE m2.transaction_id=t.id ORDER BY e2.received_at, m2.message_id LIMIT 1)) AS primary_message_id
     FROM transactions t JOIN sms_messages m ON m.transaction_id=t.id
     JOIN sms_events e ON e.message_id=m.message_id
     LEFT JOIN sms_enrichments s ON s.message_id=m.message_id
     WHERE t.origin='sms' AND (s.message_id IS NULL OR s.catalogue_version <> ?)
     ORDER BY CASE WHEN t.origin_ref=m.message_id THEN 0 ELSE 1 END, e.received_at, m.message_id`,
    MERCHANT_CATALOG_VERSION,
  )
  const rules = await loadSmsRules(txn)
  const handled = new Set<string>()
  for (const row of rows) {
    const parsed = readParsedEvent(row.parsed_json, row.sender, row.body)
    const facts = enrichmentFacts(parsed, row.sender, row.body)
    if (!facts) continue
    const state = await txn.getFirstAsync<EnrichmentRow>(
      'SELECT * FROM sms_enrichments WHERE message_id=?',
      row.message_id,
    )
    const result = await messageEnrichment(
      txn,
      row.message_id,
      { ...facts, kind: state?.base_kind ?? row.kind },
      rules,
    )
    // A paired transaction has several source messages. Only its primary leg
    // controls presentation; retain the other legs' evidence without rewriting it.
    if (!handled.has(row.id) && row.message_id === row.primary_message_id) {
      changed = (await applyEnrichmentProjection(txn, row.id, row.message_id, result)) || changed
      handled.add(row.id)
    } else {
      await recordSecondaryEnrichment(txn, row.message_id, result)
    }
  }
  return changed
}

export async function loadTransactionEnrichments(
  db: SQLiteDatabase,
  ids: string[],
): Promise<Map<string, TransactionEnrichment>> {
  if (ids.length === 0) return new Map()
  const rows = await db.getAllAsync<{
    transaction_id: string
    merchant: string | null
    merchant_id: string | null
    merchant_key: string | null
    result_json: string
    remembered: number
  }>(
    `SELECT m.transaction_id, t.merchant, s.merchant_id, s.merchant_key, s.result_json,
       EXISTS(SELECT 1 FROM merchant_preference_revisions p WHERE p.merchant_key=s.merchant_key) AS remembered
     FROM sms_messages m JOIN sms_enrichments s ON s.message_id=m.message_id
     JOIN sms_events e ON e.message_id=m.message_id
     JOIN transactions t ON t.id=m.transaction_id
     WHERE t.id IN (${ids.map(() => '?').join(',')})
     ORDER BY CASE WHEN t.origin_ref=m.message_id THEN 0 ELSE 1 END, e.received_at, m.message_id`,
    ...ids,
  )
  const map = new Map<string, TransactionEnrichment>()
  for (const row of rows) {
    if (map.has(row.transaction_id)) continue
    try {
      const result = JSON.parse(row.result_json) as SmsEnrichment
      map.set(row.transaction_id, {
        merchantId: row.merchant_id,
        merchantKey: row.merchant_key,
        merchantName:
          MERCHANT_CATALOG.find((entry) => entry.id === row.merchant_id)?.name ?? row.merchant,
        sourceDirection: result.sourceDirection,
        fields: result.fields,
        remembered: Boolean(row.remembered),
      })
    } catch {
      /* Original transaction data remains available. */
    }
  }
  return map
}

export type SaveEnrichmentOptions = {
  rememberMerchant?: boolean
  /** Fields the preference remembers; every field when omitted. */
  rememberFields?: readonly RememberField[]
  applyToPast?: boolean
  pinSelections?: boolean
}

/** Record only fields changed by a person, never learn from automatic outputs. */
export async function rememberTransactionEdits(
  db: SQLiteDatabase,
  before: { note: string | null; category_id: string | null; labels: string[] },
  row: ManualTransaction,
  categoryId: string | null,
  options: SaveEnrichmentOptions,
): Promise<{ preferenceRevisionId: number | null }> {
  let preferenceRevisionId: number | null = null
  const messages = await db.getAllAsync<{ message_id: string }>(
    `SELECT m.message_id FROM sms_messages m
    JOIN transactions t ON t.id=m.transaction_id JOIN sms_events e ON e.message_id=m.message_id
    WHERE m.transaction_id=? ORDER BY CASE WHEN t.origin_ref=m.message_id THEN 0 ELSE 1 END, e.received_at, m.message_id`,
    row.id,
  )
  const labels = row.labels.length
    ? await db.getAllAsync<{ id: string }>(
        `SELECT id FROM labels WHERE name COLLATE NOCASE IN (${row.labels.map(() => '?').join(',')})`,
        ...row.labels,
      )
    : []
  for (const message of messages) {
    const state = await db.getFirstAsync<EnrichmentRow>(
      'SELECT * FROM sms_enrichments WHERE message_id=?',
      message.message_id,
    )
    if (!state) continue
    await db.runAsync(
      `UPDATE sms_enrichments SET
      override_name=CASE WHEN ? THEN ? ELSE override_name END,
      name_set=CASE WHEN ? THEN 1 ELSE name_set END,
      override_category_id=CASE WHEN ? THEN ? ELSE override_category_id END,
      category_set=CASE WHEN ? THEN 1 ELSE category_set END,
      override_labels_json=CASE WHEN ? THEN ? ELSE override_labels_json END,
      override_kind=?,override_ignored=?, catalogue_version=0, updated_at=? WHERE message_id=?`,
      options.pinSelections || before.note !== (row.note || null) ? 1 : 0,
      row.note || null,
      options.pinSelections || before.note !== (row.note || null) ? 1 : 0,
      options.pinSelections || before.category_id !== categoryId ? 1 : 0,
      categoryId,
      options.pinSelections || before.category_id !== categoryId ? 1 : 0,
      options.pinSelections ||
        JSON.stringify([...before.labels].sort()) !== JSON.stringify([...row.labels].sort())
        ? 1
        : 0,
      JSON.stringify({ overrideIds: labels.map((label) => label.id) }),
      row.kind,
      row.ignored ? 1 : 0,
      nowIso(),
      message.message_id,
    )
    if (
      message.message_id === messages[0]?.message_id &&
      options.rememberMerchant !== undefined &&
      state.merchant_key
    ) {
      if (options.rememberMerchant) {
        const event = await db.getFirstAsync<{
          sender: string
          body: string
          parsed_json: string | null
        }>('SELECT sender,body,parsed_json FROM sms_events WHERE message_id=?', message.message_id)
        const direction = merchantPreferenceDirection(event, row.direction)
        preferenceRevisionId = await saveMerchantPreference(
          db,
          state.merchant_key,
          direction,
          row,
          categoryId,
          labels.map((label) => label.id),
          options.applyToPast === true,
          options.rememberFields,
        )
      } else
        await db.runAsync(
          'DELETE FROM merchant_preference_revisions WHERE merchant_key=?',
          state.merchant_key,
        )
      await db.runAsync(
        'UPDATE sms_enrichments SET catalogue_version=0 WHERE merchant_key=?',
        state.merchant_key,
      )
    }
  }
  return { preferenceRevisionId }
}

export async function undoMerchantPreference(revisionId: number): Promise<void> {
  const db = await getDb()
  await db.withExclusiveTransactionAsync(async (txn) => {
    const revision = await txn.getFirstAsync<{ merchant_key: string }>(
      'SELECT merchant_key FROM merchant_preference_revisions WHERE id=?',
      revisionId,
    )
    if (!revision) return
    await txn.runAsync(
      'DELETE FROM merchant_preference_revision_labels WHERE revision_id=?',
      revisionId,
    )
    await txn.runAsync('DELETE FROM merchant_preference_revisions WHERE id=?', revisionId)
    await txn.runAsync(
      'UPDATE sms_enrichments SET catalogue_version=0 WHERE merchant_key=?',
      revision.merchant_key,
    )
    await refreshSmsEnrichmentInTransaction(txn)
  })
}
