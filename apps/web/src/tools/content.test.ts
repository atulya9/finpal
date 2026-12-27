import { describe, expect, it } from 'vitest'
import { TOOL_IDS, TOOL_META, TOOL_ORDER } from '@/tools/registry'
import { TOOL_CONTENT, getToolContent, isToolContentComplete } from '@/tools/content'

describe('TOOL_CONTENT', () => {
  it('has complete content for every registered tool', () => {
    expect(isToolContentComplete()).toBe(true)
    for (const id of TOOL_IDS) {
      expect(TOOL_CONTENT[id]?.id).toBe(id)
      expect(getToolContent(id).aboutTitle.length).toBeGreaterThan(10)
      expect(getToolContent(id).rulesLastReviewed).toBeTruthy()
      expect(getToolContent(id).sources.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('uses unique about titles and first paragraphs', () => {
    const titles = TOOL_ORDER.map((id) => TOOL_CONTENT[id].aboutTitle)
    const intros = TOOL_ORDER.map((id) => TOOL_CONTENT[id].paragraphs[0])
    expect(new Set(titles).size).toBe(TOOL_ORDER.length)
    expect(new Set(intros).size).toBe(TOOL_ORDER.length)
  })

  it('keeps FAQ questions unique within each tool', () => {
    for (const id of TOOL_ORDER) {
      const qs = TOOL_CONTENT[id].faqs.map((f) => f.question)
      expect(new Set(qs).size).toBe(qs.length)
    }
  })

  it('aligns content ids with registry paths', () => {
    for (const id of TOOL_ORDER) {
      expect(TOOL_META[id].path).toBe(`/tools/${id}`)
      expect(TOOL_CONTENT[id].id).toBe(id)
    }
  })
})
