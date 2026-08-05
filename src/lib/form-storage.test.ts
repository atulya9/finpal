import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createFormStorage } from './form-storage'
import { moneyField } from './form-schemas'

function installMemoryLocalStorage() {
  const store = new Map<string, string>()
  const api: Storage = {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return [...store.keys()][index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: api,
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: api },
    configurable: true,
    writable: true,
  })
}

const schema = z.object({
  amount: moneyField,
  label: z.string(),
})

type Values = z.infer<typeof schema>

const defaults: Values = { amount: 100, label: 'default' }

describe('createFormStorage', () => {
  const storage = createFormStorage({
    key: 'finpal-test-form',
    schema,
    defaults,
  })

  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    storage.clear()
  })

  it('returns defaults when empty', () => {
    expect(storage.load()).toEqual(defaults)
    expect(storage.hasSaved()).toBe(false)
  })

  it('round-trips saved values', () => {
    const values: Values = { amount: 500, label: 'saved' }
    storage.save(values)
    expect(storage.hasSaved()).toBe(true)
    expect(storage.load()).toEqual(values)
  })

  it('removes key when saving pure defaults', () => {
    storage.save({ amount: 500, label: 'x' })
    expect(storage.hasSaved()).toBe(true)
    storage.save(defaults)
    expect(storage.hasSaved()).toBe(false)
  })

  it('falls back to defaults on corrupt JSON', () => {
    localStorage.setItem(storage.key, '{not-json')
    expect(storage.load()).toEqual(defaults)
  })

  it('merges missing fields from defaults', () => {
    localStorage.setItem(storage.key, JSON.stringify({ amount: 42 }))
    const loaded = storage.load()
    expect(loaded.amount).toBe(42)
    expect(loaded.label).toBe('default')
  })

  it('prepare can discard legacy shapes', () => {
    const withMigrate = createFormStorage({
      key: 'finpal-test-migrate',
      schema,
      defaults,
      prepare: (parsed) => {
        if (
          parsed &&
          typeof parsed === 'object' &&
          'legacy' in (parsed as object)
        ) {
          return null
        }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return { ...defaults, ...(parsed as object) }
        }
        return null
      },
    })
    localStorage.setItem(withMigrate.key, JSON.stringify({ legacy: true, amount: 9 }))
    expect(withMigrate.load()).toEqual(defaults)
    localStorage.setItem(withMigrate.key, JSON.stringify({ amount: 77, label: 'ok' }))
    expect(withMigrate.load()).toEqual({ amount: 77, label: 'ok' })
  })
})
