import { describe, expect, it } from 'vitest'
import {
  addableCardTypes,
  cardPrecedes,
  defaultActivityLayout,
  headerCards,
  isDefaultActivityLayout,
  newActivityCard,
  normalizeActivityLayout,
  parseCardOptions,
  parseCardPeriod,
} from './activityCards'

describe('activity cards', () => {
  it("defaults to today's screen: totals pinned, then budgets, bills and the month link", () => {
    expect(defaultActivityLayout().map((card) => [card.type, card.pinned])).toEqual([
      ['totals', true],
      ['budgets', false],
      ['bills', false],
      ['monthDetail', false],
    ])
  })

  it('leaves the default layout as it is when normalized', () => {
    expect(normalizeActivityLayout(defaultActivityLayout())).toEqual(defaultActivityLayout())
  })

  it('drops repeats and puts a missing totals card back on top', () => {
    const budgets = newActivityCard('budgets', 'a')
    const layout = normalizeActivityLayout([
      budgets,
      newActivityCard('budgets', 'b'),
      { ...newActivityCard('bills', 'a'), pinned: true },
      { ...newActivityCard('bills', 'c'), pinned: true },
    ])
    expect(layout.map((card) => card.id)).toEqual(['default:totals', 'a', 'c'])
    expect(layout[2]!.pinned).toBe(false)
  })

  it('keeps the order and pin the user chose', () => {
    const cards = [
      { ...newActivityCard('budgets', 'b'), pinned: true },
      { ...newActivityCard('totals', 't'), pinned: false },
    ]
    expect(normalizeActivityLayout(cards)).toEqual(cards)
  })

  it('offers only the cards that are not on the layout', () => {
    expect(addableCardTypes(defaultActivityLayout())).toEqual([])
    expect(addableCardTypes([newActivityCard('totals', 't')])).toEqual([
      'budgets',
      'bills',
      'monthDetail',
    ])
  })

  it('draws month-only cards in the header only for a month', () => {
    const layout = defaultActivityLayout()
    expect(headerCards(layout, true).map((card) => card.type)).toEqual([
      'budgets',
      'bills',
      'monthDetail',
    ])
    expect(headerCards(layout, false).map((card) => card.type)).toEqual(['budgets'])
  })

  it('tells a default layout by what it draws, not by its ids', () => {
    const renamed = defaultActivityLayout().map((card, index) => ({ ...card, id: `x${index}` }))
    expect(isDefaultActivityLayout(renamed)).toBe(true)
    expect(isDefaultActivityLayout(renamed.slice(0, 3))).toBe(false)
    expect(isDefaultActivityLayout([...renamed].reverse())).toBe(false)
    expect(isDefaultActivityLayout([{ ...renamed[0]!, pinned: false }, ...renamed.slice(1)])).toBe(
      false,
    )
  })

  it('knows whether one card comes before another', () => {
    const layout = defaultActivityLayout()
    expect(cardPrecedes(layout, 'budgets', 'monthDetail')).toBe(true)
    expect(cardPrecedes(layout, 'monthDetail', 'budgets')).toBe(false)
    expect(cardPrecedes([newActivityCard('monthDetail', 'm')], 'budgets', 'monthDetail')).toBe(
      false,
    )
  })

  it('falls back on a period or options it does not know', () => {
    expect(parseCardPeriod('year')).toBe('year')
    expect(parseCardPeriod('decade')).toBe('screen')
    expect(parseCardOptions([1])).toEqual({})
    expect(parseCardOptions({ top: 5, show: true, name: 'x', nested: { a: 1 }, bad: NaN })).toEqual(
      { top: 5, show: true, name: 'x' },
    )
  })
})
