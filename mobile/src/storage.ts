import AsyncStorage from '@react-native-async-storage/async-storage'
import { getDb } from './db/client'
import {
  DEFAULT_SETTINGS,
  parseAppSettings,
  type AppSettings,
} from './appSettings'

export type { AppSettings } from './appSettings'

export { getDb, newId } from './db/client'
export { localMonthRange } from './db/util'
export {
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
  loadCategories,
  loadCategoryRecords,
  renameCategory,
  saveCategories,
  touchCategories,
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
  setBudgetDisplayOrder,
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
  updateAccount,
  type AccountInput,
  type AccountRecord,
} from './db/accounts'
export type { AccountType, BudgetRepeat, CategoryKind } from './db/types'
export {
  deleteTransaction,
  deleteTransactions,
  insertTransaction,
  loadTransactions,
  updateTransaction,
} from './db/transactions'

const SETTINGS_KEY = 'finpal.settings.v1'

/** Open the ledger (migrate + one-shot AsyncStorage import) before UI mounts. */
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
