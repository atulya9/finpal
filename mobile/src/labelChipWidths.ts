/**
 * Measured widths of label chips, so Activity rows can fit chips by width
 * rather than by character count. Labels are a small user-defined set, so each
 * chip is measured once (see `LabelChipMeasurer`) and kept for the session.
 * Pure state, no React: the hook is `useLabelChipWidths`.
 */

/** Stand-in for the "+N" chip. Digits are close enough in width. */
export const MORE_CHIP_PROBE = '+99'

const widths = new Map<string, number>()
const pending = new Map<string, { text: string; scale: number }>()
const listeners = new Set<() => void>()
let version = 0

/** Text size changes the width, so the font scale is part of the key. */
function key(text: string, scale: number): string {
  return `${scale}|${text}`
}

function emit(): void {
  version += 1
  listeners.forEach((listener) => listener())
}

export function subscribeChipWidths(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Bumps whenever a request or a measurement changes. */
export function chipWidthsVersion(): number {
  return version
}

export function getChipWidth(text: string, scale: number): number | undefined {
  return widths.get(key(text, scale))
}

/** Texts that rows are waiting on, for the measurer to render. */
export function pendingChipTexts(): { text: string; scale: number }[] {
  return [...pending.values()]
}

/** Ask for widths that aren't cached yet. A no-op when everything is known. */
export function requestChipWidths(texts: readonly string[], scale: number): void {
  let added = false
  for (const text of texts) {
    const k = key(text, scale)
    if (widths.has(k) || pending.has(k)) continue
    pending.set(k, { text, scale })
    added = true
  }
  if (added) emit()
}

export function setChipWidth(text: string, scale: number, width: number): void {
  if (!(width > 0)) return
  const k = key(text, scale)
  // Layout repeats the same width; listeners only care about a new one.
  if (widths.get(k) === width && !pending.has(k)) return
  pending.delete(k)
  widths.set(k, width)
  emit()
}

export type MeasuredChipPrefix = {
  /** Full width of each leading measured label. */
  chipWidths: number[]
  /** Width of the "+N" chip. */
  moreWidth: number
  /** Labels after that prefix; still unmeasured. */
  pending: number
}

/**
 * The measured prefix of `texts` (label names, then the "+N" probe).
 * Null when the probe is unknown, or when no label width is cached yet.
 * A hole at the front still returns: `chipWidths` is empty and `pending`
 * counts every label, so the row can show "+N" instead of guessing.
 */
export function measuredChipPrefix(
  texts: readonly string[],
  scale: number,
): MeasuredChipPrefix | null {
  if (texts.length === 0) return null
  const moreWidth = widths.get(key(texts[texts.length - 1], scale))
  if (moreWidth === undefined) return null
  const labels = texts.slice(0, -1)
  let prefix = 0
  while (prefix < labels.length && widths.has(key(labels[prefix], scale))) prefix += 1
  if (prefix === 0 && !labels.some((text) => widths.has(key(text, scale)))) return null
  const chipWidths: number[] = []
  for (let i = 0; i < prefix; i++) {
    const width = widths.get(key(labels[i], scale))
    if (width === undefined) break
    chipWidths.push(width)
  }
  return { chipWidths, moreWidth, pending: labels.length - chipWidths.length }
}

/**
 * The known widths of `texts` as one comparable string ("" for unknown), so a
 * row re-renders only when its own labels get measured.
 */
export function chipWidthsSnapshot(texts: readonly string[], scale: number): string {
  return texts.map((text) => widths.get(key(text, scale)) ?? '').join(',')
}

/** Test seam. */
export function resetChipWidths(): void {
  widths.clear()
  pending.clear()
  version = 0
}
