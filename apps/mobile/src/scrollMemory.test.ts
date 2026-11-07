import { beforeEach, describe, expect, it } from 'vitest'
import { defaultFilters } from './activityFilters'
import { MONTH_PREVIEW_ROWS, rangeForMonthKey } from './monthPreview'
import { activityListKey } from './pinnedTotals'
import {
  PREVIEW_ROWS_CAP,
  clampScrollOffset,
  createScrollMemory,
  forgetMonthOffsets,
  monthStartMs,
  previewRowLimit,
  requestActivityScrollTop,
  scrollContextKey,
  tourAnchorInList,
  takeActivityScrollTopRequests,
} from './scrollMemory'

describe('createScrollMemory', () => {
  it('reads 0 for a view it has not seen', () => {
    expect(createScrollMemory().read('month:1:2')).toBe(0)
  })

  it('keeps an offset per view', () => {
    const memory = createScrollMemory()
    memory.save('a', 420)
    memory.save('b', 90)
    expect(memory.read('a')).toBe(420)
    expect(memory.read('b')).toBe(90)
    memory.save('a', 500)
    expect(memory.read('a')).toBe(500)
  })

  it('treats the top, overscroll and junk as forgetting the view', () => {
    const memory = createScrollMemory()
    memory.save('a', 420)
    memory.save('a', 0.4)
    expect(memory.read('a')).toBe(0)
    memory.save('a', 420)
    memory.save('a', -35)
    expect(memory.read('a')).toBe(0)
    memory.save('a', 420)
    memory.save('a', Number.NaN)
    expect(memory.read('a')).toBe(0)
  })

  it('forgets one view or all of them', () => {
    const memory = createScrollMemory()
    memory.save('a', 100)
    memory.save('b', 200)
    memory.forget('a')
    expect(memory.read('a')).toBe(0)
    expect(memory.read('b')).toBe(200)
    memory.clear()
    expect(memory.read('b')).toBe(0)
  })

  it('drops everything when the filters or search change, and only then', () => {
    const memory = createScrollMemory()
    expect(memory.sync('ctx-1')).toBe(true)
    memory.save('a', 300)
    expect(memory.sync('ctx-1')).toBe(false)
    expect(memory.read('a')).toBe(300)
    expect(memory.sync('ctx-2')).toBe(true)
    expect(memory.read('a')).toBe(0)
  })
})

describe('scroll memory views', () => {
  it('only see offsets saved under their own context', () => {
    const memory = createScrollMemory()
    memory.sync('a')
    memory.save('k', 300)
    const same = memory.view('a')
    const other = memory.view('b')
    expect(same.read('k')).toBe(300)
    expect(other.read('k')).toBe(0)
    other.save('k', 90)
    expect(same.read('k')).toBe(0)
    expect(other.read('k')).toBe(90)
  })

  it('leave the memory alone until sync runs, so a discarded render loses nothing', () => {
    const memory = createScrollMemory()
    memory.sync('a')
    memory.save('k', 300)
    memory.view('b').read('k')
    expect(memory.read('k')).toBe(300)
    expect(memory.sync('a')).toBe(false)
    expect(memory.read('k')).toBe(300)
  })

  it('forget a key whatever context saved it', () => {
    const memory = createScrollMemory()
    memory.sync('a')
    memory.save('k', 300)
    memory.view('b').forget('k')
    expect(memory.view('a').read('k')).toBe(0)
  })
})

describe('snapshot and restore', () => {
  it('puts back the offsets of a view the user left, after other filters cleared them', () => {
    const memory = createScrollMemory()
    memory.sync('before')
    memory.save('month:1:2', 420)
    memory.save('month:2:3', 80)
    const trip = memory.snapshot()
    memory.sync('trip')
    memory.save('month:1:2', 15)
    memory.restore(trip)
    expect(memory.sync('before')).toBe(false)
    expect(memory.read('month:1:2')).toBe(420)
    expect(memory.read('month:2:3')).toBe(80)
    expect(memory.view('before').read('month:1:2')).toBe(420)
  })

  it('is a copy, so later saves do not change it', () => {
    const memory = createScrollMemory()
    memory.sync('a')
    memory.save('k', 100)
    const copy = memory.snapshot()
    memory.save('k', 700)
    memory.restore(copy)
    expect(memory.read('k')).toBe(100)
  })
})

