/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const SCREENS = fileURLToPath(new URL('../screens/', import.meta.url))

/**
 * Screens take colors from the palette and sizes from `theme.ts`. A line that
 * must stay raw (a brand color, a value tied to other geometry) says why with
 * `// design-exempt: <reason>`.
 */
const RULES: { name: string; pattern: RegExp }[] = [
  { name: 'hex color', pattern: /['"]#[0-9a-fA-F]{3,8}['"]/ },
  { name: 'raw fontSize', pattern: /\bfontSize:\s*\d/ },
  { name: 'raw borderRadius', pattern: /\bborderRadius:\s*[1-9]/ },
]

function violations(): string[] {
  const found: string[] = []
  for (const file of readdirSync(SCREENS).filter((f) => f.endsWith('.tsx'))) {
    const lines = readFileSync(join(SCREENS, file), 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (line.includes('design-exempt')) return
      for (const rule of RULES) {
        if (rule.pattern.test(line)) found.push(`${file}:${i + 1} ${rule.name}: ${line.trim()}`)
      }
    })
  }
  return found
}

it('keeps raw colors and sizes out of screens', () => {
  expect(violations()).toEqual([])
})
