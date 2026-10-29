import { describe, expect, it } from 'vitest'
import { emptyFilter } from './filter/types'
import {
  decideReviewEffect,
  isPendingOnlyReviewFacet,
  withoutPendingReviewFacet,
  type ReviewCount,
} from './reviewFilter'

const base = {
  before: { key: 'a', n: 2 } as ReviewCount | null,
  key: 'a',
  reviewCount: 2,
  shownCount: 2,
  reviewOnly: false,
  pendingFacet: false,
}

describe('decideReviewEffect', () => {
  it('does nothing while reviews remain', () => {
    expect(decideReviewEffect({ ...base, reviewCount: 2 })).toEqual({
      notify: false,
      clearReviewOnly: false,
      stripPending: false,
    })
  })

  it('notifies on a drop in the same view, even if some remain', () => {
    expect(decideReviewEffect({ ...base, reviewCount: 1 }).notify).toBe(true)
  })

  it('strips a pending facet when the last review leaves and nothing else matches', () => {
    expect(
      decideReviewEffect({
        ...base,
        before: { key: 'a', n: 1 },
        reviewCount: 0,
        shownCount: 0,
        reviewOnly: true,
        pendingFacet: true,
      }),
    ).toEqual({ notify: true, clearReviewOnly: true, stripPending: true })
  })

  it('keeps the pending facet while an ignored pending row still matches it', () => {
    const effect = decideReviewEffect({
      ...base,
      before: { key: 'a', n: 1 },
      reviewCount: 0,
      shownCount: 1,
      pendingFacet: true,
    })
    expect(effect.stripPending).toBe(false)
    expect(effect.notify).toBe(true)
  })

  it('keeps the pending facet when only the facet makes the range empty', () => {
    const effect = decideReviewEffect({
      ...base,
      before: { key: 'a', n: 0 },
      reviewCount: 0,
      shownCount: 0,
      pendingFacet: true,
    })
    expect(effect).toEqual({ notify: false, clearReviewOnly: false, stripPending: false })
  })

  it('clears the toggle when it is on over a view with no reviews', () => {
    expect(
      decideReviewEffect({
        ...base,
        before: { key: 'a', n: 0 },
        reviewCount: 0,
        shownCount: 4,
        reviewOnly: true,
      }),
    ).toEqual({ notify: false, clearReviewOnly: true, stripPending: false })
    expect(
      decideReviewEffect({
        ...base,
        before: null,
        reviewCount: 0,
        shownCount: 0,
        reviewOnly: true,
      }).clearReviewOnly,
    ).toBe(true)
  })

  it('treats a count from another view as no transition', () => {
    expect(
      decideReviewEffect({
        ...base,
        before: { key: 'other', n: 3 },
        reviewCount: 0,
        shownCount: 0,
        pendingFacet: true,
      }),
    ).toEqual({ notify: false, clearReviewOnly: false, stripPending: false })
    expect(
      decideReviewEffect({
        ...base,
        before: null,
        reviewCount: 0,
        shownCount: 0,
        pendingFacet: true,
      }).stripPending,
    ).toBe(false)
  })

  it('only strips when the filter has the pending facet', () => {
    expect(
      decideReviewEffect({
        ...base,
        before: { key: 'a', n: 1 },
        reviewCount: 0,
        shownCount: 0,
        pendingFacet: false,
      }).stripPending,
    ).toBe(false)
  })
})

describe('isPendingOnlyReviewFacet', () => {
  it('is true for exactly pending', () => {
    expect(isPendingOnlyReviewFacet({ ...emptyFilter(), review: ['pending'] })).toBe(true)
    expect(isPendingOnlyReviewFacet({ ...emptyFilter(), review: ['confirmed'] })).toBe(false)
    expect(isPendingOnlyReviewFacet({ ...emptyFilter(), review: ['pending', 'confirmed'] })).toBe(
      false,
    )
    expect(isPendingOnlyReviewFacet({ ...emptyFilter(), review: [] })).toBe(false)
    expect(isPendingOnlyReviewFacet(emptyFilter())).toBe(false)
  })
})

describe('withoutPendingReviewFacet', () => {
  it('drops a lone pending facet and keeps the rest', () => {
    const filter = { ...emptyFilter(), review: ['pending' as const], categoryIds: ['c1'] }
    const next = withoutPendingReviewFacet(filter)
    expect(next).toEqual({ ...emptyFilter(), categoryIds: ['c1'] })
    expect('review' in next).toBe(false)
    expect(filter.review).toEqual(['pending'])
  })

  it('leaves other review choices and filters without one alone', () => {
    const confirmed = { ...emptyFilter(), review: ['confirmed' as const] }
    const both = { ...emptyFilter(), review: ['pending' as const, 'confirmed' as const] }
    const none = emptyFilter()
    const empty = { ...emptyFilter(), review: [] }
    expect(withoutPendingReviewFacet(confirmed)).toBe(confirmed)
    expect(withoutPendingReviewFacet(both)).toBe(both)
    expect(withoutPendingReviewFacet(none)).toBe(none)
    expect(withoutPendingReviewFacet(empty)).toBe(empty)
  })
})
