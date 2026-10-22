import { activeMerchants, resolveDateRange } from './evaluate'
import { soleChoice, type Filter } from './types'

const PURPOSE_PARAMS = ['spend', 'income', 'transfer', 'credit', 'income', 'spend']

function purposeCase(alias: string): string {
  return `(CASE WHEN ${alias}.kind IN (?, ?, ?) THEN ${alias}.kind WHEN ${alias}.direction = ? THEN ? ELSE ? END)`
}

const ALIAS = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * `COLLATE NOCASE` folds ASCII only, while the evaluator's `namesMatch` folds all case.
 * Catalog names are unique under `namesMatch`, and facets carry catalog names, so the two agree in practice.
 */
function orNoCase(column: string, count: number): string {
  return Array.from({ length: count }, () => `${column} = ? COLLATE NOCASE`).join(
    ' OR ',
  )
}

/**
 * Parameterized WHERE fragment over `transactions <alias>`.
 * No joins: categories and labels are reached with EXISTS.
 * An empty filter is `1 = 1`. Values are never interpolated.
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
      `(${alias}.account_id IN (${marks}) OR ${alias}.counterparty_account_id IN (${marks}))`,
    )
    params.push(...filter.accountIds, ...filter.accountIds)
  }

  if (filter.categoryNames && filter.categoryNames.length > 0) {
    clauses.push(
      `EXISTS (SELECT 1 FROM categories filter_cat WHERE filter_cat.id = ${alias}.category_id AND (${orNoCase('filter_cat.name', filter.categoryNames.length)}))`,
    )
    params.push(...filter.categoryNames)
  }

  if (filter.labelNames && filter.labelNames.length > 0) {
    clauses.push(
      `EXISTS (SELECT 1 FROM transaction_labels filter_tl JOIN labels filter_lbl ON filter_lbl.id = filter_tl.label_id WHERE filter_tl.transaction_id = ${alias}.id AND (${orNoCase('filter_lbl.name', filter.labelNames.length)}))`,
    )
    params.push(...filter.labelNames)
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
