import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { Appearance } from 'react-native'
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ActivityStack } from './src/ActivityStack'
import { SettingsStack } from './src/SettingsStack'
import { ScrollableTabBar } from './src/components/ScrollableTabBar'
import { EntryScreen } from './src/screens/EntryScreen'
import { ThemeProvider, useTheme } from './src/ThemeContext'
import type { TabParamList } from './src/navigation'
import { loadSettings, readyLedger, type AppSettings } from './src/storage'

void SplashScreen.preventAutoHideAsync()

const Tab = createBottomTabNavigator<TabParamList>()

export default function App() {
  const [boot, setBoot] = useState<AppSettings | null>(null)
  const [initialRoute, setInitialRoute] = useState<'Add' | 'Activity' | null>(
    null,
  )
  const [activityRefresh, setActivityRefresh] = useState(0)
  const [entryFocus, setEntryFocus] = useState(0)

  useEffect(() => {
    void (async () => {
      try {
        const [s] = await Promise.all([loadSettings(), readyLedger()])
        setBoot(s)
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

  if (boot === null || initialRoute === null) {
    return (
      <SafeAreaProvider>
        <StatusBar
          style={Appearance.getColorScheme() === 'dark' ? 'light' : 'dark'}
        />
      </SafeAreaProvider>
    )
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider initial={boot}>
        <ThemedApp
          initialRoute={initialRoute}
          activityRefresh={activityRefresh}
          setActivityRefresh={setActivityRefresh}
          entryFocus={entryFocus}
          setEntryFocus={setEntryFocus}
          onStartupViewChange={onStartupViewChange}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

function ThemedApp({
  initialRoute,
  activityRefresh,
  setActivityRefresh,
  entryFocus,
  setEntryFocus,
  onStartupViewChange,
}: {
  initialRoute: 'Add' | 'Activity'
  activityRefresh: number
  setActivityRefresh: Dispatch<SetStateAction<number>>
  entryFocus: number
  setEntryFocus: Dispatch<SetStateAction<number>>
  onStartupViewChange: () => void
}) {
  const { colors, scheme } = useTheme()
  const navTheme = useMemo(
    () => ({
      ...(scheme === 'dark' ? DarkTheme : DefaultTheme),
      colors: {
        ...(scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        primary: colors.primary,
      },
    }),
    [colors, scheme],
  )

  return (
    <>
      <NavigationContainer theme={navTheme}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Tab.Navigator
          key={initialRoute}
          initialRouteName={initialRoute}
          tabBar={(props) => <ScrollableTabBar {...props} />}
          backBehavior="none"
          screenOptions={{
            headerShown: false,
            animation: 'fade',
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
            {() => <ActivityStack refreshKey={activityRefresh} />}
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
              <SettingsStack onStartupViewChange={onStartupViewChange} />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </>
  )
}
