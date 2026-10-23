import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  DEFAULT_SETTINGS,
  parseAppSettings,
  type AppSettings,
} from './appSettings'
import { getDb } from './db/client'
import {
  countTransactions,
  deleteTransaction,
  deleteTransactions,
  insertTransaction,
  loadTransactionById,
  loadTransactionYears,
  loadTransactions,
  setTransactionsIgnored,
  updateTransaction,
} from './db/transactions'

export type { AppSettings } from './appSettings'

export { getDb, newId } from './db/client'
export { localMonthRange } from './db/util'
export { loadSmsRules, saveUserSmsRules, type SmsRuleInput } from './db/smsRules'
export { loadTransactionEditSnapshot, restoreTransactionEditSnapshot, type TransactionEditSnapshot } from './db/transactionEdits'
export { loadMerchantPreferenceStatus, type MerchantPreferenceStatus } from './db/merchantPreferences'
export { undoMerchantPreference, type SaveEnrichmentOptions } from './db/smsEnrichment'
export { differsFromPreference } from './merchantPreferenceDiff'
export {
  countRulesUsingLabels,
  createLabel,
  deleteLabel,
  deleteLabels,
  loadLabelRecords,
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
export type { AccountType, BudgetEvery, CategoryKind } from './db/types'
export {
  countTransactions,
  deleteTransaction,
  deleteTransactions,
  insertTransaction,
  loadTransactionById,
  loadTransactionYears,
  loadTransactions,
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
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    return parseAppSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

let settingsWrite: Promise<unknown> = Promise.resolve()

/** Merge into the latest saved settings. Writes are queued so two callers cannot clobber each other. */
export function updateSettings(
  patch: Partial<AppSettings>,
): Promise<AppSettings> {
  const run = settingsWrite.then(async () => {
    const next = { ...(await loadSettings()), ...patch }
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
  const [settings, n] = await Promise.all([
    loadSettings(),
    countTransactions(),
  ])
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
