/** How many chips a picker row shows before "···". */
export const QUICK_CHIPS = 5

/**
 * The first few items in their saved order, plus any selected item further
 * down (in front, so a choice made from the full list stays visible).
 */
export function quickChips<T>(
  items: readonly T[],
  selected: (item: T) => boolean,
  limit = QUICK_CHIPS,
): { shown: T[]; more: boolean } {
  const shown = items.slice(0, limit)
  for (const item of items) {
    if (selected(item) && !shown.includes(item)) shown.unshift(item)
  }
  return { shown, more: items.length > limit }
}
