import { useCallback, useEffect, useState } from 'react'
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { BottomSheet } from '../components/BottomSheet'
import {
  canScheduleExactAlarms,
  notificationsSupported,
  openExactAlarmSettings,
  openNotificationSettings,
} from '../notifications/native'
import { ensureNotifyPermission, hasNotifyPermission } from '../notifications/permission'
import {
  WEEKDAYS,
  formatClock,
  weekdayLabel,
  type NotificationPrefs,
} from '../notifications/prefs'
import { loadNotificationPrefs, saveNotificationPrefs } from '../notifications/store'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = { onBack: () => void }

export function NotificationsScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const android = Platform.OS === 'android'
  const supported = android && notificationsSupported()
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null)
  const [allowed, setAllowed] = useState(true)
  const [exact, setExact] = useState(true)
  const [dayOpen, setDayOpen] = useState(false)

  const refreshAccess = useCallback(() => {
    if (!supported) return
    void hasNotifyPermission().then(setAllowed)
    void canScheduleExactAlarms().then(setExact)
  }, [supported])

  useEffect(() => {
    void loadNotificationPrefs().then(setPrefs)
    refreshAccess()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshAccess()
    })
    return () => sub.remove()
  }, [refreshAccess])

  useAndroidBackPress(
    useCallback(() => {
      if (dayOpen) {
        setDayOpen(false)
        return true
      }
      onBack()
      return true
    }, [dayOpen, onBack]),
  )

  const commit = useCallback(
    async (next: NotificationPrefs) => {
      if (!prefs) return
      const saved = await saveNotificationPrefs(prefs, next)
      setPrefs(saved)
    },
    [prefs],
  )

  const enable = useCallback(
    async (next: NotificationPrefs) => {
      const turningOn =
        next.perTransaction || next.daily.enabled || next.weekly.enabled || next.monthly.enabled
      if (turningOn) {
        const granted = await ensureNotifyPermission()
        setAllowed(granted)
        if (!granted) return
      }
      await commit(next)
      refreshAccess()
    },
    [commit, refreshAccess],
  )

  const pickTime = useCallback(
    (hour: number, minute: number, apply: (hour: number, minute: number) => void) => {
      const value = new Date()
      value.setHours(hour, minute, 0, 0)
      DateTimePickerAndroid.open({
        value,
        mode: 'time',
        is24Hour: false,
        onValueChange: (_event, selected) => {
          if (!selected) return
          apply(selected.getHours(), selected.getMinutes())
        },
      })
    },
    [],
  )

  const summariesOn = Boolean(prefs && (prefs.daily.enabled || prefs.weekly.enabled || prefs.monthly.enabled))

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
        <Text style={styles.heading}>Notifications</Text>
        <Text style={styles.subheading}>
          {android
            ? 'Alerts for bank texts Finpal reads on this phone. An entry you type does not send one.'
            : 'Reading Messages is not available on iPhone, so these alerts stay off.'}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {android && !supported ? (
          <Text style={styles.note}>Reinstall the Android app to turn alerts on.</Text>
        ) : null}
        {supported && prefs && !allowed ? (
          <Pressable
            onPress={() => void openNotificationSettings()}
            style={styles.noteButton}
            accessibilityRole="button"
          >
            <Text style={styles.note}>
              Notifications are off for Finpal in Android settings. Open settings.
            </Text>
          </Pressable>
        ) : null}
        {supported && prefs && (summariesOn || prefs.perTransaction) && !exact ? (
          <Pressable
            onPress={() => void openExactAlarmSettings()}
            style={styles.noteButton}
            accessibilityRole="button"
          >
            <Text style={styles.note}>
              {prefs.perTransaction
                ? 'A bank text shows straight away. Allow the exact time so the amount and actions can replace it while Finpal is closed.'
                : 'Android may deliver a summary after the time you picked. Allow the exact time.'}
            </Text>
          </Pressable>
        ) : null}

        {prefs ? (
          <>
            <View style={styles.card}>
              <View style={styles.top}>
                <View style={styles.copy}>
                  <Text style={styles.cardTitle}>Each transaction</Text>
                  <Text style={styles.cardBody}>
                    When a bank text is saved as a new transaction. A second text for the same
                    transfer does not send another. Mark as ignored drops that one from spend and income.
                    Confirm is offered when Finpal is not sure.
                  </Text>
                </View>
                <Switch
                  value={prefs.perTransaction}
                  onValueChange={(value) => void enable({ ...prefs, perTransaction: value })}
                  disabled={!supported}
                  trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                  thumbColor={prefs.perTransaction ? colors.onPrimary : colors.knob}
                  accessibilityLabel={`Each transaction, ${prefs.perTransaction ? 'on' : 'off'}`}
                />
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.top}>
                <View style={styles.copy}>
                  <Text style={styles.cardTitle}>Daily</Text>
                  <Text style={styles.cardBody}>
                    From the previous daily alert to this one.
                  </Text>
                </View>
                <Switch
                  value={prefs.daily.enabled}
                  onValueChange={(value) =>
                    void enable({ ...prefs, daily: { ...prefs.daily, enabled: value } })
                  }
                  disabled={!supported}
                  trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                  thumbColor={prefs.daily.enabled ? colors.onPrimary : colors.knob}
                  accessibilityLabel={`Daily summary, ${prefs.daily.enabled ? 'on' : 'off'}`}
                />
              </View>
              {prefs.daily.enabled ? (
                <Pressable
                  onPress={() =>
                    pickTime(prefs.daily.hour, prefs.daily.minute, (hour, minute) => {
                      void commit({ ...prefs, daily: { ...prefs.daily, hour, minute } })
                    })
                  }
                  style={styles.choice}
                  accessibilityRole="button"
                  accessibilityLabel={`Daily time ${formatClock(prefs.daily.hour, prefs.daily.minute)}`}
                >
                  <Text style={styles.choiceText}>{formatClock(prefs.daily.hour, prefs.daily.minute)}</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.card}>
              <View style={styles.top}>
                <View style={styles.copy}>
                  <Text style={styles.cardTitle}>Weekly</Text>
                  <Text style={styles.cardBody}>
                    From the previous weekly alert to this one.
                  </Text>
                </View>
                <Switch
                  value={prefs.weekly.enabled}
                  onValueChange={(value) =>
                    void enable({ ...prefs, weekly: { ...prefs.weekly, enabled: value } })
                  }
                  disabled={!supported}
                  trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                  thumbColor={prefs.weekly.enabled ? colors.onPrimary : colors.knob}
                  accessibilityLabel={`Weekly summary, ${prefs.weekly.enabled ? 'on' : 'off'}`}
                />
              </View>
              {prefs.weekly.enabled ? (
                <>
                  <View style={styles.days}>
                    {WEEKDAYS.map((item) => {
                      const selected = prefs.weekly.weekday === item.day
                      return (
                        <Pressable
                          key={item.label}
                          onPress={() =>
                            void commit({
                              ...prefs,
                              weekly: { ...prefs.weekly, weekday: item.day },
                            })
                          }
                          style={[styles.day, selected && styles.dayOn]}
                          accessibilityRole="button"
                          accessibilityLabel={item.label}
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.dayText, selected && styles.dayTextOn]}>{item.short}</Text>
                        </Pressable>
                      )
                    })}
                  </View>
                  <Pressable
                    onPress={() =>
                      pickTime(prefs.weekly.hour, prefs.weekly.minute, (hour, minute) => {
                        void commit({ ...prefs, weekly: { ...prefs.weekly, hour, minute } })
                      })
                    }
                    style={styles.choice}
                    accessibilityRole="button"
                    accessibilityLabel={`${weekdayLabel(prefs.weekly.weekday)} at ${formatClock(prefs.weekly.hour, prefs.weekly.minute)}`}
                  >
                    <Text style={styles.choiceText}>
                      {weekdayLabel(prefs.weekly.weekday)} · {formatClock(prefs.weekly.hour, prefs.weekly.minute)}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </View>

            <View style={styles.card}>
              <View style={styles.top}>
                <View style={styles.copy}>
                  <Text style={styles.cardTitle}>Monthly</Text>
                  <Text style={styles.cardBody}>
                    From the previous monthly alert to this one. Opens that stretch of Activity.
                  </Text>
                </View>
                <Switch
                  value={prefs.monthly.enabled}
                  onValueChange={(value) =>
                    void enable({ ...prefs, monthly: { ...prefs.monthly, enabled: value } })
                  }
                  disabled={!supported}
                  trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                  thumbColor={prefs.monthly.enabled ? colors.onPrimary : colors.knob}
                  accessibilityLabel={`Monthly summary, ${prefs.monthly.enabled ? 'on' : 'off'}`}
                />
              </View>
              {prefs.monthly.enabled ? (
                <View style={styles.choices}>
                  <Pressable
                    onPress={() => setDayOpen(true)}
                    style={styles.choice}
                    accessibilityRole="button"
                    accessibilityLabel={`Day ${prefs.monthly.day}`}
                  >
                    <Text style={styles.choiceText}>Day {prefs.monthly.day}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      pickTime(prefs.monthly.hour, prefs.monthly.minute, (hour, minute) => {
                        void commit({ ...prefs, monthly: { ...prefs.monthly, hour, minute } })
                      })
                    }
                    style={styles.choice}
                    accessibilityRole="button"
                    accessibilityLabel={`Monthly time ${formatClock(prefs.monthly.hour, prefs.monthly.minute)}`}
                  >
                    <Text style={styles.choiceText}>
                      {formatClock(prefs.monthly.hour, prefs.monthly.minute)}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </>
        ) : null}
      </ScrollView>

      <BottomSheet visible={dayOpen} onClose={() => setDayOpen(false)}>
        <Text style={styles.sheetTitle}>Day of the month</Text>
        <View style={styles.dayGrid}>
          {Array.from({ length: 28 }, (_, index) => index + 1).map((day) => {
            const selected = prefs?.monthly.day === day
            return (
              <Pressable
                key={day}
                onPress={() => {
                  if (!prefs) return
                  setDayOpen(false)
                  void commit({ ...prefs, monthly: { ...prefs.monthly, day } })
                }}
                style={[styles.gridDay, selected && styles.dayOn]}
                accessibilityRole="button"
                accessibilityLabel={`Day ${day}`}
                accessibilityState={{ selected }}
              >
                <Text style={[styles.dayText, selected && styles.dayTextOn]}>{day}</Text>
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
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
    backText: { fontSize: font.body, color: colors.primary, fontWeight: '600' },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    subheading: { fontSize: font.small, color: colors.textMuted, lineHeight: 18 },
    scroll: { paddingBottom: space.xl },
    note: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      color: colors.text,
      fontSize: font.small,
      lineHeight: 20,
    },
    noteButton: { alignSelf: 'stretch' },
    card: {
      marginHorizontal: space.lg,
      marginTop: space.lg,
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.md,
    },
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
    copy: { flex: 1, gap: space.xs },
    cardTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    cardBody: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    choice: {
      alignSelf: 'flex-start',
      minHeight: touchMin,
      justifyContent: 'center',
      paddingHorizontal: space.md,
      borderRadius: radius.md,
      backgroundColor: colors.primaryMuted,
    },
    choiceText: { fontSize: font.small, fontWeight: '700', color: colors.primary },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    days: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
    day: {
      flexGrow: 1,
      flexBasis: 0,
      minWidth: 36,
      height: touchMin,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
    dayOn: { backgroundColor: colors.primary },
    dayText: { fontSize: font.small, fontWeight: '700', color: colors.text },
    dayTextOn: { color: colors.onPrimary },
    sheetTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
    dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.md },
    gridDay: {
      width: touchMin,
      height: touchMin,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
  })
}
