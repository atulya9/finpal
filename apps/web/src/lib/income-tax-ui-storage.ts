/** UI prefs for the income tax calculator (collapsible sections, etc.). */

export const CALCULATOR_UI_STORAGE_KEY = 'finpal-income-tax-ui'

export interface CalculatorUiState {
  exemptionsOpen: boolean
  section80Open: boolean
  additionalOpen: boolean
}

export const defaultCalculatorUiState: CalculatorUiState = {
  exemptionsOpen: false,
  section80Open: false,
  additionalOpen: false,
}

export function loadCalculatorUiState(): CalculatorUiState {
  if (typeof window === 'undefined') return defaultCalculatorUiState
  try {
    const raw = localStorage.getItem(CALCULATOR_UI_STORAGE_KEY)
    if (!raw) return defaultCalculatorUiState
    const parsed = JSON.parse(raw) as Partial<CalculatorUiState>
    return {
      exemptionsOpen: Boolean(parsed.exemptionsOpen),
      section80Open: Boolean(parsed.section80Open),
      additionalOpen: Boolean(parsed.additionalOpen),
    }
  } catch {
    return defaultCalculatorUiState
  }
}

export function saveCalculatorUiState(state: CalculatorUiState): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(CALCULATOR_UI_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore quota / private mode
  }
}

export function clearCalculatorUiState(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(CALCULATOR_UI_STORAGE_KEY)
  } catch {
    // ignore
  }
}
