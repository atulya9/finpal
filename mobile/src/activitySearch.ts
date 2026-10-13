import {
  formatPaiseAsInr,
  formatPaiseForInput,
  parseRupeesToPaise,
} from './format'
import type { ManualTransaction } from './types'

/** Case-insensitive substring; empty needle does not match. */
function includesFold(haystack: string, needle: string): boolean {
  if (!needle) return false
  return haystack.toLocaleLowerCase('en-IN').includes(needle)
}

function amountMatches(amountPaise: number, token: string): boolean {
  const parsed = parseRupeesToPaise(token)
  if (parsed !== null && parsed === amountPaise) return true

  const needle = token.replace(/[₹\s]/g, '').toLocaleLowerCase('en-IN')
  if (!needle || !/^[0-9,.]+$/.test(needle)) return false

  const compactNeedle = needle.replace(/,/g, '')
  const typed = formatPaiseForInput(amountPaise)
  if (typed.startsWith(compactNeedle)) return true

  const grouped = formatPaiseAsInr(amountPaise).replace(/[₹-]/g, '')
  return grouped.startsWith(needle)
}

function tokenMatches(item: ManualTransaction, token: string): boolean {
  const needle = token.toLocaleLowerCase('en-IN')
  if (includesFold(item.note, needle)) return true
  if (item.merchant && includesFold(item.merchant, needle)) return true
  if (includesFold(item.category, needle)) return true
  if (includesFold(item.accountName, needle)) return true
  if (item.accountInstitution && includesFold(item.accountInstitution, needle)) {
    return true
  }
  if (includesFold(item.counterpartyAccountName, needle)) return true
  if (
    item.counterpartyAccountInstitution &&
    includesFold(item.counterpartyAccountInstitution, needle)
  ) {
    return true
  }
  for (const label of item.labels) {
    if (includesFold(label, needle)) return true
  }
  return amountMatches(item.amountPaise, token)
}

/** True when every whitespace token hits note, category, account, a label, or amount. */
export function transactionMatchesSearch(
  item: ManualTransaction,
  query: string,
): boolean {
  const tokens = query.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  return tokens.every((token) => tokenMatches(item, token))
}
