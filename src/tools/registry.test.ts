import { describe, expect, it } from 'vitest'
import { TOOL_IDS, TOOL_META, TOOL_ORDER, TOOL_PATHS, isToolId } from '@/tools/registry'
import { TOOL_PAGES } from '@/tools/routes'
import { tools } from '@/tools/catalog'
import { TOOL_STORAGE_ENTRIES } from '@/lib/tool-storage-registry'

describe('tool registry consistency', () => {
  it('has meta, path, page, SEO fields, and storage for every ToolId', () => {
    for (const id of TOOL_IDS) {
      const meta = TOOL_META[id]
      expect(meta?.id).toBe(id)
      expect(TOOL_PATHS[id]).toBe(`/tools/${id}`)
      expect(TOOL_PAGES[id]).toBeDefined()
      expect(TOOL_STORAGE_ENTRIES.some((e) => e.id === id)).toBe(true)
      expect(meta.seoTitle.length).toBeGreaterThan(10)
      expect(meta.seoTitle).toContain('Finpal')
      expect(meta.seoDescription.length).toBeGreaterThan(40)
    }
  })

  it('uses unique seoTitle and seoDescription per tool', () => {
    const titles = TOOL_ORDER.map((id) => TOOL_META[id].seoTitle)
    const descriptions = TOOL_ORDER.map((id) => TOOL_META[id].seoDescription)
    expect(new Set(titles).size).toBe(TOOL_ORDER.length)
    expect(new Set(descriptions).size).toBe(TOOL_ORDER.length)
  })

  it('catalog tools match registry order', () => {
    expect(tools.map((t) => t.id)).toEqual([...TOOL_ORDER])
  })

  it('isToolId narrows known ids only', () => {
    expect(isToolId('income-tax')).toBe(true)
    expect(isToolId('not-a-tool')).toBe(false)
  })
})
