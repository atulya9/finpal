import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import { appLock } from '../appLockDevice'
import { debugLogSnapshot, debugReportsConfigured, setDebugLogEnabled } from '../debug/capture'
import { pumpSmsCapture, smsListenerInstalled } from '../sms/inbox'
import { openSmsSettings, readSmsAccess, type SmsAccess } from '../sms/permissions'
import { offerActivityStart } from '../offerActivityStart'
import { loadSettings, updateSettings } from '../storage'
import { font, space, type ThemeColors } from '../theme'
import { BackButton, Card } from '../ui'
import { useSmsConsent } from '../SmsConsentContext'
import { useThemedStyles } from '../ThemeContext'
import { useToast } from '../ToastContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

function debugBody(reports: boolean): string {
  if (reports) return 'Send anonymized error and crash reports to Finpal for improving the app.'
  return 'Errors stay on this phone. This build does not send them.'
}

export function PrivacyScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const toast = useToast()
  const { requestSmsWithDisclosure } = useSmsConsent()
  const [access, setAccess] = useState<SmsAccess | null>(null)
  const [busy, setBusy] = useState(false)
  const [debugOn, setDebugOn] = useState<boolean | null>(null)
  const [debugBusy, setDebugBusy] = useState(false)
  const debugWrite = useRef(0)
  const [lockOn, setLockOn] = useState<boolean | null>(null)
  const [lockBusy, setLockBusy] = useState(false)
  const lockWrite = useRef(0)

  const refresh = useCallback(() => {
    void readSmsAccess().then(setAccess)
    const seen = debugWrite.current
    void loadSettings()
      .then((settings) => {
        if (seen !== debugWrite.current) return
        setDebugOn(settings.debugLog)
      })
      .catch(() => {
        if (seen !== debugWrite.current) return
        setDebugOn(debugLogSnapshot().enabled)
      })
    // The prompt passes through here on its way back to active. That read can
    // land after the write, so each finished write retires the reads before it.
    const lockSeen = lockWrite.current
    void loadSettings()
      .then((settings) => {
        if (lockSeen !== lockWrite.current) return
        setLockOn(settings.biometricLock)
      })
      .catch(() => {
        // Leave the switch as it is. It stays disabled until a read succeeds.
      })
  }, [])

  useFocusEffect(
    useCallback(() => {
      refresh()
    }, [refresh]),
  )

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh()
    })
    return () => sub.remove()
  }, [refresh])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  const onDebugToggle = useCallback(
    async (next: boolean) => {
      if (debugBusy) return
      const mine = ++debugWrite.current
      setDebugBusy(true)
      try {
        await updateSettings({ debugLog: next })
        // A stale toggle must not change logging.
        if (mine !== debugWrite.current) return
        setDebugLogEnabled(next)
        setDebugOn(next)
      } catch {
        toast.show({ message: 'Could not save the debug log setting', durationMs: 2000 })
        if (mine !== debugWrite.current) return
        setDebugOn((current) => {
          if (current !== null) return current
          return debugLogSnapshot().enabled
        })
      } finally {
        setDebugBusy(false)
      }
    },
    [debugBusy, toast],
  )

  const onLockToggle = useCallback(
    async (next: boolean) => {
      if (lockBusy) return
      setLockBusy(true)
      try {
        // Prove it works first, so turning it on cannot lock anyone out by surprise.
        if (next) {
          if (!(await appLock.hasBiometric())) {
            toast.show({
              message: 'Set up a fingerprint or face unlock on this phone first.',
              durationMs: 4000,
            })
            return
          }
          if ((await appLock.unlock()) !== 'unlocked') {
            toast.show({ message: 'Not unlocked, so app lock stays off.', durationMs: 3000 })
            return
          }
        }
        await updateSettings({ biometricLock: next })
        lockWrite.current += 1
        setLockOn(next)
      } catch {
        toast.show({ message: 'Could not save the app lock setting', durationMs: 2000 })
      } finally {
        setLockBusy(false)
      }
    },
    [lockBusy, toast],
  )

  const onToggle = useCallback(
    async (next: boolean) => {
      if (busy || access?.platform !== 'android') return
      if (!next) {
        openSmsSettings()
        return
      }
      setBusy(true)
      try {
        const result = await requestSmsWithDisclosure()
        if (result.kind !== 'granted' && result.kind !== 'denied') return
        if (result.kind === 'granted') pumpSmsCapture()
        else if (result.access.blocked) openSmsSettings()
        setAccess(result.access)
        if (result.kind === 'granted') void offerActivityStart()
      } catch {
        toast.show({ message: 'Could not ask for SMS access. Try again.', durationMs: 2000 })
      } finally {
        setBusy(false)
      }
    },
    [access?.platform, busy, requestSmsWithDisclosure, toast],
  )

  const android = access?.platform === 'android'
  const enabled = Boolean(access?.receive && access?.read)
  const listenerMissing = android && enabled && !smsListenerInstalled()
  const reports = debugReportsConfigured()

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label="Customize" onPress={onBack} />
        <Text style={styles.heading}>Privacy</Text>
      </View>

      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <View style={styles.copy}>
            <Text style={styles.cardTitle}>SMS</Text>
            <Text style={styles.cardBody}>Detects transactions from bank texts on this phone.</Text>
          </View>
          <Switch
            value={enabled}
            onValueChange={(next) => void onToggle(next)}
            disabled={!android || access === null || busy}
            trackColor={{ false: colors.segmentTrack, true: colors.primary }}
            thumbColor={enabled ? colors.onPrimary : colors.knob}
            ios_backgroundColor={colors.segmentTrack}
            accessibilityLabel={`SMS, ${enabled ? 'on' : 'off'}`}
          />
        </Card>
        {listenerMissing ? (
          <Text style={styles.note}>
            Reinstall the Android app to start listening on this phone.
          </Text>
        ) : null}

        <Card style={styles.card}>
          <View style={styles.copy}>
            <Text style={styles.cardTitle}>App lock</Text>
            <Text style={styles.cardBody}>Ask for your fingerprint or face when Finpal opens.</Text>
          </View>
          <Switch
            value={lockOn === true}
            onValueChange={(next) => void onLockToggle(next)}
            disabled={lockOn === null || lockBusy}
            trackColor={{ false: colors.segmentTrack, true: colors.primary }}
            thumbColor={lockOn ? colors.onPrimary : colors.knob}
            ios_backgroundColor={colors.segmentTrack}
            accessibilityLabel={`App lock, ${lockOn ? 'on' : 'off'}`}
          />
        </Card>

        <Card style={styles.card}>
          <View style={styles.copy}>
            <Text style={styles.cardTitle}>Debug log</Text>
            <Text style={styles.cardBody}>{debugBody(reports)}</Text>
          </View>
          <Switch
            value={debugOn === true}
            onValueChange={(next) => void onDebugToggle(next)}
            disabled={debugOn === null || debugBusy}
            trackColor={{ false: colors.segmentTrack, true: colors.primary }}
            thumbColor={debugOn ? colors.onPrimary : colors.knob}
            ios_backgroundColor={colors.segmentTrack}
            accessibilityLabel={`Debug log, ${debugOn ? 'on' : 'off'}`}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    fill: { flex: 1 },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    heading: {
      fontSize: font.title,
      fontWeight: '700',
      color: colors.text,
    },
    scroll: {
      paddingBottom: space.xl,
    },
    card: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
    },
    copy: {
      flex: 1,
      gap: space.xs,
    },
    cardTitle: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    cardBody: {
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
    note: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
  })
}
