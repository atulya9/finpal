import { useCallback, useEffect, useState } from 'react'
import { NavigationContainer, DefaultTheme } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ScrollableTabBar } from './src/components/ScrollableTabBar'
import { ActivityScreen } from './src/screens/ActivityScreen'
import { EntryScreen } from './src/screens/EntryScreen'
import { SettingsScreen } from './src/screens/SettingsScreen'
import type { TabParamList } from './src/navigation'
import { loadSettings, readyLedger } from './src/storage'
import { colors } from './src/theme'

void SplashScreen.preventAutoHideAsync()

const Tab = createBottomTabNavigator<TabParamList>()

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    primary: colors.primary,
  },
}

export default function App() {
  const [initialRoute, setInitialRoute] = useState<
    'Add' | 'Activity' | null
  >(null)
  const [activityRefresh, setActivityRefresh] = useState(0)
  const [entryFocus, setEntryFocus] = useState(0)

  useEffect(() => {
    void (async () => {
      try {
        const [s] = await Promise.all([loadSettings(), readyLedger()])
        setInitialRoute(s.startupView === 'activity' ? 'Activity' : 'Add')
      } finally {
        await SplashScreen.hideAsync()
      }
    })()
  }, [])

  const onStartupViewChange = useCallback(() => {
    void loadSettings().then((s) => {
      setInitialRoute(s.startupView === 'activity' ? 'Activity' : 'Add')
    })
  }, [])

  if (initialRoute === null) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
      </SafeAreaProvider>
    )
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navTheme}>
        <StatusBar style="dark" />
        <Tab.Navigator
          key={initialRoute}
          initialRouteName={initialRoute}
          tabBar={(props) => <ScrollableTabBar {...props} />}
          backBehavior="none"
          screenOptions={{
            headerShown: false,
          }}
          screenListeners={{
            state: (e) => {
              const route = e.data.state?.routes[e.data.state.index]
              if (route?.name === 'Add') {
                setEntryFocus((n) => n + 1)
              }
              if (route?.name === 'Activity') {
                setActivityRefresh((n) => n + 1)
              }
            },
          }}
        >
          <Tab.Screen
            name="Add"
            options={{
              title: 'Add',
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="add-circle-outline" size={size} color={color} />
              ),
            }}
          >
            {() => (
              <EntryScreen
                focusKey={entryFocus}
                onSaved={() => setActivityRefresh((n) => n + 1)}
              />
            )}
          </Tab.Screen>
          <Tab.Screen
            name="Activity"
            options={{
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="list" size={size} color={color} />
              ),
            }}
          >
            {() => <ActivityScreen refreshKey={activityRefresh} />}
          </Tab.Screen>
          <Tab.Screen
            name="Settings"
            options={{
              title: 'Customize',
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="settings-outline" size={size} color={color} />
              ),
            }}
          >
            {() => (
              <SettingsScreen onStartupViewChange={onStartupViewChange} />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  )
}
