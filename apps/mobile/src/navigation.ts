import type { NavigatorScreenParams } from '@react-navigation/native'
import type { HistoryFacet } from './activityFilters'
import type { AccountRecord } from './db/accounts'
import type { BudgetRecord } from './db/budgets'
import type { CategoryRecord } from './db/categories'
import type { RecurringEditorMode } from './screens/RecurringEditorScreen'
import type { ManualTransaction } from './types'

export type TabParamList = {
  Add: undefined
  Activity: NavigatorScreenParams<ActivityStackParamList> | undefined
  Settings: NavigatorScreenParams<SettingsStackParamList> | undefined
}

/**
 * Where "Open in Activity" came from, so Back can rebuild that stack
 * (History → month summary → drill-down) and restore Activity's own view.
 */
export type ActivityReturnTrip = {
  /** e.g. "Groceries · October 2026" */
  label: string
  routes: Array<
    | { name: 'History'; params?: ActivityStackParamList['History'] }
    | { name: 'HistoryMonth'; params: ActivityStackParamList['HistoryMonth'] }
    | { name: 'MonthDetail'; params: ActivityStackParamList['MonthDetail'] }
    | { name: 'Recurring'; params?: RecurringRoutes['Recurring'] }
    | { name: 'RecurringSeries'; params: RecurringRoutes['RecurringSeries'] }
  >
}

export type ActivityStackParamList = {
  ActivityHome:
    | {
        month?: string
        facet?: HistoryFacet
        returnTo?: ActivityReturnTrip
        /** A recurring bill's id: show its payments. Taken once. */
        series?: { id: string; name: string }
        /** Only texts to review. */
        review?: boolean
        /** A saved list's id: show its filter. Taken once. */
        list?: { id: string }
      }
    | undefined
  History: { year?: number } | undefined
  HistoryMonth: { month: string }
  /** `returning`: rebuilt by Activity's way back, so it fades in rather than pushing. */
  MonthDetail: { month: string; facet: HistoryFacet; returning?: boolean }
  TransactionEditor: { transaction: ManualTransaction }
} & RecurringRoutes

export type SettingsStackParamList = {
  SettingsHome: undefined
  Categories: undefined
  CategoryEditor: { kind: 'create' } | { kind: 'edit'; category: CategoryRecord }
  Accounts: undefined
  AccountEditor: { kind: 'create' } | { kind: 'edit'; account: AccountRecord }
  Budgets: undefined
  BudgetEditor: { kind: 'create' } | { kind: 'edit'; budget: BudgetRecord }
  Labels: undefined
  Lists: undefined
  ActivityCards: undefined
  Backup: undefined
  Handoff: undefined
  SmsRules: undefined
  Privacy: undefined
  Shortcuts: undefined
  Notifications: undefined
  Tours: undefined
} & RecurringRoutes

/** Recurring screens live in both stacks: Activity's bills line and Customize open them. */
export type RecurringRoutes = {
  Recurring: { month?: string } | undefined
  RecurringSeries: { seriesId: string }
  RecurringEditor: RecurringEditorMode
}
