import type { Filter } from './filter/types'

/** Review rows in view the last time the count settled, with the view they were counted for. */
export type ReviewCount = { key: string; n: number }

/** True when "pending" is the only review choice in the filter. */
export function isPendingOnlyReviewFacet(filter: Filter): boolean {
  const review = filter.review
  return review !== undefined && review.length === 1 && review[0] === 'pending'
}

/**
 * The filter without its "pending" review facet, when pending is the only
 * choice. Anything else (confirmed, both, none) comes back unchanged.
 */
export function withoutPendingReviewFacet(filter: Filter): Filter {
  if (!isPendingOnlyReviewFacet(filter)) return filter
  const next = { ...filter }
  delete next.review
  return next
}

export type ReviewEffect = {
  /** A review left the queue in the same view. */
  notify: boolean
  /** The "texts to review" toggle has nothing left to show. */
  clearReviewOnly: boolean
  /** The last review left and the pending facet has nothing left to show either. */
  stripPending: boolean
}

/**
 * What to do after the review count settles for a view.
 *
 * - `reviewCount`: review rows (not confirmed, not ignored) in view.
 * - `shownCount`: rows the filters match, before search. With the pending facet
 *   on this includes ignored rows that never got confirmed, so the facet is only
 *   dropped once none of those remain either.
 * - `before`: the previous settle. A count for another view (month, range,
 *   filters) is not a transition.
 */
export function decideReviewEffect(input: {
  before: ReviewCount | null
  key: string
  reviewCount: number
  shownCount: number
  reviewOnly: boolean
  pendingFacet: boolean
}): ReviewEffect {
  const { before, key, reviewCount, shownCount, reviewOnly, pendingFacet } = input
  const sameView = before !== null && before.key === key
  return {
    notify: sameView && reviewCount < before.n,
    clearReviewOnly: reviewOnly && reviewCount === 0,
    stripPending: sameView && before.n > 0 && reviewCount === 0 && shownCount === 0 && pendingFacet,
  }
}
