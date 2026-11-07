/** Finite number or fallback (null/undefined/NaN → fallback). */
export function numOr(v: number | null | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}
