import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  defaultFilters,
  normalizeCustomRange,
  togglePurpose,
  toggleIgnoreStatus,
  toggleString,
  type ActivityFilters,
  type DatePreset,
} from '../activityFilters'
import { localMonthRange } from '../db/util'
import { addLocalDays, formatLocalDay, parseLocalDay } from '../filter'
import { AccountIcon } from './AccountIcon'
import {
  formatBudgetScope,
  formatCategoryLabel,
  formatTxnAccount,
} from '../format'
import type {
  AccountRecord,
  BudgetRecord,
  CategoryRecord,
  LabelRecord,
} from '../storage'
import {
  displayAccent,
  font,
  radius,
  space,
  touchMin,
  type ThemeColors,
} from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { TX_PURPOSES, purposeLabel } from '../txnKind'

type Props = {
  visible: boolean
  value: ActivityFilters
  categories: CategoryRecord[]
  labels: LabelRecord[]
  budgets: BudgetRecord[]
  accounts: AccountRecord[]
  onApply: (next: ActivityFilters) => void
  onClose: () => void
}

const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom' },
]

function defaultCustomRange(now = new Date()): { from: Date; to: Date } {
  const month = localMonthRange(now)
  return { from: month.from, to: addLocalDays(month.to, -1) }
}

function customRangeFrom(
  filters: ActivityFilters,
): { from: Date; to: Date } | null {
  const date = filters.filter.date
  if (date?.preset !== 'custom') return null
  const from = parseLocalDay(date.from)
  const to = parseLocalDay(date.to)
  if (!from || !to) return null
  return { from, to }
}

