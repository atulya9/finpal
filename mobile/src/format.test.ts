import { describe, expect, it } from 'vitest'
import { formatBudgetScope } from './format'

describe('formatBudgetScope', () => {
  it('says overall when nothing is scoped', () => {
    expect(
      formatBudgetScope({
        categoryName: null,
        categoryEmoji: null,
        labels: [],
      }),
    ).toBe('Overall')
  })

  it('uses the category when there are no labels', () => {
    expect(
      formatBudgetScope({
        categoryName: 'food',
        categoryEmoji: '🍽️',
        labels: [],
      }),
    ).toBe('🍽️  food')
  })

  it('lists labels when there is no category', () => {
    expect(
      formatBudgetScope({
        categoryName: null,
        categoryEmoji: null,
        labels: [{ name: 'weekend' }, { name: 'goa' }],
      }),
    ).toBe('weekend, goa')
  })

  it('joins a category with labels', () => {
    expect(
      formatBudgetScope({
        categoryName: 'food',
        categoryEmoji: null,
        labels: [{ name: 'weekend' }],
      }),
    ).toBe('food · weekend')
  })
})
