import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CALCULATOR_STORAGE_KEY,
  clearCalculatorValues,
  hasSavedCalculatorValues,
  loadCalculatorValues,
  saveCalculatorValues,
} from './income-tax-storage'
import { defaultCalculatorValues } from '@/components/income-tax/schema'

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

describe('income-tax-storage', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    clearCalculatorValues()
  })

  it('returns defaults when empty', () => {
    expect(loadCalculatorValues()).toEqual(defaultCalculatorValues)
    expect(hasSavedCalculatorValues()).toBe(false)
  })

  it('round-trips saved values', () => {
    const values = {
      ...defaultCalculatorValues,
      salaryIncome: 2_000_000,
      section80C: 150_000,
      residentialStatus: 'rnor' as const,
    }
    saveCalculatorValues(values)
    expect(hasSavedCalculatorValues()).toBe(true)
    expect(loadCalculatorValues()).toEqual(values)
  })

  it('does not keep storage when saving pure defaults', () => {
    saveCalculatorValues({
      ...defaultCalculatorValues,
      salaryIncome: 2_000_000,
    })
    expect(hasSavedCalculatorValues()).toBe(true)
    saveCalculatorValues(defaultCalculatorValues)
    expect(hasSavedCalculatorValues()).toBe(false)
  })

  it('falls back to defaults on corrupt JSON', () => {
    localStorage.setItem(CALCULATOR_STORAGE_KEY, '{not-json')
    expect(loadCalculatorValues()).toEqual(defaultCalculatorValues)
  })

  it('fills missing fields from defaults after schema growth', () => {
    localStorage.setItem(
      CALCULATOR_STORAGE_KEY,
      JSON.stringify({ salaryIncome: 900_000, residentialStatus: 'resident' }),
    )
    const loaded = loadCalculatorValues()
    expect(loaded.salaryIncome).toBe(900_000)
    expect(loaded.section80Ccd2).toBe(defaultCalculatorValues.section80Ccd2)
    expect(loaded.npsBasicAndDa).toBe(0)
    expect(loaded.isGovernmentEmployer).toBe(false)
    expect(loaded.applyStandardDeduction).toBe(true)
  })
})
