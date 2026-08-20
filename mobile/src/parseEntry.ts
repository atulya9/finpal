import { parseRupeesToPaise } from './format'

/**
 * Parse free-form entry like:
 *   "500 coffee" | "shopping 453.15" | "500 coffee .food" | ".travel 200"
 * Amount = first token that looks like money.
 * Note = remaining tokens that do not start with `.`.
 * Category = last token that starts with `.` (optional shortcut; chips are primary).
 *   ".food" → food
 *   ".food.delivery" → food.delivery
 *   ".food." → food.
 *   "." alone is not a category yet.
 */
export function parseEntryInput(raw: string): {
  amountPaise: number | null
  category: string | null
  noteTokens: string[]
} {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === 0) {
    return { amountPaise: null, category: null, noteTokens: [] }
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

  let category: string | null = null
  const noteTokens: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (i === amountIndex) continue
    const token = tokens[i]!
    if (token.startsWith('.')) {
      const name = parseCategoryToken(token)
      if (name) category = name
      continue
    }
    noteTokens.push(token)
  }

  return { amountPaise, category, noteTokens }
}

/**
 * Category draft: token starts with `.`.
 * Strips exactly one leading `.`; later dots stay in the name.
 */
export function parseCategoryToken(raw: string): string | null {
  if (!raw.startsWith('.')) return null
  const name = normalizeName(raw.slice(1))
  return name.length > 0 ? name : null
}

/** Drop `.category` tokens so the field can stay amount + note. */
export function stripCategoryTokens(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !token.startsWith('.'))
    .join(' ')
}

/** Trim and collapse internal spaces. Case is preserved. */
export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

export function namesMatch(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0
}

/**
 * Filter chips only while the trailing token starts with `.`.
 * `.` or empty/space → all categories. Otherwise match the name after `.`.
 */
export function filterCategories(
  allCategories: string[],
  input: string,
): string[] {
  if (input === '' || input.endsWith(' ')) return allCategories

  const trailing = input.match(/(\S+)$/)
  if (!trailing) return allCategories

  const last = trailing[1]!
  if (!last.startsWith('.')) return allCategories

  const needle = normalizeName(last.slice(1))
  if (!needle) return allCategories
  const lower = needle.toLocaleLowerCase()
  return allCategories.filter((name) =>
    name.toLocaleLowerCase().includes(lower),
  )
}
