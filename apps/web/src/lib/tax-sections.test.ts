import { describe, expect, it } from 'vitest'
import { act2025Label, isAct1961Section } from '@finpal/shared'

/**
 * Copy shows old and new sections together, e.g. `§80C (now s.123)` or `(§74, now s.111)`.
 * Every such pair in website source must agree with ACT_1961_TO_2025 in @finpal/shared,
 * which was checked against the Income-tax Act, 2025 as amended by the Finance Act, 2026.
 */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

/** A 1961 section: always starts with a digit, e.g. `80C`, `80CCD(1B)`, `10(13A)`. */
const OLD = String.raw`\d[0-9A-Z]*(?:\([0-9a-zA-Z]+\))*`
const NEW = String.raw`s\.\d+(?:\([0-9a-z]+\))*|Sch\. III \(\d+\)`
const NEWS = String.raw`(?:${NEW})(?: / (?:${NEW}))*`
/**
 * One or more old sections, then the new ones. Covers `§80C (now s.123)`, `(§74, now s.111)`,
 * `§80DD / §80DDB (now s.127 / s.128)`, `§44AD / §44ADA / §44AE, now s.58` and
 * `§§70/74 (now s.108 / s.111)`. Case-insensitive, so `Now S.123` is still checked (and fails).
 */
const REF = new RegExp(String.raw`§§?(${OLD}(?: ?/ ?§?${OLD})*)(?: \(|, )now (${NEWS})`, 'gi')
/** `use §80TTB instead (both now s.153)`: the two § references before it on the same line. */
const BOTH = new RegExp(String.raw`\(both now (${NEWS})\)`, 'gi')
const OLD_IN_TEXT = new RegExp(String.raw`§§?(${OLD})`, 'gi')

/** Pairs olds with news position by position, or every old with one shared new. */
function zip(olds: string[], nows: string[], where: string): { old: string; now: string }[] {
  if (nows.length !== 1) expect(nows.length, where).toBe(olds.length)
  return olds.map((old, i) => ({ old, now: nows.length === 1 ? nows[0] : nows[i] }))
}

function annotatedPairs(text: string): { old: string; now: string }[] {
  const refs = [...text.matchAll(REF)].flatMap((m) =>
    zip(
      m[1].split('/').map((o) => o.trim().replace(/^§/, '')),
      m[2].split(' / '),
      m[0],
    ),
  )
  const boths = [...text.matchAll(BOTH)].flatMap((m) => {
    const lineStart = text.lastIndexOf('\n', m.index) + 1
    const before = [...text.slice(lineStart, m.index).matchAll(OLD_IN_TEXT)].map((o) => o[1])
    expect(before.length, `${m[0]} needs two § references before it`).toBeGreaterThanOrEqual(2)
    return zip(before.slice(-2), m[1].split(' / '), m[0])
  })
  return [...refs, ...boths]
}

describe('old → new section references in copy (#251)', () => {
  const pairs = Object.entries(SOURCES).flatMap(([file, text]) =>
    annotatedPairs(text).map((pair) => ({ file, ...pair })),
  )

  it('finds the annotated references', () => {
    expect(pairs.length).toBeGreaterThan(40)
  })

  it('every annotated reference matches the verified map', () => {
    const bad = pairs
      .filter(({ old, now }) => !isAct1961Section(old) || now !== act2025Label(old))
      .map(({ file, old, now }) => `${file}: §${old} (now ${now})`)
    expect(bad).toEqual([])
  })

  it('catches a wrong number in every citation form the copy uses', () => {
    const wrong = (text: string) =>
      annotatedPairs(text).filter(
        ({ old, now }) => !isAct1961Section(old) || now !== act2025Label(old),
      )
    expect(wrong('§80C (now s.124)')).toHaveLength(1)
    expect(wrong('(§74, now s.112)')).toHaveLength(1)
    expect(wrong('§80DD / §80DDB (now s.127 / s.129)')).toHaveLength(1)
    expect(wrong('§44AD / §44ADA / §44AE, now s.59')).toHaveLength(3)
    expect(wrong('§44AD / §44ADA / §44AE (now s.58)')).toHaveLength(0)
    expect(wrong('§§70/74 (now s.108 / s.112)')).toHaveLength(1)
    expect(wrong('§§70/74, now s.108 / s.111')).toHaveLength(0)
    expect(wrong('use §80TTB instead of §80TTA (both now s.154)')).toHaveLength(2)
    expect(wrong('§80C (Now S.124)')).toHaveLength(1)
  })

  it('no copy says "Section 80C" or "u/s" any more (use §80C)', () => {
    for (const [file, text] of Object.entries(SOURCES)) {
      // Comments are not copy. SEO titles / meta descriptions keep search wording on purpose.
      const code = text
        .replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
        .replace(/seo(?:Title|Description):\s*'[^']*'/g, '')
      expect(code.match(/\b(?:sections? |u\/s ?)\d+[a-z]*/gi), file).toBeNull()
    }
  })
})
