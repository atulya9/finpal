import {
  defaultLoanEmiValues,
  loanEmiFormSchema,
  migratePrepaymentLine,
  type LoanEmiFormValues,
} from '@/components/loan-emi/schema'
import { createFormStorage } from '@/lib/form-storage'

export const LOAN_EMI_STORAGE_KEY = 'finpal-loan-emi-inputs'

const storage = createFormStorage<LoanEmiFormValues>({
  key: LOAN_EMI_STORAGE_KEY,
  schema: loanEmiFormSchema,
  defaults: defaultLoanEmiValues,
  prepare: (parsed) => {
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    const obj = parsed as Partial<LoanEmiFormValues> & { prepayments?: unknown[] }
    const prepayments = Array.isArray(obj.prepayments)
      ? obj.prepayments
          .map(migratePrepaymentLine)
          .filter((p): p is NonNullable<typeof p> => p != null)
      : defaultLoanEmiValues.prepayments
    return {
      ...defaultLoanEmiValues,
      ...obj,
      prepayments,
    }
  },
})

export const loadLoanEmiValues = storage.load
export const saveLoanEmiValues = storage.save
export const clearLoanEmiValues = storage.clear
export const hasSavedLoanEmiValues = storage.hasSaved
