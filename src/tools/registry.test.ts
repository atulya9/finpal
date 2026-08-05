import { describe, expect, it } from 'vitest'
import { TOOL_IDS, TOOL_META, TOOL_ORDER, TOOL_PATHS, isToolId } from '@/tools/registry'
import { TOOL_PAGES } from '@/tools/routes'
import { tools } from '@/tools/catalog'
import { TOOL_STORAGE_ENTRIES } from '@/lib/tool-storage-registry'

describe('tool registry consistency', () => {
  it('has meta, path, page, and storage for every ToolId', () => {
    for (const id of TOOL_IDS) {
      expect(TOOL_META[id]?.id).toBe(id)
      expect(TOOL_PATHS[id]).toBe(`/tools/${id}`)
      expect(TOOL_PAGES[id]).toBeDefined()
      expect(TOOL_STORAGE_ENTRIES.some((e) => e.id === id)).toBe(true)
    }
  })

  it('catalog tools match registry order', () => {
    expect(tools.map((t) => t.id)).toEqual([...TOOL_ORDER])
  })

  it('isToolId narrows known ids only', () => {
    expect(isToolId('income-tax')).toBe(true)
    expect(isToolId('not-a-tool')).toBe(false)
  })
})
