import { describe, expect, it } from 'vitest'
import { quickChips } from './quickChips'

const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

describe('quickChips', () => {
  it('shows the first five and flags more', () => {
    expect(quickChips(items, () => false)).toEqual({ shown: ['a', 'b', 'c', 'd', 'e'], more: true })
  })

  it('puts selected items from further down in front', () => {
    expect(quickChips(items, (item) => item === 'g' || item === 'b').shown).toEqual([
      'g',
      'a',
      'b',
      'c',
      'd',
      'e',
    ])
  })

  it('has no more chip when everything fits', () => {
    expect(quickChips(['a', 'b'], () => false)).toEqual({ shown: ['a', 'b'], more: false })
  })
})
