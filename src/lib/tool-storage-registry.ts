import { clearAdvanceTaxValues, hasSavedAdvanceTaxValues } from '@/lib/advance-tax-storage'
import { clearCalculatorValues, hasSavedCalculatorValues } from '@/lib/income-tax-storage'
import { clearCalculatorUiState } from '@/lib/income-tax-ui-storage'
import {
  clearCapitalGainsValues,
  hasSavedCapitalGainsValues,
} from '@/lib/capital-gains-storage'
import { clearFireValues, hasSavedFireValues } from '@/lib/fire-storage'
import { clearHraValues, hasSavedHraValues } from '@/lib/hra-storage'
import { clearLoanEmiValues, hasSavedLoanEmiValues } from '@/lib/loan-emi-storage'
import {
  clearStepUpSipValues,
  hasSavedStepUpSipValues,
} from '@/lib/step-up-sip-storage'
import {
  clearTakeHomeValues,
  hasSavedTakeHomeValues,
} from '@/lib/take-home-storage'
import { clearToolTransfer } from '@/lib/tool-transfer'

export type ToolStorageEntry = {
  id: string
  label: string
  hasSaved: () => boolean
  clear: () => void
}

/** User-facing tool inputs shown in Settings (clear status). */
export const TOOL_STORAGE_ENTRIES: readonly ToolStorageEntry[] = [
  {
    id: 'income-tax',
    label: 'Income tax',
    hasSaved: hasSavedCalculatorValues,
    clear: clearCalculatorValues,
  },
  {
    id: 'take-home',
    label: 'Take-home salary',
    hasSaved: hasSavedTakeHomeValues,
    clear: clearTakeHomeValues,
  },
  {
    id: 'hra',
    label: 'HRA exemption',
    hasSaved: hasSavedHraValues,
    clear: clearHraValues,
  },
  {
    id: 'advance-tax',
    label: 'Advance tax',
    hasSaved: hasSavedAdvanceTaxValues,
    clear: clearAdvanceTaxValues,
  },
  {
    id: 'capital-gains',
    label: 'Capital gains',
    hasSaved: hasSavedCapitalGainsValues,
    clear: clearCapitalGainsValues,
  },
  {
    id: 'fire',
    label: 'FIRE',
    hasSaved: hasSavedFireValues,
    clear: clearFireValues,
  },
  {
    id: 'step-up-sip',
    label: 'Step-up SIP',
    hasSaved: hasSavedStepUpSipValues,
    clear: clearStepUpSipValues,
  },
  {
    id: 'loan-emi',
    label: 'Loan EMI',
    hasSaved: hasSavedLoanEmiValues,
    clear: clearLoanEmiValues,
  },
] as const

/** Clear every tool form + UI prefs + pending handoff. */
export function clearAllToolStorage(): void {
  for (const entry of TOOL_STORAGE_ENTRIES) {
    entry.clear()
  }
  clearCalculatorUiState()
  clearToolTransfer()
}

export function anyToolStorageSaved(): boolean {
  return TOOL_STORAGE_ENTRIES.some((e) => e.hasSaved())
}

export function toolStorageSavedMap(): Record<string, boolean> {
  const map: Record<string, boolean> = {}
  for (const entry of TOOL_STORAGE_ENTRIES) {
    map[entry.id] = entry.hasSaved()
  }
  return map
}
