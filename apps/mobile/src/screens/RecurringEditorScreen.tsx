import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import { SafeAreaView } from 'react-native-safe-area-context'
import { createSeries, loadSeriesById, updateSeries, type SeriesInput } from '../db/recurring'
import { formatPaiseForInput, parseRupeesToPaise } from '../format'
import {
  cadenceLabel,
  dayOf,
  investmentRole,
  nextDue,
  splitDay,
  type Cadence,
  type SeriesRole,
} from '../recurring'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { TourAnchor } from '../components/TourAnchor'
import { BackButton, Button, Chip, DateField, SegmentedControl } from '../ui'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { useTour } from '../TourContext'
import { notificationsSupported } from '../notifications/native'
import { ensureNotifyPermission } from '../notifications/permission'
import { formatClock, type NotificationPrefs } from '../notifications/prefs'
import { loadNotificationPrefs, saveNotificationPrefs } from '../notifications/store'

export type RecurringEditorMode =
  { kind: 'create'; prefill?: Partial<SeriesInput> } | { kind: 'edit'; seriesId: string }

type Repeat = 'week' | 'month' | 'quarter' | 'year'

const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'quarter', label: 'Quarterly' },
  { value: 'year', label: 'Yearly' },
]

const ROLES: { value: SeriesRole; label: string }[] = [
  { value: 'bill', label: 'Bill' },
  { value: 'investment', label: 'Investment' },
]

const REMIND_OPTIONS: { days: number; label: string }[] = [
  { days: 0, label: 'On the day' },
  { days: 1, label: '1 day before' },
  { days: 2, label: '2 days before' },
  { days: 3, label: '3 days before' },
  { days: 7, label: 'A week before' },
]

function repeatOf(cadence: Cadence, every: number): Repeat {
  if (cadence === 'month' && every === 3) return 'quarter'
  return cadence
}

function cadenceOf(repeat: Repeat): { cadence: Cadence; every: number } {
  return repeat === 'quarter' ? { cadence: 'month', every: 3 } : { cadence: repeat, every: 1 }
}

function toDate(day: string): Date {
  const { year, month, date } = splitDay(day)
  return new Date(year, month, date)
}

type Props = {
  mode: RecurringEditorMode
  onBack: () => void
  onSaved: (seriesId: string) => void
}

