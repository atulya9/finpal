import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  applySettingsPatch,
  parseAppSettings,
  type AppSettings,
  type SettingsPatch,
} from './appSettings'
import { getDb } from './db/client'
import {
  countTransactions,
  deleteTransaction,
  deleteTransactions,
  insertTransaction,
  latestTransactionMonth,
  loadTransactionById,
  loadTransactionYears,
  loadTransactions,
  setTransactionsConfirmed,
  setTransactionsIgnored,
  updateTransaction,
} from './db/transactions'

export type { AppSettings } from './appSettings'

export { getDb, newId } from './db/client'
export { localMonthRange } from './db/util'
export { loadPastRuleRows, loadSmsRules, saveUserSmsRules, type SmsRuleInput } from './db/smsRules'
export {
  loadTransactionEditSnapshot,
  restoreTransactionEditSnapshot,
  type TransactionEditSnapshot,
} from './db/transactionEdits'
export {
  REMEMBER_FIELDS,
  loadMerchantPreferenceStatus,
  type MerchantPreferenceStatus,
  type RememberField,
} from './db/merchantPreferences'
export { undoMerchantPreference, type SaveEnrichmentOptions } from './db/smsEnrichment'
export { differsFromPreference } from './merchantPreferenceDiff'
export {
  countRulesUsingLabels,
  createLabel,
  deleteLabel,
  deleteLabels,
  loadLabelRecords,
  setLabelOrder,
  updateLabel,
  type LabelRecord,
} from './db/labels'
export {
  addCategory,
  createCategory,
  deleteCategory,
  deleteCategories,
  countRulesUsingCategories,
  loadCategories,
  loadCategoryRecords,
  renameCategory,
  saveCategories,
  setCategoryOrder,
  updateCategory,
  type CategoryInput,
  type CategoryRecord,
} from './db/categories'
export {
  BUDGET_COLORS,
  createBudget,
  deleteBudget,
  deleteBudgets,
  loadAllBudgetProgress,
  loadBudgetRecords,
  pickUnusedBudgetColor,
  setBudgetPinOrder,
  updateBudget,
  type BudgetInput,
  type BudgetProgress,
  type BudgetRecord,
} from './db/budgets'
export {
  createAccount,
  deleteAccount,
  deleteAccounts,
  loadAccountRecords,
  mergeAccounts,
  updateAccount,
  type AccountInput,
  type AccountRecord,
} from './db/accounts'
export { loadAccountBalances, loadAccountOpening } from './db/accountBalances'
export { NO_OPENING, type AccountOpening } from './db/accountFields'
export type { AccountType, BudgetEvery, CategoryKind } from './db/types'
export {
  countTransactions,
  deleteTransaction,
  deleteTransactions,
  insertTransaction,
  latestTransactionMonth,
  loadTransactionById,
  loadTransactionYears,
  loadTransactions,
  setTransactionsConfirmed,
  setTransactionsIgnored,
  updateTransaction,
}

const SETTINGS_KEY = 'finpal.settings.v1'

/** Open the ledger before UI mounts. Settings stay in AsyncStorage. */
export async function readyLedger(): Promise<void> {
  await getDb()
}

export async function loadSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY)
  if (!raw) return parseAppSettings(null)
  try {
    return parseAppSettings(JSON.parse(raw))
  } catch {
    return parseAppSettings(null)
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  // Mirror the pre-palette fields for one release so a downgrade or an older
  // build restoring this backup keeps AMOLED and the accents.
  const legacy = {
    amoled: settings.themeDark.palette === 'black',
    accentLight: settings.themeLight.accent,
    accentDark: settings.themeDark.accent,
  }
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, ...legacy }))
}

let settingsWrite: Promise<unknown> = Promise.resolve()

/** Merge into the latest saved settings. Writes are queued so two callers cannot clobber each other. */
export function updateSettings(patch: SettingsPatch): Promise<AppSettings> {
  const run = settingsWrite.then(async () => {
    const next = applySettingsPatch(await loadSettings(), patch)
    await saveSettings(next)
    return next
  })
  settingsWrite = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/**
 * Rows already on the phone mean the first-save intro has happened.
 * Call after the ledger is open.
 */
export async function noteExistingLedger(): Promise<AppSettings> {
  const [settings, n] = await Promise.all([loadSettings(), countTransactions()])
  if (n === 0 || (settings.hasSavedTransaction && settings.startSheetSeen)) {
    return settings
  }
  const next = {
    ...settings,
    hasSavedTransaction: true,
    startSheetSeen: true,
  }
  await saveSettings(next)
  return next
}
