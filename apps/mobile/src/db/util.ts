export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

export function nowIso(): string {
  return new Date().toISOString()
}

/** Inclusive local start and exclusive local end of the calendar month. */
export function localMonthRange(now = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), now.getMonth(), 1),
    to: new Date(now.getFullYear(), now.getMonth() + 1, 1),
  }
}

/** Split into user-perceived characters (emoji-safe). */
export function graphemes(raw: string): string[] {
  try {
    const Segmenter = (
      Intl as typeof Intl & {
        Segmenter?: new (
          locales?: string | string[],
          options?: { granularity: string },
        ) => { segment: (input: string) => Iterable<{ segment: string }> }
      }
    ).Segmenter
    if (Segmenter) {
      return [...new Segmenter(undefined, { granularity: 'grapheme' }).segment(raw)].map(
        (part) => part.segment,
      )
    }
  } catch {
    /* fall through */
  }
  return Array.from(raw)
}

export function firstGrapheme(raw: string): string | null {
  const parts = graphemes(raw)
  return parts[0] ?? null
}
