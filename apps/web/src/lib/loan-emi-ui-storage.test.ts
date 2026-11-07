import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installMemoryLocalStorage } from '@/lib/test-local-storage'
import {
  LOAN_EMI_UI_STORAGE_KEY,
  clearLoanEmiUiState,
  defaultLoanEmiUiState,
  loadLoanEmiUiState,
  saveLoanEmiUiState,
} from '@/lib/loan-emi-ui-storage'

describe('loan-emi-ui-storage', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    clearLoanEmiUiState()
  })

  it('returns defaults when empty', () => {
    expect(loadLoanEmiUiState()).toEqual(defaultLoanEmiUiState)
  })

  it('persists the prepayments collapsible across load', () => {
    saveLoanEmiUiState({ prepaymentsOpen: true })
    expect(loadLoanEmiUiState()).toEqual({ prepaymentsOpen: true })
    expect(localStorage.getItem(LOAN_EMI_UI_STORAGE_KEY)).toBeTruthy()
  })

  it('falls back to defaults on corrupt JSON', () => {
    localStorage.setItem(LOAN_EMI_UI_STORAGE_KEY, '{broken')
    expect(loadLoanEmiUiState()).toEqual(defaultLoanEmiUiState)
  })
})
