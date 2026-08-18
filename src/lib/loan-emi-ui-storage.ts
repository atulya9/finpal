import { z } from 'zod'
import { createFormStorage } from '@/lib/form-storage'

/** UI prefs for the loan EMI calculator (collapsible sections). */
export const LOAN_EMI_UI_STORAGE_KEY = 'finpal-loan-emi-ui'

export const loanEmiUiSchema = z.object({
  prepaymentsOpen: z.boolean(),
})

export type LoanEmiUiState = z.infer<typeof loanEmiUiSchema>

export const defaultLoanEmiUiState: LoanEmiUiState = {
  prepaymentsOpen: false,
}

const storage = createFormStorage<LoanEmiUiState>({
  key: LOAN_EMI_UI_STORAGE_KEY,
  schema: loanEmiUiSchema,
  defaults: defaultLoanEmiUiState,
})

export const loadLoanEmiUiState = storage.load
export const saveLoanEmiUiState = storage.save
export const clearLoanEmiUiState = storage.clear