describe('tourAnchorInList', () => {
  it('is true for anchors in the list header only', () => {
    expect(tourAnchorInList('activity-review')).toBe(true)
    expect(tourAnchorInList('activity-month')).toBe(false)
    expect(tourAnchorInList('activity-search')).toBe(false)
    expect(tourAnchorInList(undefined)).toBe(false)
  })
})

describe('scrollContextKey', () => {
  const base = defaultFilters()

  it('ignores the month, so swiping keeps the offsets', () => {
    expect(scrollContextKey({ ...base, monthCursor: '2026-08' }, '')).toBe(
      scrollContextKey({ ...base, monthCursor: '2026-09' }, ''),
    )
  })

  it('changes with a facet, a budget filter, the date preset or the search', () => {
    const key = scrollContextKey(base, '')
    expect(
      scrollContextKey({ ...base, filter: { ...base.filter, categoryIds: ['c'] } }, ''),
    ).not.toBe(key)
    expect(scrollContextKey({ ...base, budgetIds: ['b'] }, '')).not.toBe(key)
    expect(
      scrollContextKey({ ...base, filter: { ...base.filter, date: { preset: 'year' } } }, ''),
    ).not.toBe(key)
    expect(scrollContextKey(base, 'swiggy')).not.toBe(key)
  })

  it('does not care about stray spaces in the search', () => {
    expect(scrollContextKey(base, ' swiggy ')).toBe(scrollContextKey(base, 'swiggy'))
  })
})

describe('clampScrollOffset', () => {
  it('keeps an offset the content can reach', () => {
    expect(clampScrollOffset(400, 2000, 700)).toBe(400)
  })

  it('stops at the end of the content', () => {
    expect(clampScrollOffset(5000, 2000, 700)).toBe(1300)
  })

  it('is 0 when the content fits, or the offset is not a number', () => {
    expect(clampScrollOffset(400, 600, 700)).toBe(0)
    expect(clampScrollOffset(-20, 2000, 700)).toBe(0)
    expect(clampScrollOffset(Number.NaN, 2000, 700)).toBe(0)
  })
})

describe('previewRowLimit', () => {
  it('is the usual top for a month at rest at the top', () => {
    expect(previewRowLimit(0)).toBe(MONTH_PREVIEW_ROWS)
  })

  it('adds the rows an offset can have scrolled past, up to a cap', () => {
    expect(previewRowLimit(520)).toBe(MONTH_PREVIEW_ROWS + 10)
    expect(previewRowLimit(1_000_000)).toBe(PREVIEW_ROWS_CAP)
  })
})

describe('scroll-to-top requests', () => {
  beforeEach(() => {
    takeActivityScrollTopRequests()
  })

  it('hands each new row to Activity once', () => {
    requestActivityScrollTop('2026-10-12T10:00:00.000Z')
    requestActivityScrollTop(new Date('2026-09-02T10:00:00.000Z'))
    requestActivityScrollTop('2026-10-12T10:00:00.000Z')
    expect(takeActivityScrollTopRequests()).toEqual([
      new Date('2026-10-12T10:00:00.000Z').getTime(),
      new Date('2026-09-02T10:00:00.000Z').getTime(),
    ])
    expect(takeActivityScrollTopRequests()).toEqual([])
  })

  it('ignores a date that does not parse', () => {
    requestActivityScrollTop('not a date')
    expect(takeActivityScrollTopRequests()).toEqual([])
  })

  it('finds the month a row falls in', () => {
    const at = new Date(2026, 9, 28, 23, 59).getTime()
    expect(monthStartMs(at)).toBe(new Date(2026, 9, 1).getTime())
  })
})

describe('forgetMonthOffsets', () => {
  it('drops the month under both presets and leaves other months', () => {
    const memory = createScrollMemory()
    memory.sync('a')
    const from = new Date(2026, 8, 1).getTime()
    const to = rangeForMonthKey(from).to.getTime()
    const next = new Date(2026, 9, 1).getTime()
    const nextTo = rangeForMonthKey(next).to.getTime()
    memory.save(activityListKey('month', from, to), 300)
    memory.save(activityListKey('lastMonth', from, to), 200)
    memory.save(activityListKey('month', next, nextTo), 100)
    forgetMonthOffsets(memory, from)
    expect(memory.read(activityListKey('month', from, to))).toBe(0)
    expect(memory.read(activityListKey('lastMonth', from, to))).toBe(0)
    expect(memory.read(activityListKey('month', next, nextTo))).toBe(100)
  })
})
