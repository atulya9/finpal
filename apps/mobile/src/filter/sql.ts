import { activeMerchants, resolveDateRange } from './evaluate'
import { UNCATEGORIZED_ID, soleChoice, type Filter } from './types'

const PURPOSE_PARAMS = ['spend', 'income', 'transfer', 'credit', 'income', 'spend']

function purposeCase(alias: string): string {
  return `(CASE WHEN ${alias}.kind IN (?, ?, ?) THEN ${alias}.kind WHEN ${alias}.direction = ? THEN ? ELSE ? END)`
}

const ALIAS = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * Parameterized WHERE fragment over `transactions <alias>`.
 * No joins. An empty filter is `1 = 1`. Values are never interpolated.
 */
export function buildFilterSql(
  filter: Filter,
  now = new Date(),
  alias = 't',
): { where: string; params: (string | number)[] } {
  if (!ALIAS.test(alias)) throw new Error(`Invalid table alias: ${alias}`)
  const clauses: string[] = []
  const params: (string | number)[] = []

  if (filter.date) {
    const { from, to } = resolveDateRange(filter.date, now)
    clauses.push(`${alias}.received_at >= ? AND ${alias}.received_at < ?`)
    params.push(from.toISOString(), to.toISOString())
  }

  if (filter.kinds && filter.kinds.length > 0) {
    const marks = filter.kinds.map(() => '?').join(', ')
    clauses.push(`${purposeCase(alias)} IN (${marks})`)
    params.push(...PURPOSE_PARAMS, ...filter.kinds)
  }

  if (filter.accountIds && filter.accountIds.length > 0) {
    const marks = filter.accountIds.map(() => '?').join(', ')
    clauses.push(
      `(${alias}.account_id IN (${marks}) OR (${alias}.kind = ? AND ${alias}.counterparty_account_id IN (${marks})))`,
    )
    params.push(...filter.accountIds, 'transfer', ...filter.accountIds)
  }

  if (filter.categoryIds && filter.categoryIds.length > 0) {
    const ids = filter.categoryIds.filter((id) => id !== UNCATEGORIZED_ID)
    const parts: string[] = []
    if (ids.length > 0) parts.push(`${alias}.category_id IN (${ids.map(() => '?').join(', ')})`)
    if (ids.length < filter.categoryIds.length) parts.push(`${alias}.category_id IS NULL`)
    clauses.push(parts.length > 1 ? `(${parts.join(' OR ')})` : parts[0]!)
    params.push(...ids)
  }

  if (filter.labelIds && filter.labelIds.length > 0) {
    const marks = filter.labelIds.map(() => '?').join(', ')
    clauses.push(
      `EXISTS (SELECT 1 FROM transaction_labels filter_tl WHERE filter_tl.transaction_id = ${alias}.id AND filter_tl.label_id IN (${marks}))`,
    )
    params.push(...filter.labelIds)
  }

  const merchants = activeMerchants(filter)
  if (merchants.length > 0) {
    const parts: string[] = []
    for (const match of merchants) {
      if (match.op === 'is') {
        parts.push(`lower(trim(${alias}.merchant)) = lower(?)`)
      } else {
        parts.push(`instr(lower(${alias}.merchant), lower(?))`)
      }
      params.push(match.value)
    }
    clauses.push(`(${parts.join(' OR ')})`)
  }

  const amount = filter.amount
  if (amount) {
    if (amount.minPaise != null) {
      clauses.push(`${alias}.amount_paise >= ?`)
      params.push(amount.minPaise)
    }
    if (amount.maxPaise != null) {
      clauses.push(`${alias}.amount_paise <= ?`)
      params.push(amount.maxPaise)
    }
    if (amount.lessThanPaise != null) {
      clauses.push(`${alias}.amount_paise < ?`)
      params.push(amount.lessThanPaise)
    }
    if (amount.greaterThanPaise != null) {
      clauses.push(`${alias}.amount_paise > ?`)
      params.push(amount.greaterThanPaise)
    }
    if (amount.isPaise != null) {
      clauses.push(`${alias}.amount_paise = ?`)
      params.push(amount.isPaise)
    }
  }

  if (filter.instruments && filter.instruments.length > 0) {
    const marks = filter.instruments.map(() => '?').join(', ')
    clauses.push(`${alias}.instrument IN (${marks})`)
    params.push(...filter.instruments)
  }

  const ignored = soleChoice(filter.ignored)
  if (ignored === 'active') clauses.push(`${alias}.ignored_at IS NULL`)
  else if (ignored === 'ignored') clauses.push(`${alias}.ignored_at IS NOT NULL`)

  const review = soleChoice(filter.review)
  if (review === 'confirmed') clauses.push(`${alias}.confirmed_at IS NOT NULL`)
  else if (review === 'pending') clauses.push(`${alias}.confirmed_at IS NULL`)

  if (clauses.length === 0) return { where: '1 = 1', params }
  return { where: clauses.join(' AND '), params }
}
