import type { NavigatorScreenParams } from '@react-navigation/native'
import type { AccountRecord } from './db/accounts'
import type { BudgetRecord } from './db/budgets'
import type { CategoryRecord } from './db/categories'
import type { ManualTransaction } from './types'

export type TabParamList = {
  Add: undefined
  Activity: NavigatorScreenParams<ActivityStackParamList> | undefined
  Settings: NavigatorScreenParams<SettingsStackParamList> | undefined
}

export type ActivityStackParamList = {
  ActivityHome: { month?: string } | undefined
  History: { year?: number } | undefined
  HistoryMonth: { month: string }
  TransactionEditor: { transaction: ManualTransaction }
}

export type SettingsStackParamList = {
  SettingsHome: undefined
  Categories: undefined
  CategoryEditor:
    | { kind: 'create' }
    | { kind: 'edit'; category: CategoryRecord }
  Accounts: undefined
  AccountEditor:
    | { kind: 'create' }
    | { kind: 'edit'; account: AccountRecord }
  Budgets: undefined
  BudgetEditor:
    | { kind: 'create' }
    | { kind: 'edit'; budget: BudgetRecord }
  Labels: undefined
  Backup: undefined
  SmsRules: undefined
  Privacy: undefined
  Shortcuts: undefined
  Notifications: undefined
  Tutorial: undefined
}
