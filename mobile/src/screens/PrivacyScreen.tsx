import { useCallback, useEffect, useState } from 'react'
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
import { pumpSmsCapture, smsListenerInstalled } from '../sms/inbox'
import {
  openSmsSettings,
  readSmsAccess,
  requestSmsAccess,
  type SmsAccess,
} from '../sms/permissions'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

export function PrivacyScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [access, setAccess] = useState<SmsAccess | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => {
    void readSmsAccess().then(setAccess)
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
        <Text style={styles.subheading}>
          {android
            ? "The switch shows what Android has allowed. Turning one off opens system settings. Finpal sends nothing anywhere unless you connect Google Drive backup. Data leaves this phone only in a backup you export or upload to your own Google Drive, or in your phone's own Google backup."
            : "Reading Messages is not available on iPhone. Finpal sends nothing anywhere unless you connect Google Drive backup. Data leaves this phone only in a backup you export or upload to your own Google Drive, or in your phone's own iCloud backup."}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.copy}>
            <Text style={styles.cardTitle}>SMS</Text>
            <Text style={styles.cardBody}>
              Bank texts can be added to Activity, including texts already on
              the phone via Reload texts. The original text is saved on this
              device with the transaction. Finpal sends nothing anywhere unless
              you connect Google Drive backup. Data leaves this phone only in a
              backup you export or upload to your own Google Drive, or in your
              phone's own {android ? 'Google backup' : 'iCloud backup'}.
            </Text>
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
    subheading: {
      fontSize: font.small,
      color: colors.textMuted,
      lineHeight: 18,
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
