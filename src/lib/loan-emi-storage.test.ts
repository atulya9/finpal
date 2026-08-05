import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultLoanEmiValues } from '@/components/loan-emi/schema'
import {
  LOAN_EMI_STORAGE_KEY,
  clearLoanEmiValues,
  hasSavedLoanEmiValues,
  loadLoanEmiValues,
  saveLoanEmiValues,
} from '@/lib/loan-emi-storage'
import { installMemoryLocalStorage } from '@/lib/test-local-storage'

describe('loan-emi-storage', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    clearLoanEmiValues()
  })

  it('returns defaults when empty', () => {
    expect(loadLoanEmiValues().principal).toBe(defaultLoanEmiValues.principal)
    expect(hasSavedLoanEmiValues()).toBe(false)
  })

  it('round-trips principal and rate', () => {
    const values = {
      ...defaultLoanEmiValues,
      principal: 3_200_000,
      annualRatePercent: 9.25,
    }
    saveLoanEmiValues(values)
    expect(hasSavedLoanEmiValues()).toBe(true)
    const loaded = loadLoanEmiValues()
    expect(loaded.principal).toBe(3_200_000)
    expect(loaded.annualRatePercent).toBe(9.25)
  })

  it('migrates legacy prepayment rows via migratePrepaymentLine', () => {
    localStorage.setItem(
      LOAN_EMI_STORAGE_KEY,
      JSON.stringify({
        ...defaultLoanEmiValues,
        principal: 2_000_000,
        prepayments: [
          {
            id: 'legacy-1',
            label: 'Bonus',
            amount: 50_000,
            schedule: 'after',
            atYear: 2,
            atMonth: 6,
          },
        ],
      }),
    )
    const loaded = loadLoanEmiValues()
    expect(loaded.principal).toBe(2_000_000)
    expect(loaded.prepayments).toHaveLength(1)
    expect(loaded.prepayments[0]?.amount).toBe(50_000)
    expect(loaded.prepayments[0]?.schedule).toBe('after')
  })

  it('falls back to defaults on corrupt JSON', () => {
    localStorage.setItem(LOAN_EMI_STORAGE_KEY, '{broken')
    expect(loadLoanEmiValues()).toEqual(defaultLoanEmiValues)
  })
})
