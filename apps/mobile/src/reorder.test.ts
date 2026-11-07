import { describe, expect, it } from 'vitest'
import { moveRow, targetIndex, type RowLayouts } from './reorder'

const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
const layouts: RowLayouts = new Map(items.map((item, i) => [item.id, { y: i * 50, height: 50 }]))

describe('moveRow', () => {
  it('moves a row down and up', () => {
    expect(moveRow(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moveRow(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
  })

  it('returns the same array for no-op or out-of-range moves', () => {
    const list = ['a', 'b']
    expect(moveRow(list, 1, 1)).toBe(list)
    expect(moveRow(list, -1, 0)).toBe(list)
    expect(moveRow(list, 0, 2)).toBe(list)
  })
})

describe('targetIndex', () => {
  it('stays put until the pointer passes a neighbour midpoint', () => {
    expect(targetIndex(60, items, 1, layouts, 0, 50)).toBe(1)
    expect(targetIndex(24, items, 1, layouts, 0, 50)).toBe(0)
    expect(targetIndex(130, items, 1, layouts, 0, 50)).toBe(2)
    expect(targetIndex(190, items, 1, layouts, 0, 50)).toBe(3)
  })

  it('offsets by the list top and falls back for unmeasured rows', () => {
    expect(targetIndex(30, items, 1, new Map(), 8, 50)).toBe(0)
    expect(targetIndex(40, items, 1, new Map(), 8, 50)).toBe(1)
  })
})
