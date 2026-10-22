import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import {
  debugLogSnapshot,
  debugReportsConfigured,
  setDebugLogEnabled,
} from '../debug/capture'
import { pumpSmsCapture, smsListenerInstalled } from '../sms/inbox'
import {
  openSmsSettings,
  readSmsAccess,
  requestSmsAccess,
  type SmsAccess,
} from '../sms/permissions'
import { loadSettings, updateSettings } from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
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
  const [access, setAccess] = useState<SmsAccess | null>(null)
  const [busy, setBusy] = useState(false)
  const [debugOn, setDebugOn] = useState<boolean | null>(null)
  const [debugBusy, setDebugBusy] = useState(false)
  const debugWrite = useRef(0)

  const refresh = useCallback(() => {
    void readSmsAccess().then(setAccess)
    const seen = debugWrite.current
    void loadSettings().then((settings) => {
      if (seen !== debugWrite.current) return
      setDebugOn(settings.debugLog)
    }).catch(() => {
      if (seen !== debugWrite.current) return
      setDebugOn(debugLogSnapshot().enabled)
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

  const onDebugToggle = useCallback(async (next: boolean) => {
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
  }, [debugBusy, toast])

  const onToggle = useCallback(
    async (next: boolean) => {
      if (busy || access?.platform !== 'android') return
      if (!next) {
        openSmsSettings()
        return
      }
      setBusy(true)
      try {
        const result = await requestSmsAccess()
        if (result.receive && result.read) pumpSmsCapture()
        else if (result.blocked) openSmsSettings()
        setAccess(result)
      } finally {
        setBusy(false)
      }
    },
    [access?.platform, busy],
  )

  const android = access?.platform === 'android'
  const enabled = Boolean(access?.receive && access?.read)
  const listenerMissing = android && enabled && !smsListenerInstalled()
  const reports = debugReportsConfigured()

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to customize"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Customize</Text>
        </Pressable>
        <Text style={styles.heading}>Privacy</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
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
        </View>
        {listenerMissing ? (
          <Text style={styles.note}>
            Reinstall the Android app to start listening on this phone.
          </Text>
        ) : null}

        <View style={styles.card}>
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
        </View>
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
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      minHeight: touchMin - 8,
      marginLeft: -space.sm,
      paddingRight: space.sm,
    },
    backText: {
      fontSize: font.body,
      color: colors.primary,
      fontWeight: '600',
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
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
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
