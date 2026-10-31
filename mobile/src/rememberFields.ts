/** What a merchant preference can fill in on future texts. */
export const REMEMBER_FIELDS = ['name', 'category', 'labels', 'kind', 'ignored'] as const
export type RememberField = (typeof REMEMBER_FIELDS)[number]

/** NULL or unreadable JSON is a pre-v24 revision, which remembered every field. */
export function parseRememberFields(json: string | null): RememberField[] {
  if (json === null) return [...REMEMBER_FIELDS]
  try {
    const parsed: unknown = JSON.parse(json)
    if (!Array.isArray(parsed)) return [...REMEMBER_FIELDS]
    return REMEMBER_FIELDS.filter((field) => parsed.includes(field))
  } catch {
    return [...REMEMBER_FIELDS]
  }
}
