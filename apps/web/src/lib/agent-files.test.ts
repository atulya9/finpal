import { describe, expect, it } from 'vitest'
import { GUIDES } from '@/guides/registry'
import { TOOL_META, TOOL_ORDER } from '@/tools/registry'
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildToolsCatalog,
  buildToolsJson,
} from '@/lib/agent-files'
import { SITE_ORIGIN } from '@/lib/site'

describe('buildLlmsTxt', () => {
  it('lists every tool with absolute production URLs', () => {
    const txt = buildLlmsTxt()
    expect(txt).toContain('# Finpal')
    expect(txt).toContain(SITE_ORIGIN)
    expect(txt).toContain('on-device')
    expect(txt).toContain('localStorage')
    expect(txt).toContain('not tax')
    for (const id of TOOL_ORDER) {
      const meta = TOOL_META[id]
      expect(txt).toContain(absoluteLink(meta.path))
      expect(txt).toContain(meta.name)
    }
    for (const guide of GUIDES) {
      expect(txt).toContain(absoluteLink(guide.path))
      expect(txt).toContain(guide.title)
    }
    expect(txt).toContain(absoluteLink('/salary'))
    expect(txt).toContain(`${SITE_ORIGIN}/llms-full.txt`)
    expect(txt).toContain(`${SITE_ORIGIN}/tools.json`)
  })
})

describe('buildLlmsFullTxt', () => {
  it('includes Phase C intro paragraphs and cover lists per tool', () => {
    const txt = buildLlmsFullTxt()
    expect(txt).toContain('## Income tax calculator')
    expect(txt).toContain('old and new regimes')
    expect(txt).toContain(TOOL_META.hra.name)
    expect(txt).toContain('Does not cover:')
    expect(txt).toContain(absoluteLink(TOOL_META.fire.path))
  })
})

describe('buildToolsCatalog / buildToolsJson', () => {
  it('matches TOOL_ORDER and includes required fields', () => {
    const catalog = buildToolsCatalog()
    expect(catalog.tools.map((t) => t.id)).toEqual([...TOOL_ORDER])
    expect(catalog.url).toBe(`${SITE_ORIGIN}/`)
    for (const tool of catalog.tools) {
      const meta = TOOL_META[tool.id]
      expect(tool.path).toBe(meta.path)
      expect(tool.url).toBe(`${SITE_ORIGIN}${meta.path}`)
      expect(tool.name).toBe(meta.name)
      expect(tool.category).toBe(meta.category)
      expect(tool.description).toBe(meta.description)
    }
  })

  it('emits valid JSON with trailing newline', () => {
    const raw = buildToolsJson()
    expect(raw.endsWith('\n')).toBe(true)
    const parsed = JSON.parse(raw) as { tools: unknown[] }
    expect(parsed.tools).toHaveLength(TOOL_ORDER.length)
  })
})

function absoluteLink(path: string): string {
  return `${SITE_ORIGIN}${path}`
}
