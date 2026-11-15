import { useCallback, useEffect, useState } from 'react'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { AccountEditorScreen } from './screens/AccountEditorScreen'
import { AccountsScreen } from './screens/AccountsScreen'
import { BackupScreen } from './screens/BackupScreen'
import { BudgetEditorScreen } from './screens/BudgetEditorScreen'
import { ActivityCardsScreen } from './screens/ActivityCardsScreen'
import { BudgetsScreen } from './screens/BudgetsScreen'
import { CategoriesScreen } from './screens/CategoriesScreen'
import { CategoryEditorScreen } from './screens/CategoryEditorScreen'
import { HandoffScreen } from './screens/HandoffScreen'
import { LabelsScreen } from './screens/LabelsScreen'
import { NotificationsScreen } from './screens/NotificationsScreen'
import { PrivacyScreen } from './screens/PrivacyScreen'
import { RecurringEditorScreen } from './screens/RecurringEditorScreen'
import { RecurringScreen } from './screens/RecurringScreen'
import { RecurringSeriesScreen } from './screens/RecurringSeriesScreen'
import { ShortcutsScreen } from './screens/ShortcutsScreen'
import { SmsRulesScreen } from './screens/SmsRulesScreen'
import { ListsScreen } from './screens/ListsScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { ToursScreen } from './screens/ToursScreen'
import type { SettingsStackParamList } from './navigation'
import { sceneLayout } from './ui/ContentColumn'
import { loadCategoryRecords, type CategoryRecord } from './storage'

const Stack = createNativeStackNavigator<SettingsStackParamList>()

const screenOptions = {
  headerShown: false,
  animation: 'slide_from_right' as const,
  gestureEnabled: true,
}

export function SettingsStack({ onStartupViewChange }: { onStartupViewChange?: () => void }) {
  return (
    <Stack.Navigator screenOptions={screenOptions} screenLayout={sceneLayout}>
      <Stack.Screen name="SettingsHome">
        {() => <SettingsScreen onStartupViewChange={onStartupViewChange} />}
      </Stack.Screen>
      <Stack.Screen name="Categories">
        {({ navigation }) => <CategoriesScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="CategoryEditor">
        {(props) => <CategoryEditorRoute {...props} />}
      </Stack.Screen>
      <Stack.Screen name="Accounts">
        {({ navigation }) => <AccountsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="AccountEditor">
        {({ navigation, route }) => (
          <AccountEditorScreen
            mode={route.params}
            onBack={() => navigation.goBack()}
            onSaved={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Budgets">
        {({ navigation }) => <BudgetsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="BudgetEditor">
        {({ navigation, route }) => (
          <BudgetEditorScreen
            mode={route.params}
            onBack={() => navigation.goBack()}
            onSaved={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Recurring">
        {({ navigation, route }) => (
          <RecurringScreen
            month={route.params?.month}
            backLabel="Customize"
            onBack={() => navigation.goBack()}
            onOpenSeries={(seriesId) => navigation.push('RecurringSeries', { seriesId })}
            onCreate={() => navigation.push('RecurringEditor', { kind: 'create' })}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="RecurringSeries">
        {({ navigation, route }) => (
          <RecurringSeriesScreen
            seriesId={route.params.seriesId}
            onBack={() => navigation.goBack()}
            onEdit={() =>
              navigation.push('RecurringEditor', { kind: 'edit', seriesId: route.params.seriesId })
            }
            onOpenTransaction={(transaction) =>
              // The editor lives on the Activity tab.
              navigation.getParent()?.navigate('Activity', {
                screen: 'TransactionEditor',
                params: { transaction },
              })
            }
            onOpenInActivity={(series) =>
              // Over on the Activity tab, with the bill under it so the way back returns there.
              navigation.getParent()?.navigate('Activity', {
                screen: 'ActivityHome',
                params: {
                  series: { id: series.id, name: series.name },
                  returnTo: {
                    label: series.name,
                    routes: [{ name: 'RecurringSeries', params: { seriesId: series.id } }],
                  },
                },
              })
            }
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="RecurringEditor">
        {({ navigation, route }) => (
          <RecurringEditorScreen
            mode={route.params}
            onBack={() => navigation.goBack()}
            onSaved={(seriesId) =>
              route.params.kind === 'edit'
                ? navigation.goBack()
                : navigation.replace('RecurringSeries', { seriesId })
            }
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Lists">
        {({ navigation }) => (
          <ListsScreen
            onBack={() => navigation.goBack()}
            onOpen={(list) =>
              navigation.getParent()?.navigate('Activity', {
                screen: 'ActivityHome',
                params: { list: { id: list.id } },
              })
            }
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="ActivityCards">
        {({ navigation }) => <ActivityCardsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Labels">
        {({ navigation }) => <LabelsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="SmsRules">
        {({ navigation }) => <SmsRulesScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Backup">
        {({ navigation }) => <BackupScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Handoff">
        {({ navigation }) => <HandoffScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Privacy">
        {({ navigation }) => <PrivacyScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Shortcuts">
        {({ navigation }) => <ShortcutsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Notifications">
        {({ navigation }) => <NotificationsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="Tours">
        {({ navigation }) => <ToursScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
    </Stack.Navigator>
  )
}

function CategoryEditorRoute({
  navigation,
  route,
}: NativeStackScreenProps<SettingsStackParamList, 'CategoryEditor'>) {
  const [existing, setExisting] = useState<CategoryRecord[]>([])

  const reload = useCallback(async () => {
    setExisting(await loadCategoryRecords())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return (
    <CategoryEditorScreen
      mode={route.params}
      existing={existing}
      onBack={() => navigation.goBack()}
      onSaved={() => navigation.goBack()}
    />
  )
}
