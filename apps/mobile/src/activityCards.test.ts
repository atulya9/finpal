import { describe, expect, it } from 'vitest'
import {
  addableCardTypes,
  budgetsPinned,
  cardOption,
  cardDirectlyBefore,
  cardPrecedes,
  defaultActivityLayout,
  headerCards,
  isDefaultActivityLayout,
  newActivityCard,
  normalizeActivityLayout,
  parseCardOptions,
  parseCardPeriod,
  totalsPinned,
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
    expect(addableCardTypes(defaultActivityLayout())).toEqual([
      'cashFlow',
      'breakdown',
      'trend',
      'balances',
      'list',
    ])
    expect(addableCardTypes([newActivityCard('totals', 't')]).slice(0, 3)).toEqual([
      'budgets',
      'bills',
      'monthDetail',
    ])
    // Cards that take their own list and period can be added again; balances cannot.
    const full = [
      ...defaultActivityLayout(),
      newActivityCard('breakdown', 'd'),
      newActivityCard('balances', 'a'),
    ]
    expect(addableCardTypes(full)).toEqual(['cashFlow', 'breakdown', 'trend', 'list'])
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

  it('knows whether one card comes directly before another', () => {
    const layout = defaultActivityLayout()
    expect(cardDirectlyBefore(layout, 'budgets', 'bills')).toBe(true)
    expect(cardDirectlyBefore(layout, 'budgets', 'monthDetail')).toBe(false)
    expect(cardDirectlyBefore([newActivityCard('bills', 'b')], 'budgets', 'bills')).toBe(false)
  })

  it('knows whether one card comes before another', () => {
    const layout = defaultActivityLayout()
    expect(cardPrecedes(layout, 'budgets', 'monthDetail')).toBe(true)
    expect(cardPrecedes(layout, 'monthDetail', 'budgets')).toBe(false)
    expect(cardPrecedes([newActivityCard('monthDetail', 'm')], 'budgets', 'monthDetail')).toBe(
      false,
    )
  })

  it('clears a list or period from a card that cannot use it', () => {
    const [, budgets, flow] = normalizeActivityLayout([
      newActivityCard('totals', 't'),
      { ...newActivityCard('budgets', 'b'), savedFilterId: 'f', period: 'year' },
      { ...newActivityCard('cashFlow', 'c'), savedFilterId: 'f', period: 'year' },
    ])
    expect([budgets!.savedFilterId, budgets!.period]).toEqual([null, 'screen'])
    expect([flow!.savedFilterId, flow!.period]).toEqual(['f', 'year'])
  })

  it('reads an option, falling back to the first choice', () => {
    const trend = newActivityCard('trend', 't')
    expect(cardOption(trend, 'months')).toBe(6)
    expect(cardOption({ ...trend, options: { months: 12 } }, 'months')).toBe(12)
    expect(cardOption({ ...trend, options: { months: 7 } }, 'months')).toBe(6)
    expect(cardOption(newActivityCard('breakdown', 'b'), 'by')).toBe('category')
    expect(cardOption(trend, 'nope')).toBe('')
  })

  it('knows what is pinned', () => {
    const layout = defaultActivityLayout()
    expect([totalsPinned(layout), budgetsPinned(layout)]).toEqual([true, false])
    const flipped = layout.map((card) => ({ ...card, pinned: !card.pinned }))
    expect([totalsPinned(flipped), budgetsPinned(flipped)]).toEqual([false, true])
    expect(totalsPinned([])).toBe(true)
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
