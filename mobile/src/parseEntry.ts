import { parseRupeesToPaise } from './format'

/**
 * Parse free-form entry like:
 *   "500 travel" | "shopping 453.15" | "drinks 1000 food"
 * Amount = first token that looks like money; remaining tokens = label words.
 */
export function parseEntryInput(raw: string): {
  amountPaise: number | null
  labelTokens: string[]
} {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === 0) {
    return { amountPaise: null, labelTokens: [] }
  }

  let amountIndex = -1
  let amountPaise: number | null = null
  for (let i = 0; i < tokens.length; i++) {
    const paise = parseRupeesToPaise(tokens[i]!)
    if (paise !== null && paise > 0) {
      amountIndex = i
      amountPaise = paise
      break
    }
  }

  const labelTokens = tokens
    .filter((_, i) => i !== amountIndex)
    .map((t) => normalizeLabel(t))
    .filter(Boolean)

  return { amountPaise, labelTokens }
}

/** Lowercase, trim, collapse internal spaces for label keys. */
export function normalizeLabel(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Filter label chips by the last non-amount word the user is typing.
 * Empty / ends with space → show all labels.
 */
export function filterLabels(allLabels: string[], input: string): string[] {
  if (input === '' || input.endsWith(' ')) return allLabels

  const trailing = input.match(/(\S+)$/)
  if (!trailing) return allLabels

  const last = trailing[1]!
  if (parseRupeesToPaise(last) !== null) return allLabels

  const needle = normalizeLabel(last)
  if (!needle) return allLabels
  return allLabels.filter((label) => label.includes(needle))
}