export function RecurringEditorScreen({ mode, onBack, onSaved }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const prefill = mode.kind === 'create' ? (mode.prefill ?? {}) : {}
  const [loaded, setLoaded] = useState(mode.kind === 'create')
  const [base, setBase] = useState<Partial<SeriesInput>>(prefill)
  const [name, setName] = useState(prefill.name ?? '')
  const [amountText, setAmountText] = useState(
    prefill.amountPaise ? formatPaiseForInput(prefill.amountPaise) : '',
  )
  const [repeat, setRepeat] = useState<Repeat>(
    repeatOf(prefill.cadence ?? 'month', prefill.every ?? 1),
  )
  // The form shows the next due day; saving walks back over earlier matching payments.
  const [startsOn, setStartsOn] = useState<Date>(() =>
    prefill.startsOn
      ? toDate(
          nextDue(
            {
              cadence: prefill.cadence ?? 'month',
              every: prefill.every ?? 1,
              startsOn: prefill.startsOn,
              endsOn: null,
            },
            dayOf(new Date()),
          ),
        )
      : new Date(),
  )
  const [remind, setRemind] = useState<Set<number>>(new Set(prefill.remindDays ?? [1]))
  const [role, setRole] = useState<SeriesRole>(
    prefill.role ?? investmentRole([prefill.name ?? '', prefill.merchantKey ?? '']),
  )
  const [iosPicker, setIosPicker] = useState(false)
  const { step: tourStep } = useTour()
  const scrollRef = useRef<ScrollView>(null)

  // Remind me is the last field: bring it above the footer for its tour step.
  useEffect(() => {
    if (tourStep?.anchor !== 'recurring-remind') return
    Keyboard.dismiss()
    const timers = [50, 300].map((ms) =>
      setTimeout(() => {
        Keyboard.dismiss()
        scrollRef.current?.scrollToEnd({ animated: true })
      }, ms),
    )
    return () => timers.forEach(clearTimeout)
  }, [tourStep])

  const remindersSupported = Platform.OS === 'android' && notificationsSupported()
  const [notifyPrefs, setNotifyPrefs] = useState<NotificationPrefs | null>(null)
  useEffect(() => {
    if (!remindersSupported) return
    let live = true
    void loadNotificationPrefs().then((prefs) => {
      if (live) setNotifyPrefs(prefs)
    })
    return () => {
      live = false
    }
  }, [remindersSupported])

  /** Reminders picked while Bill reminders are off: offer to turn them on, once per save. */
  function offerReminders(done: () => void) {
    const prefs = notifyPrefs
    if (!prefs || prefs.bills.enabled || remind.size === 0) return done()
    Alert.alert(
      'Turn on bill reminders?',
      `At ${formatClock(prefs.bills.hour, prefs.bills.minute)} on the days you picked.`,
      [
        { text: 'Not now', style: 'cancel', onPress: done },
        {
          text: 'Turn on',
          onPress: () => {
            void (async () => {
              if (await ensureNotifyPermission()) {
                await saveNotificationPrefs(prefs, {
                  ...prefs,
                  bills: { ...prefs.bills, enabled: true },
                })
              }
            })()
              .catch(() => {})
              .finally(done)
          },
        },
      ],
      { cancelable: true, onDismiss: done },
    )
  }

  useEffect(() => {
    if (mode.kind !== 'edit') return
    let live = true
    void loadSeriesById(mode.seriesId).then((series) => {
      if (!live || !series) return
      setBase(series)
      setName(series.name)
      setAmountText(series.amountPaise ? formatPaiseForInput(series.amountPaise) : '')
      setRepeat(repeatOf(series.cadence, series.every))
      setStartsOn(toDate(nextDue(series, dayOf(new Date()))))
      setRemind(new Set(series.remindDays))
      setRole(series.role)
      setLoaded(true)
    })
    return () => {
      live = false
    }
  }, [mode])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  function openDate() {
    Keyboard.dismiss()
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: startsOn,
        mode: 'date',
        display: 'default',
        onValueChange: (_event, selected) => setStartsOn(selected),
      })
    } else setIosPicker(true)
  }

  async function save() {
    const trimmed = name.trim()
    if (!trimmed) {
      Alert.alert('Name', 'Enter a name, like Rent or Netflix.')
      return
    }
    // A blank amount means it changes each time; Finpal shows only what was paid.
    const amountPaise = amountText.trim() ? parseRupeesToPaise(amountText) : null
    if (amountText.trim() && (amountPaise === null || amountPaise <= 0)) {
      Alert.alert('Amount', 'Enter an amount in rupees, or leave it blank if it changes.')
      return
    }
    const fixed = amountPaise != null
    const { cadence, every } = cadenceOf(repeat)
    const input: SeriesInput = {
      name: trimmed,
      merchantKey: base.merchantKey ?? null,
      direction: 'debit',
      kind: base.kind === 'transfer' ? 'transfer' : 'spend',
      accountId: base.accountId ?? null,
      categoryId: base.categoryId ?? null,
      cadence,
      every,
      startsOn: dayOf(startsOn),
      endsOn: base.endsOn ?? null,
      amountMode: fixed ? 'fixed' : 'variable',
      amountPaise,
      remindDays: [...remind].sort((a, b) => b - a),
      role,
    }
    try {
      const saved =
        mode.kind === 'edit' ? await updateSeries(mode.seriesId, input) : await createSeries(input)
      offerReminders(() => onSaved(saved.id))
    } catch (error) {
      Alert.alert('Recurring', error instanceof Error ? error.message : 'Could not save.')
    }
  }

  const preview = cadenceLabel({ ...cadenceOf(repeat), startsOn: dayOf(startsOn) })
  const editing = mode.kind === 'edit'

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label="Back" onPress={onBack} />
        <Text style={styles.heading}>{editing ? 'Edit recurring' : 'New recurring'}</Text>
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {loaded ? (
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.field}>
              <Text style={styles.label}>Name</Text>
              <Text style={styles.hint}>Payments with this name or merchant count.</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Rent"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                autoFocus={!editing && !prefill.name && !tourStep}
                accessibilityLabel="Name"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Amount (optional)</Text>
              <Text style={styles.hint}>Leave blank if it changes, like a card bill.</Text>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                placeholder="₹ 649"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                style={styles.input}
                accessibilityLabel="Amount in rupees, optional"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Type</Text>
              <SegmentedControl options={ROLES} value={role} onChange={setRole} size="sm" />
              <Text style={styles.hint}>
                {role === 'investment'
                  ? 'SIPs, RDs, NPS. Kept out of bill totals.'
                  : 'Rent, subscriptions, EMIs, card bills.'}
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Repeats</Text>
              <SegmentedControl options={REPEATS} value={repeat} onChange={setRepeat} size="sm" />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Next due</Text>
              <View style={styles.dateRow}>
                <DateField
                  value={startsOn.toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                  onPress={openDate}
                  accessibilityLabel="Due date"
                />
                <Text style={styles.hint}>{preview}</Text>
              </View>
              {Platform.OS === 'ios' && iosPicker ? (
                <View>
                  <DateTimePicker
                    value={startsOn}
                    mode="date"
                    display="spinner"
                    themeVariant={scheme}
                    accentColor={colors.primary}
                    onValueChange={(_event: DateTimePickerChangeEvent, date: Date) =>
                      setStartsOn(date)
                    }
                  />
                  <Button
                    variant="text"
                    size="sm"
                    label="Done"
                    onPress={() => setIosPicker(false)}
                  />
                </View>
              ) : null}
            </View>

            <TourAnchor id="recurring-remind" style={styles.field}>
              <Text style={styles.label}>Remind me</Text>
              <View style={styles.chips}>
                {REMIND_OPTIONS.map((option) => {
                  const on = remind.has(option.days)
                  return (
                    <Chip
                      key={option.days}
                      label={option.label}
                      selected={on}
                      multiple
                      onPress={() =>
                        setRemind((current) => {
                          const next = new Set(current)
                          if (on) next.delete(option.days)
                          else next.add(option.days)
                          return next
                        })
                      }
                    />
                  )
                })}
              </View>
              <Text style={styles.hint}>
                {!remindersSupported
                  ? 'Reminders work on Android for now.'
                  : remind.size === 0
                    ? 'No reminders.'
                    : notifyPrefs && !notifyPrefs.bills.enabled
                      ? 'Bill reminders are off in Notifications.'
                      : notifyPrefs
                        ? `At ${formatClock(notifyPrefs.bills.hour, notifyPrefs.bills.minute)}, plus the day after a miss.`
                        : ''}
              </Text>
            </TourAnchor>
          </ScrollView>
        ) : (
          <View style={styles.flex} />
        )}
        <View style={styles.footer}>
          <TourAnchor id="recurring-save">
            <Button label={editing ? 'Save' : 'Add recurring'} onPress={() => void save()} />
          </TourAnchor>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    scroll: { padding: space.lg, paddingBottom: space.xl, gap: space.xl },
    field: { gap: space.sm },
    label: { fontSize: font.body, fontWeight: '600', color: colors.text },
    hint: { fontSize: font.small, color: colors.textMuted, lineHeight: 18, flexShrink: 1 },
    input: {
      minHeight: touchMin,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      fontSize: font.body,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    footer: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
  })
}
