import {
  defaultLoanEmiValues,
  loanEmiFormSchema,
  migratePrepaymentLine,
  type LoanEmiFormValues,
} from '@/components/loan-emi/schema'

export const LOAN_EMI_STORAGE_KEY = 'finpal-loan-emi-inputs'

export function loadLoanEmiValues(): LoanEmiFormValues {
  if (typeof window === 'undefined') return defaultLoanEmiValues
  try {
    const raw = localStorage.getItem(LOAN_EMI_STORAGE_KEY)
    if (!raw) return defaultLoanEmiValues
    const parsed: unknown = JSON.parse(raw)
    const obj = parsed as Partial<LoanEmiFormValues> & { prepayments?: unknown[] }
    const prepayments = Array.isArray(obj.prepayments)
      ? obj.prepayments
          .map(migratePrepaymentLine)
          .filter((p): p is NonNullable<typeof p> => p != null)
      : defaultLoanEmiValues.prepayments
    const merged = {
      ...defaultLoanEmiValues,
      ...obj,
      prepayments,
    }
    const result = loanEmiFormSchema.safeParse(merged)
    return result.success ? result.data : defaultLoanEmiValues
  } catch {
    return defaultLoanEmiValues
  }
}

export function saveLoanEmiValues(values: LoanEmiFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultLoanEmiValues)) {
      localStorage.removeItem(LOAN_EMI_STORAGE_KEY)
      return
    }
    localStorage.setItem(LOAN_EMI_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearLoanEmiValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(LOAN_EMI_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedLoanEmiValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(LOAN_EMI_STORAGE_KEY) != null
}
