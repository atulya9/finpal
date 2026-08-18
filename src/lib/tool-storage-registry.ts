import { clearAdvanceTaxValues, hasSavedAdvanceTaxValues } from '@/lib/advance-tax-storage'
import {
  clearCapitalGainsValues,
  hasSavedCapitalGainsValues,
} from '@/lib/capital-gains-storage'
import { clearFireValues, hasSavedFireValues } from '@/lib/fire-storage'
import { clearHraValues, hasSavedHraValues } from '@/lib/hra-storage'
import { clearCalculatorValues, hasSavedCalculatorValues } from '@/lib/income-tax-storage'
import { clearCalculatorUiState } from '@/lib/income-tax-ui-storage'
import { clearLoanEmiValues, hasSavedLoanEmiValues } from '@/lib/loan-emi-storage'
import { clearLoanEmiUiState } from '@/lib/loan-emi-ui-storage'
import {
  clearStepUpSipValues,
  hasSavedStepUpSipValues,
} from '@/lib/step-up-sip-storage'
import {
  clearTakeHomeValues,
  hasSavedTakeHomeValues,
} from '@/lib/take-home-storage'
import { clearToolTransfer } from '@/lib/tool-transfer'
import { TOOL_LABELS, TOOL_ORDER, type ToolId } from '@/tools/registry'

export type ToolStorageEntry = {
  id: ToolId
  label: string
  hasSaved: () => boolean
  clear: () => void
}

const STORAGE_BY_ID: Record<
  ToolId,
  { hasSaved: () => boolean; clear: () => void }
> = {
  'income-tax': {
    hasSaved: hasSavedCalculatorValues,
    clear: clearCalculatorValues,
  },
  'take-home': {
    hasSaved: hasSavedTakeHomeValues,
    clear: clearTakeHomeValues,
  },
  hra: {
    hasSaved: hasSavedHraValues,
    clear: clearHraValues,
  },
  'advance-tax': {
    hasSaved: hasSavedAdvanceTaxValues,
    clear: clearAdvanceTaxValues,
  },
  'capital-gains': {
    hasSaved: hasSavedCapitalGainsValues,
    clear: clearCapitalGainsValues,
  },
  fire: {
    hasSaved: hasSavedFireValues,
    clear: clearFireValues,
  },
  'step-up-sip': {
    hasSaved: hasSavedStepUpSipValues,
    clear: clearStepUpSipValues,
  },
  'loan-emi': {
    hasSaved: hasSavedLoanEmiValues,
    clear: clearLoanEmiValues,
  },
}

/** User-facing tool inputs shown in Settings (derived from registry order). */
export const TOOL_STORAGE_ENTRIES: readonly ToolStorageEntry[] = TOOL_ORDER.map((id) => ({
  id,
  label: TOOL_LABELS[id],
  hasSaved: STORAGE_BY_ID[id].hasSaved,
  clear: STORAGE_BY_ID[id].clear,
}))

/** Clear every tool form + UI prefs + pending handoff. */
export function clearAllToolStorage(): void {
  for (const entry of TOOL_STORAGE_ENTRIES) {
    entry.clear()
  }
  clearCalculatorUiState()
  clearLoanEmiUiState()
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