export function ActivityFilterSheet({
  visible,
  value,
  categories,
  labels,
  budgets,
  accounts,
  onApply,
  onClose,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const insets = useSafeAreaInsets()
  const [draft, setDraft] = useState(value)
  const [initialCustom] = useState(
    () => customRangeFrom(value) ?? defaultCustomRange(),
  )
  const customRef = useRef(initialCustom)
  const [customFrom, setCustomFrom] = useState(initialCustom.from)
  const [customTo, setCustomTo] = useState(initialCustom.to)
  const [iosField, setIosField] = useState<'from' | 'to' | null>(null)
  const [shown, setShown] = useState(visible)
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current

  useEffect(() => {
    const custom = customRangeFrom(value)
    if (custom) customRef.current = custom
  }, [value])

  useEffect(() => {
    if (!visible) return
    setDraft(value)
    setIosField(null)
    const custom = customRangeFrom(value) ?? customRef.current
    setCustomFrom(custom.from)
    setCustomTo(custom.to)
  }, [visible, value])

  useEffect(() => {
    if (visible) setShown(true)
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 280 : 220,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setShown(false)
    })
  }, [progress, visible])

  function setPreset(preset: DatePreset) {
    setIosField(null)
    setDraft((prev) => ({
      ...prev,
      monthCursor: null,
      filter: {
        ...prev.filter,
        date:
          preset === 'custom'
            ? {
                preset: 'custom',
                from: formatLocalDay(customFrom),
                to: formatLocalDay(customTo),
              }
            : { preset },
      },
    }))
  }

  function openDate(which: 'from' | 'to') {
    const current = which === 'from' ? customFrom : customTo
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        display: 'default',
        onValueChange: (_event, selected) => {
          if (!selected) return
          if (which === 'from') setCustomFrom(selected)
          else setCustomTo(selected)
        },
      })
      return
    }
    setIosField(which)
  }

  function onIosChange(_event: DateTimePickerChangeEvent, date?: Date) {
    if (!date) return
    if (iosField === 'from') setCustomFrom(date)
    else if (iosField === 'to') setCustomTo(date)
  }

  function apply() {
    const { from, to } = normalizeCustomRange(customFrom, customTo)
    customRef.current = { from, to }
    setCustomFrom(from)
    setCustomTo(to)
    if (draft.filter.date?.preset !== 'custom') {
      onApply(draft)
      onClose()
      return
    }
    onApply({
      ...draft,
      filter: {
        ...draft.filter,
        date: {
          preset: 'custom',
          from: formatLocalDay(from),
          to: formatLocalDay(to),
        },
      },
    })
    onClose()
  }

  if (!shown) return null

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.root} pointerEvents="box-none">
        <Animated.View
          pointerEvents={visible ? 'auto' : 'none'}
          style={[styles.backdrop, { opacity: progress }]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Dismiss filters"
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, space.md) },
            {
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [640, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Pressable
              onPress={() => {
                const range = defaultCustomRange()
                setCustomFrom(range.from)
                setCustomTo(range.to)
                setDraft(defaultFilters())
                setIosField(null)
              }}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="Reset filters"
            >
              <Text style={styles.headerBtnText}>Reset</Text>
            </Pressable>
            <Text style={styles.title}>Filters</Text>
            <Pressable
              onPress={apply}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="Apply filters"
            >
              <Text style={[styles.headerBtnText, styles.headerBtnStrong]}>
                Done
              </Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            <Section title="Duration">
              <View style={styles.chipCloud}>
                {DATE_PRESETS.map((item) => (
                  <Chip
                    key={item.value}
                    label={item.label}
                    on={
                      item.value === 'month'
                        ? draft.filter.date?.preset === 'month' &&
                          draft.monthCursor == null
                        : draft.filter.date?.preset === item.value
                    }
                    onPress={() => setPreset(item.value)}
                  />
                ))}
              </View>
              {draft.filter.date?.preset === 'custom' ? (
                <View style={styles.dateRow}>
                  <DateField
                    label="From"
                    value={customFrom}
                    onPress={() => openDate('from')}
                  />
                  <DateField
                    label="To"
                    value={customTo}
                    onPress={() => openDate('to')}
                  />
                </View>
              ) : null}
              {iosField && draft.filter.date?.preset === 'custom' ? (
                <DateTimePicker
                  value={iosField === 'from' ? customFrom : customTo}
                  mode="date"
                  display="spinner"
                  themeVariant={scheme}
                  accentColor={colors.primary}
                  onChange={onIosChange}
                />
              ) : null}
            </Section>

            <Section title="Type">
              <View style={styles.chipCloud}>
                {TX_PURPOSES.map((value) => (
                  <Chip
                    key={value}
                    label={purposeLabel(value)}
                    on={(draft.filter.kinds ?? []).includes(value)}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        filter: {
                          ...prev.filter,
                          kinds: togglePurpose(prev.filter.kinds ?? [], value),
                        },
                      }))
                    }
                  />
                ))}
              </View>
            </Section>

            <Section title="Status">
              <View style={styles.chipCloud}>
                <Chip
                  label="Active"
                  on={(draft.filter.ignored ?? []).includes('active')}
                  onPress={() =>
                    setDraft((prev) => ({
                      ...prev,
                      filter: {
                        ...prev.filter,
                        ignored: toggleIgnoreStatus(
                          prev.filter.ignored ?? [],
                          'active',
                        ),
                      },
                    }))
                  }
                />
                <Chip
                  label="Ignored"
                  on={(draft.filter.ignored ?? []).includes('ignored')}
                  onPress={() =>
                    setDraft((prev) => ({
                      ...prev,
                      filter: {
                        ...prev.filter,
                        ignored: toggleIgnoreStatus(
                          prev.filter.ignored ?? [],
                          'ignored',
                        ),
                      },
                    }))
                  }
                />
              </View>
            </Section>

            <Section title="Accounts">
              {accounts.length === 0 ? (
                <Text style={styles.hint}>None yet. Add some in Customize.</Text>
              ) : (
                <View style={styles.chipCloud}>
                  {accounts.map((item) => {
                    const caption = formatTxnAccount(
                      {
                        name: item.name,
                        institution: item.institution,
                        last4: item.last4,
                        type: item.type,
                        iconKey: item.icon_key,
                      },
                      { fallback: 'bank' },
                    )
                    return (
                      <Chip
                        key={item.id}
                        label={caption ?? ''}
                        accessibilityLabel={item.name}
                        icon={
                          <AccountIcon
                            iconKey={item.icon_key}
                            emoji={item.emoji}
                            type={item.type}
                            name={item.name}
                            size={18}
                          />
                        }
                        on={(draft.filter.accountIds ?? []).includes(item.id)}
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            filter: {
                              ...prev.filter,
                              accountIds: toggleString(
                                prev.filter.accountIds ?? [],
                                item.id,
                              ),
                            },
                          }))
                        }
                      />
                    )
                  })}
                </View>
              )}
            </Section>

            <Section title="Categories">
              {categories.length === 0 ? (
                <Text style={styles.hint}>None yet. Add some in Customize.</Text>
              ) : (
                <View style={styles.chipCloud}>
                  {categories.map((item) => (
                    <Chip
                      key={item.id}
                      label={formatCategoryLabel(item.name, item.emoji)}
                      on={(draft.filter.categoryNames ?? []).includes(item.name)}
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          filter: {
                            ...prev.filter,
                            categoryNames: toggleString(
                              prev.filter.categoryNames ?? [],
                              item.name,
                            ),
                          },
                        }))
                      }
                    />
                  ))}
                </View>
              )}
            </Section>

            <Section title="Labels">
              {labels.length === 0 ? (
                <Text style={styles.hint}>None yet. Add some in Customize.</Text>
              ) : (
                <View style={styles.chipCloud}>
                  {labels.map((item) => (
                    <Chip
                      key={item.id}
                      label={item.name}
                      on={(draft.filter.labelNames ?? []).includes(item.name)}
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          filter: {
                            ...prev.filter,
                            labelNames: toggleString(
                              prev.filter.labelNames ?? [],
                              item.name,
                            ),
                          },
                        }))
                      }
                    />
                  ))}
                </View>
              )}
            </Section>

            <Section title="Budgets">
              {budgets.length === 0 ? (
                <Text style={styles.hint}>None yet. Add some in Customize.</Text>
              ) : (
                <View style={styles.chipCloud}>
                  {budgets.map((item) => (
                    <Chip
                      key={item.id}
                      label={formatBudgetScope(item)}
                      on={draft.budgetIds.includes(item.id)}
                      color={item.color}
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          budgetIds: toggleString(prev.budgetIds, item.id),
                        }))
                      }
                    />
                  ))}
                </View>
              )}
            </Section>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  )
}

