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

const OLD = String.raw`[0-9A-Z]+(?:\([0-9a-zA-Z]+\))*`
const NEW = String.raw`s\.\d+(?:\([0-9a-z]+\))*|Sch\. III \(\d+\)`
/** `§80C (now s.123)`, `(§74, now s.111)`. Not followed by ` /`, which is a list. */
const PAIR = new RegExp(String.raw`(?<!/ )§(${OLD})(?: \(|, )now (${NEW})(?! /)`, 'g')
/** `§80DD / §80DDB (now s.127 / s.128)`: matched position by position. */
const LIST = new RegExp(
  String.raw`((?:§(?:${OLD}) / )+§(?:${OLD})) \(now ((?:(?:${NEW}) / )+(?:${NEW}))\)`,
  'g',
)

function annotatedPairs(text: string): { old: string; now: string }[] {
  const singles = [...text.matchAll(PAIR)].map((m) => ({ old: m[1], now: m[2] }))
  const lists = [...text.matchAll(LIST)].flatMap((m) => {
    const olds = m[1].split(' / ').map((o) => o.slice(1))
    const nows = m[2].split(' / ')
    expect(nows.length, m[0]).toBe(olds.length)
    return olds.map((old, i) => ({ old, now: nows[i] }))
  })
  return [...singles, ...lists]
}

describe('old → new section references in copy (#251)', () => {
  const pairs = Object.entries(SOURCES).flatMap(([file, text]) =>
    annotatedPairs(text).map((pair) => ({ file, ...pair })),
  )

  it('finds the annotated references', () => {
    expect(pairs.length).toBeGreaterThan(40)
  })

  it('every annotated reference matches the verified map', () => {
    for (const { file, old, now } of pairs) {
      expect(isAct1961Section(old), `${file}: §${old} is not in ACT_1961_TO_2025`).toBe(true)
      if (isAct1961Section(old)) expect(now, `${file}: §${old}`).toBe(act2025Label(old))
    }
  })

  it('no copy says "Section 80C" or "u/s" any more (use §80C)', () => {
    for (const [file, text] of Object.entries(SOURCES)) {
      // Comments are not copy. SEO titles / meta descriptions keep search wording on purpose.
      const code = text
        .replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
        .replace(/seo(?:Title|Description):\s*'[^']*'/g, '')
      expect(code.match(/\b(?:Sections? |u\/s )\d+[A-Z]*/g), file).toBeNull()
    }
  })
})
