import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultFireValues } from '@/components/fire/schema'
import {
  FIRE_STORAGE_KEY,
  clearFireValues,
  hasSavedFireValues,
  loadFireValues,
  saveFireValues,
} from '@/lib/fire-storage'
import { installMemoryLocalStorage } from '@/lib/test-local-storage'

describe('fire-storage', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    clearFireValues()
  })

  it('returns defaults when empty', () => {
    expect(loadFireValues()).toEqual(defaultFireValues)
    expect(hasSavedFireValues()).toBe(false)
  })

  it('round-trips saved values', () => {
    const values = {
      ...defaultFireValues,
      currentAge: 35,
      fireAge: 50,
    }
    saveFireValues(values)
    expect(hasSavedFireValues()).toBe(true)
    expect(loadFireValues().currentAge).toBe(35)
    expect(loadFireValues().fireAge).toBe(50)
  })

  it('discards legacy shape without expenses array', () => {
    localStorage.setItem(
      FIRE_STORAGE_KEY,
      JSON.stringify({
        currentCorpus: 1_000_000,
        monthlyInvestment: 20_000,
        annualExpensesToday: 600_000,
      }),
    )
    expect(loadFireValues()).toEqual(defaultFireValues)
  })

  it('falls back to defaults on corrupt JSON', () => {
    localStorage.setItem(FIRE_STORAGE_KEY, '{not-json')
    expect(loadFireValues()).toEqual(defaultFireValues)
  })

  it('restores empty investments/expenses from defaults', () => {
    localStorage.setItem(
      FIRE_STORAGE_KEY,
      JSON.stringify({
        ...defaultFireValues,
        investments: [],
        expenses: [],
      }),
    )
    const loaded = loadFireValues()
    expect(loaded.investments.length).toBeGreaterThan(0)
    expect(loaded.expenses.length).toBeGreaterThan(0)
  })
})