function Chip({
  label,
  on,
  onPress,
  color,
  icon,
  accessibilityLabel,
}: {
  label: string
  on: boolean
  onPress: () => void
  color?: string
  icon?: ReactNode
  accessibilityLabel?: string
}) {
  const { scheme } = useTheme()
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon}
      {color ? (
        <View
          style={[
            styles.dot,
            { backgroundColor: displayAccent(color, scheme) },
          ]}
        />
      ) : null}
      {label ? (
        <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
      ) : null}
    </Pressable>
  )
}

function DateField({
  label,
  value,
  onPress,
}: {
  label: string
  value: Date
  onPress: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <Pressable
      onPress={onPress}
      style={styles.dateField}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${formatFieldDate(value)}`}
    >
      <Text style={styles.dateLabel}>{label}</Text>
      <Text style={styles.dateValue}>{formatFieldDate(value)}</Text>
    </Pressable>
  )
}

function formatFieldDate(d: Date): string {
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    maxHeight: '86%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: space.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
    minHeight: touchMin,
  },
  headerBtn: {
    minHeight: touchMin,
    minWidth: 72,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  headerBtnText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
  },
  headerBtnStrong: {
    textAlign: 'right',
  },
  title: {
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  body: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  section: {
    gap: space.sm,
  },
  sectionTitle: {
    fontSize: font.small,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  hint: {
    fontSize: font.small,
    color: colors.textMuted,
    lineHeight: 18,
  },
  chipCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  chip: {
    minHeight: touchMin - 8,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  chipOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  chipText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipTextOn: {
    color: colors.primary,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dateRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  dateField: {
    flex: 1,
    minHeight: touchMin + 8,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    justifyContent: 'center',
  },
  dateLabel: {
    fontSize: font.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dateValue: {
    marginTop: 2,
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
})
}
