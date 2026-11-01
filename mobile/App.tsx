import './src/backup/preMigrationDevice'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { Appearance, Text, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { ActivityStack, popActivityStackToHome } from './src/ActivityStack'
import { SettingsStack } from './src/SettingsStack'
import { ScrollableTabBar } from './src/components/ScrollableTabBar'
import { LabelChipMeasurer } from './src/components/LabelChipMeasurer'
import { Toast } from './src/components/Toast'
import { TourOverlay } from './src/components/TourOverlay'
import { TourProvider } from './src/TourContext'
import { ToastProvider } from './src/ToastContext'
import { EntryScreen } from './src/screens/EntryScreen'
import { useNotifications } from './src/notifications/useNotifications'
import { useSmsCapture } from './src/sms/useSmsCapture'
import { WelcomeScreen } from './src/screens/WelcomeScreen'
import { SmsConsentProvider, useSmsConsent } from './src/SmsConsentContext'
import { OnboardingScanProvider } from './src/OnboardingScanContext'
import { ScanStripFrame } from './src/components/OnboardingScanStrip'
import { GettingStartedHost } from './src/components/GettingStartedHost'
import { useToast } from './src/ToastContext'
import { pumpSmsCapture } from './src/sms/inbox'
import type { TrackingChoice } from './src/gettingStarted'
import { offerActivityStart } from './src/offerActivityStart'
import { ThemeProvider, useTheme } from './src/ThemeContext'
import { SchemaError } from './src/db/client'
import { startAutoBackupCatchUp } from './src/backup/autoBackupDevice'
import { darkColors, lightColors } from './src/theme'
import { ContentColumn, SceneFrame } from './src/ui/ContentColumn'
import type { TabParamList } from './src/navigation'
import { recordDebugError, setDebugLogEnabled } from './src/debug/capture'
import {
  loadSettings,
  noteExistingLedger,
  readyLedger,
  updateSettings,
  type AppSettings,
} from './src/storage'

void SplashScreen.preventAutoHideAsync()

const Tab = createBottomTabNavigator<TabParamList>()

/** Tab scenes only. The bar stays full width and keeps its own bottom inset. */
function sceneLayout({ children }: { children: ReactNode }) {
  return <SceneFrame>{children}</SceneFrame>
}

export default function App() {
  const [boot, setBoot] = useState<AppSettings | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  const [initialRoute, setInitialRoute] = useState<'Add' | 'Activity' | null>(null)
  const [activityRefresh, setActivityRefresh] = useState(0)
  const [entryFocus, setEntryFocus] = useState(0)
  const [welcomeDismissed, setWelcomeDismissed] = useState(false)
  /** Picked bank texts, then Not now or a denial. Told once where to turn it on. */
  const [smsSkipped, setSmsSkipped] = useState(false)
  const [welcomeChoice, setWelcomeChoice] = useState<TrackingChoice | null>(null)
  const welcomeLock = useRef(false)

  useEffect(() => startAutoBackupCatchUp(), [])

  useEffect(() => {
    void (async () => {
      try {
        try {
          const early = await loadSettings()
          setDebugLogEnabled(early.debugLog)
        } catch {
          // The ledger open below still runs. Logging stays at the on-disk flag.
        }
        await readyLedger()
        const s = await noteExistingLedger()
        setDebugLogEnabled(s.debugLog)
        setBoot(s)
        setInitialRoute(s.startupView === 'activity' ? 'Activity' : 'Add')
        // Catches SMS turned on outside Customize, e.g. in system settings.
        if (s.startSheetSeen) {
          void offerActivityStart({
            onSettings: (next) =>
              setInitialRoute(next.startupView === 'activity' ? 'Activity' : 'Add'),
          })
        }
      } catch (error) {
        recordDebugError(error, 'boot', 'fatal')
        setBootError(
          error instanceof SchemaError
            ? error.message
            : "Finpal couldn't open its data. Close and reopen the app.",
        )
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

  const finishWelcome = useCallback(async (choice: TrackingChoice, skipped: boolean) => {
    if (welcomeLock.current) return
    welcomeLock.current = true
    try {
      // Bank-text users live on Activity, so it opens there.
      // That choice already answers the one-time prompt.
      await updateSettings({
        startSheetSeen: true,
        gettingStartedPending: choice,
        ...(choice === 'sms'
          ? { startupView: 'activity' as const, activityStartOffered: true }
          : {}),
      })
    } catch {
      // Still enter the app. The flag can be written on a later launch.
    }
    if (choice === 'sms') setInitialRoute('Activity')
    setWelcomeChoice(choice)
    setSmsSkipped(skipped)
    setWelcomeDismissed(true)
  }, [])

  if (bootError) {
    const dark = Appearance.getColorScheme() === 'dark'
    const colors = dark ? darkColors : lightColors
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.background }}>
          <StatusBar style={dark ? 'light' : 'dark'} />
          <SafeAreaView edges={['left', 'right']} style={{ flex: 1 }}>
            <ContentColumn>
              <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
                <Text style={{ color: colors.text, fontSize: 16, textAlign: 'center' }}>
                  {bootError}
                </Text>
              </View>
            </ContentColumn>
          </SafeAreaView>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    )
  }

  if (boot === null || initialRoute === null) {
    const dark = Appearance.getColorScheme() === 'dark'
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider
          style={{
            flex: 1,
            backgroundColor: dark ? darkColors.background : lightColors.background,
          }}
        >
          <StatusBar style={dark ? 'light' : 'dark'} />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    )
  }

  // noteExistingLedger sets startSheetSeen when rows already exist.
  const showWelcome = !boot.startSheetSeen && !welcomeDismissed

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider initial={boot}>
          <SmsConsentProvider>
            {showWelcome ? (
              <WelcomeHost onDone={(choice, skipped) => void finishWelcome(choice, skipped)} />
            ) : (
              <ThemedApp
                initialRoute={initialRoute}
                activityRefresh={activityRefresh}
                setActivityRefresh={setActivityRefresh}
                entryFocus={entryFocus}
                setEntryFocus={setEntryFocus}
                onStartupViewChange={onStartupViewChange}
                gettingStarted={welcomeChoice ?? boot.gettingStartedPending}
                scanNow={welcomeChoice === 'sms'}
                smsSkipped={smsSkipped}
              />
            )}
          </SmsConsentProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

function WelcomeHost({
  onDone,
}: {
  onDone: (choice: TrackingChoice, smsSkipped: boolean) => void
}) {
  const { scheme } = useTheme()
  const { requestSmsWithDisclosure } = useSmsConsent()
  const [busy, setBusy] = useState(false)

  const onChoose = useCallback(
    async (choice: TrackingChoice) => {
      if (busy) return
      if (choice === 'manual') {
        onDone('manual', false)
        return
      }
      setBusy(true)
      try {
        // Disclosure, then the system dialog. Not now or a denial carries on as manual.
        const consent = await requestSmsWithDisclosure()
        if (consent.kind === 'granted') {
          pumpSmsCapture()
          onDone('sms', false)
        } else {
          onDone('manual', true)
        }
      } catch {
        onDone('manual', true)
      } finally {
        setBusy(false)
      }
    },
    [busy, onDone, requestSmsWithDisclosure],
  )

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <WelcomeScreen onChoose={(choice) => void onChoose(choice)} busy={busy} />
    </>
  )
}

/** One line after bank texts were skipped during onboarding. */
function SmsSkippedNotice({ show }: { show: boolean }) {
  const toast = useToast()
  const shown = useRef(false)
  useEffect(() => {
    if (!show || shown.current) return
    shown.current = true
    toast.show({
      message: 'Tracking manually. Turn on bank texts any time in Customize → Privacy.',
      durationMs: 5000,
    })
  }, [show, toast])
  return null
}

function ThemedApp({
  initialRoute,
  activityRefresh,
  setActivityRefresh,
  entryFocus,
  setEntryFocus,
  onStartupViewChange,
  gettingStarted,
  scanNow,
  smsSkipped,
}: {
  initialRoute: 'Add' | 'Activity'
  activityRefresh: number
  setActivityRefresh: Dispatch<SetStateAction<number>>
  entryFocus: number
  setEntryFocus: Dispatch<SetStateAction<number>>
  onStartupViewChange: () => void
  gettingStarted: TrackingChoice | null
  /** Bank texts were just allowed on the welcome screen. */
  scanNow: boolean
  smsSkipped: boolean
}) {
  const { colors, scheme } = useTheme()
  const [navReady, setNavReady] = useState(false)
  const onSmsBooked = useCallback(() => {
    setActivityRefresh((count) => count + 1)
  }, [setActivityRefresh])
  useSmsCapture(onSmsBooked)
  const navigationRef = useNavigationContainerRef<TabParamList>()
  useNotifications(navigationRef, onSmsBooked)
  const [activityResetKey, setActivityResetKey] = useState(0)
  const returnActivityToCurrentMonth = useCallback(() => {
    popActivityStackToHome(navigationRef)
    setActivityResetKey((key) => key + 1)
  }, [navigationRef])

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
    <OnboardingScanProvider
      run={scanNow}
      resume={gettingStarted === 'sms' && !scanNow}
      onBooked={onSmsBooked}
    >
      <TourProvider navigationRef={navigationRef}>
        <ToastProvider>
          <NavigationContainer
            ref={navigationRef}
            theme={navTheme}
            onReady={() => setNavReady(true)}
          >
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            <View style={{ flex: 1 }}>
              <ScanStripFrame
                onReview={(month) =>
                  navigationRef.navigate('Activity', {
                    screen: 'ActivityHome',
                    params: { review: true, month: month ?? undefined },
                  })
                }
              >
                <Tab.Navigator
                  key={initialRoute}
                  initialRouteName={initialRoute}
                  tabBar={(props) => <ScrollableTabBar {...props} />}
                  backBehavior="none"
                  screenLayout={sceneLayout}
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
                    listeners={({ navigation }) => ({
                      // Only a second tap on Activity, while it is already showing.
                      // Arriving from another tab must leave an open edit where it was.
                      tabPress: () => {
                        const state = navigation.getState()
                        if (state.routes[state.index]?.name !== 'Activity') return
                        returnActivityToCurrentMonth()
                      },
                    })}
                  >
                    {() => (
                      <ActivityStack refreshKey={activityRefresh} resetKey={activityResetKey} />
                    )}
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
                    {() => <SettingsStack onStartupViewChange={onStartupViewChange} />}
                  </Tab.Screen>
                </Tab.Navigator>
              </ScanStripFrame>
              <Toast />
              <LabelChipMeasurer />
              <TourOverlay />
              <GettingStartedHost
                navigationRef={navigationRef}
                ready={navReady}
                pending={gettingStarted}
                intro={scanNow}
              />
              <SmsSkippedNotice show={smsSkipped} />
            </View>
          </NavigationContainer>
        </ToastProvider>
      </TourProvider>
    </OnboardingScanProvider>
  )
}
