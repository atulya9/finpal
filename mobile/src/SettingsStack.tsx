import { useCallback, useEffect, useState } from 'react'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { AccountEditorScreen } from './screens/AccountEditorScreen'
import { AccountsScreen } from './screens/AccountsScreen'
import { BackupScreen } from './screens/BackupScreen'
import { BudgetEditorScreen } from './screens/BudgetEditorScreen'
import { BudgetsScreen } from './screens/BudgetsScreen'
import { CategoriesScreen } from './screens/CategoriesScreen'
import { CategoryEditorScreen } from './screens/CategoryEditorScreen'
import { LabelsScreen } from './screens/LabelsScreen'
import { NotificationsScreen } from './screens/NotificationsScreen'
import { PrivacyScreen } from './screens/PrivacyScreen'
import { ShortcutsScreen } from './screens/ShortcutsScreen'
import { SmsRulesScreen } from './screens/SmsRulesScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { TutorialScreen } from './screens/TutorialScreen'
import type { SettingsStackParamList } from './navigation'
import { loadCategoryRecords, type CategoryRecord } from './storage'

const Stack = createNativeStackNavigator<SettingsStackParamList>()

const screenOptions = {
  headerShown: false,
  animation: 'slide_from_right' as const,
  gestureEnabled: true,
}

export function SettingsStack({
  onStartupViewChange,
}: {
  onStartupViewChange?: () => void
}) {
  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen name="SettingsHome">
        {() => <SettingsScreen onStartupViewChange={onStartupViewChange} />}
      </Stack.Screen>
      <Stack.Screen name="Categories">
        {({ navigation }) => (
          <CategoriesScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="CategoryEditor">
        {(props) => <CategoryEditorRoute {...props} />}
      </Stack.Screen>
      <Stack.Screen name="Accounts">
        {({ navigation }) => (
          <AccountsScreen onBack={() => navigation.goBack()} />
        )}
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
        {({ navigation }) => (
          <BudgetsScreen onBack={() => navigation.goBack()} />
        )}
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
      <Stack.Screen name="Labels">
        {({ navigation }) => (
          <LabelsScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="SmsRules">
        {({ navigation }) => (
          <SmsRulesScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="Backup">
        {({ navigation }) => (
          <BackupScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="Privacy">
        {({ navigation }) => (
          <PrivacyScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="Shortcuts">
        {({ navigation }) => (
          <ShortcutsScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="Notifications">
        {({ navigation }) => (
          <NotificationsScreen onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="Tutorial">
        {({ navigation }) => (
          <TutorialScreen onBack={() => navigation.goBack()} />
        )}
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
