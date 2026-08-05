/**
 * Shared localStorage persistence for tool form values.
 * SPA only — keys stay on this device.
 */

export type FormStorageSchema<T> = {
  safeParse: (
    data: unknown,
  ) => { success: true; data: T } | { success: false; error?: unknown }
}

export type FormStorageOptions<T> = {
  key: string
  schema: FormStorageSchema<T>
  defaults: T
  /**
   * Transform JSON.parse result before schema validation.
   * Return `null` to discard and use defaults (e.g. incompatible legacy shape).
   * Default: shallow-merge plain objects onto defaults.
   */
  prepare?: (parsed: unknown) => unknown | null
}

export type FormStorage<T> = {
  key: string
  defaults: T
  load: () => T
  save: (values: T) => void
  clear: () => void
  hasSaved: () => boolean
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined'
}

function defaultPrepare<T>(defaults: T, parsed: unknown): unknown | null {
  if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return { ...defaults, ...(parsed as object) }
  }
  return null
}

export function createFormStorage<T>(options: FormStorageOptions<T>): FormStorage<T> {
  const { key, schema, defaults, prepare } = options

  const load = (): T => {
    if (!isBrowser()) return defaults
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return defaults
      const parsed: unknown = JSON.parse(raw)
      const prepared = prepare ? prepare(parsed) : defaultPrepare(defaults, parsed)
      if (prepared == null) return defaults
      const result = schema.safeParse(prepared)
      return result.success ? result.data : defaults
    } catch {
      return defaults
    }
  }

  const save = (values: T): void => {
    if (!isBrowser()) return
    try {
      if (JSON.stringify(values) === JSON.stringify(defaults)) {
        localStorage.removeItem(key)
        return
      }
      localStorage.setItem(key, JSON.stringify(values))
    } catch {
      // Quota / private mode — ignore
    }
  }

  const clear = (): void => {
    if (!isBrowser()) return
    try {
      localStorage.removeItem(key)
    } catch {
      // ignore
    }
  }

  const hasSaved = (): boolean => {
    if (!isBrowser()) return false
    return localStorage.getItem(key) != null
  }

  return { key, defaults, load, save, clear, hasSaved }
}
