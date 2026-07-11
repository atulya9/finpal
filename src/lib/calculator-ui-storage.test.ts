import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CALCULATOR_UI_STORAGE_KEY,
  clearCalculatorUiState,
  defaultCalculatorUiState,
  loadCalculatorUiState,
  saveCalculatorUiState,
} from './calculator-ui-storage'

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

describe('calculator-ui-storage', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })
  afterEach(() => {
    clearCalculatorUiState()
  })

  it('returns defaults when empty', () => {
    expect(loadCalculatorUiState()).toEqual(defaultCalculatorUiState)
  })

  it('persists open sections across load', () => {
    saveCalculatorUiState({
      exemptionsOpen: true,
      section80Open: false,
      additionalOpen: true,
    })
    expect(loadCalculatorUiState()).toEqual({
      exemptionsOpen: true,
      section80Open: false,
      additionalOpen: true,
    })
    expect(localStorage.getItem(CALCULATOR_UI_STORAGE_KEY)).toBeTruthy()
  })
})
