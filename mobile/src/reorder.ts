/** Pure helpers for drag-to-reorder lists (Categories, Labels). */

export type RowLayouts = Map<string, { y: number; height: number }>

/**
 * Index the dragged row should move to, given the pointer's y in list content
 * coordinates. Rows are stacked from `top`; unmeasured rows use `fallbackHeight`.
 */
export function targetIndex(
  contentY: number,
  items: readonly { id: string }[],
  from: number,
  layouts: RowLayouts,
  top: number,
  fallbackHeight: number,
): number {
  let y = top
  let to = from
  for (let i = 0; i < items.length; i++) {
    const height = layouts.get(items[i]!.id)?.height ?? fallbackHeight
    const mid = y + height / 2
    y += height
    if (i < from && contentY < mid) to = Math.min(to, i)
    if (i > from && contentY > mid) to = Math.max(to, i)
  }
  return to
}

/** Move one row; returns the same array when nothing moves. */
export function moveRow<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || to >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(from, 1)
  if (moved === undefined) return list
  next.splice(to, 0, moved)
  return next
}
