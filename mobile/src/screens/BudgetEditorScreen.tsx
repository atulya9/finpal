import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import {
  describeSchedule,
  inferEvery,
  localDayIso,
  presetRange,
  sameLocalDay,
  type BudgetPreset,
} from '../budgetSchedule'
import {
  formatAccountShort,
  formatCategoryLabel,
  formatPaiseAsInr,
  formatPaiseForInput,
  parseRupeesToPaise,
} from '../format'
import {
  BUDGET_COLORS,
  createBudget,
  loadAccountRecords,
  loadBudgetRecords,
  loadCategoryRecords,
  loadLabelRecords,
  pickUnusedBudgetColor,
  updateBudget,
  type AccountRecord,
  type BudgetRecord,
  type CategoryRecord,
  type LabelRecord,
} from '../storage'
import {
  displayAccent,
  font,
  radius,
  space,
  touchMin,
  type ThemeColors,
} from '../theme'
import { AccountIcon } from '../components/AccountIcon'
import { TourAnchor } from '../components/TourAnchor'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useTour } from '../TourContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

const PRESETS: { value: BudgetPreset; label: string }[] = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
]

type Props = {
  mode: { kind: 'create' } | { kind: 'edit'; budget: BudgetRecord }
  onBack: () => void
  onSaved: (next: BudgetRecord[]) => void
}

export function BudgetEditorScreen({ mode, onBack, onSaved }: Props) {
  const { scheme } = useTheme()
  const { colors, styles } = useThemedStyles(makeStyles)
  const editing = mode.kind === 'edit' ? mode.budget : null
  const [name, setName] = useState(editing?.name ?? '')
  const [amountText, setAmountText] = useState(
    editing ? formatPaiseForInput(editing.amountPaise) : '',
  )
  const [categoryIds, setCategoryIds] = useState<Set<string>>(
    () => new Set(editing?.categories.map((category) => category.id) ?? []),
  )
  const [accountIds, setAccountIds] = useState<Set<string>>(
    () => new Set(editing?.accounts.map((account) => account.id) ?? []),
  )
  const [repeats, setRepeats] = useState(editing ? editing.repeats : true)
  const [startsAt, setStartsAt] = useState<Date>(() =>
    editing ? new Date(editing.startsAt) : presetRange('month', new Date()).startsAt,
  )
  const [endsAt, setEndsAt] = useState<Date>(() =>
    editing ? new Date(editing.endsAt) : presetRange('month', new Date()).endsAt,
  )
  const [iosField, setIosField] = useState<'start' | 'end' | null>(null)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  // Archived or merged accounts already in the budget still need a chip so they can be removed.
  const accountChoices = useMemo(() => {
    const active = accounts.map((item) => ({
      id: item.id,
      label: formatAccountShort({ ...item, iconKey: item.icon_key }),
      iconKey: item.icon_key,
      emoji: item.emoji,
      type: item.type,
    }))
    const known = new Set(active.map((item) => item.id))
    const gone = (editing?.accounts ?? [])
      .filter((item) => !known.has(item.id))
      .map((item) => ({
        id: item.id,
        label: `${formatAccountShort(item)} (archived)`,
        iconKey: item.iconKey,
        emoji: item.emoji,
        type: item.type,
      }))
    return [...active, ...gone]
  }, [accounts, editing])
  const [catalog, setCatalog] = useState<LabelRecord[]>([])
  const [labelIds, setLabelIds] = useState<Set<string>>(
    () => new Set(editing?.labels.map((l) => l.id) ?? []),
  )
  const [color, setColor] = useState(editing?.color ?? BUDGET_COLORS[0])
  const { step: tourStep } = useTour()
  const scrollRef = useRef<ScrollView>(null)
  const contentRef = useRef<View>(null)
  const categoryRef = useRef<View>(null)

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  useEffect(() => {
    void Promise.all([
      loadCategoryRecords(),
      loadLabelRecords(),
      loadAccountRecords(),
    ]).then(([nextCategories, nextLabels, nextAccounts]) => {
      setCategories(nextCategories)
      setCatalog(nextLabels)
      setAccounts(nextAccounts)
    })
    if (!editing) {
      void loadBudgetRecords().then((rows) => {
        setColor(pickUnusedBudgetColor(rows.map((b) => b.color)))
      })
    }
  }, [editing])

  useEffect(() => {
    const anchor = tourStep?.anchor
    if (anchor !== 'budget-category' && anchor !== 'budget-save') return
    Keyboard.dismiss()
    if (anchor !== 'budget-category') return
    const scrollIntoView = () => {
      const target = categoryRef.current
      const content = contentRef.current
      if (!target || !content) return
      target.measureLayout(
        content,
        (_x, y) => {
          scrollRef.current?.scrollTo({
            y: Math.max(0, y - space.md),
            animated: true,
          })
        },
        () => {},
      )
    }
    const timers = [50, 300, 700].map((ms) => setTimeout(scrollIntoView, ms))
    return () => {
      timers.forEach(clearTimeout)
    }
  }, [tourStep])

  function applyPreset(next: BudgetPreset) {
    const range = presetRange(next, new Date())
    setStartsAt(range.startsAt)
    setEndsAt(range.endsAt)
    setRepeats(true)
  }

  const scheduleUnchanged = Boolean(
    editing
    && repeats === editing.repeats
    && sameLocalDay(startsAt, editing.startsAt)
    && sameLocalDay(endsAt, editing.endsAt),
  )
  const scheduleHint = describeSchedule(startsAt, endsAt, repeats, {
    activeFrom: scheduleUnchanged ? editing?.activeFrom ?? null : null,
    untilAt: scheduleUnchanged ? editing?.untilAt ?? null : null,
  })

  const openAndroidDate = useCallback(
    (which: 'start' | 'end') => {
      const current = which === 'start' ? startsAt : endsAt
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        display: 'default',
        onValueChange: (_event, selected) => {
          if (which === 'start') setStartsAt(selected)
          else setEndsAt(selected)
        },
      })
    },
    [endsAt, startsAt],
  )

  function openDate(which: 'start' | 'end') {
    Keyboard.dismiss()
    if (Platform.OS === 'android') openAndroidDate(which)
    else setIosField(which)
  }

  function onIosValueChange(_event: DateTimePickerChangeEvent, date: Date) {
    if (iosField === 'start') setStartsAt(date)
    if (iosField === 'end') setEndsAt(date)
  }

  async function save() {
    const amountPaise = parseRupeesToPaise(amountText)
    if (amountPaise === null || amountPaise <= 0) {
      Alert.alert('Amount', 'Enter a positive budget amount.')
      return
    }
    const startDay = new Date(startsAt.getFullYear(), startsAt.getMonth(), startsAt.getDate())
    const endDay = new Date(endsAt.getFullYear(), endsAt.getMonth(), endsAt.getDate())
    if (endDay < startDay) {
      Alert.alert('Dates', 'End date cannot be before the start.')
      return
    }

    const kept = editing && scheduleUnchanged ? editing : null
    const input = {
      name,
      amountPaise,
      repeats,
      every: kept ? kept.every : inferEvery(startsAt, endsAt),
      categoryIds: [...categoryIds],
      accountIds: [...accountIds],
      labelIds: [...labelIds],
      startsAt: localDayIso(startsAt),
      endsAt: localDayIso(endsAt),
      activeFrom: kept ? kept.activeFrom : null,
      untilAt: kept ? kept.untilAt : null,
      color,
    }

    const next = editing
      ? await updateBudget(editing.id, input)
      : await createBudget(input)
    onSaved(next)
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to budgets"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Budgets</Text>
        </Pressable>
        <Text style={styles.heading}>
          {editing ? 'Edit budget' : 'New budget'}
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          innerViewRef={contentRef as RefObject<View>}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.field}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Optional, e.g. Needs"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              maxLength={40}
              returnKeyType="done"
              accessibilityLabel="Budget name"
            />
            <Text style={styles.hint}>
              Left blank, the budget is titled by its categories, labels and accounts.
            </Text>
          </View>

          <TourAnchor id="budget-amount">
            <View style={styles.field}>
              <Text style={styles.label}>Amount</Text>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                placeholder="10000"
                placeholderTextColor={colors.textMuted}
                keyboardType={
                  Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'
                }
                style={styles.input}
                autoCorrect={false}
                autoFocus={!editing}
              />
              {parseRupeesToPaise(amountText) ? (
                <Text style={styles.hint}>
                  {formatPaiseAsInr(parseRupeesToPaise(amountText)!)}
                </Text>
              ) : null}
            </View>
          </TourAnchor>

          <TourAnchor id="budget-category">
            <View ref={categoryRef} collapsable={false} style={styles.field}>
              <Text style={styles.label}>Categories</Text>
              <Text style={styles.hint}>
                Optional. Counts spend in any of these.
              </Text>
              <View style={styles.chipCloud}>
                <Pressable
                  onPress={() => setCategoryIds(new Set())}
                  style={({ pressed }) => [
                    styles.chip,
                    categoryIds.size === 0 && styles.chipOn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: categoryIds.size === 0 }}
                  accessibilityLabel="All categories"
                >
                  <Text
                    style={[
                      styles.chipText,
                      categoryIds.size === 0 && styles.chipTextOn,
                    ]}
                  >
                    All categories
                  </Text>
                </Pressable>
                {categories.map((item) => {
                  const on = categoryIds.has(item.id)
                  const label = formatCategoryLabel(item.name, item.emoji)
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setCategoryIds((prev) => toggleMember(prev, item.id))}
                      style={({ pressed }) => [
                        styles.chip,
                        on && styles.chipOn,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={label}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          </TourAnchor>

          {accounts.length > 1 || accountIds.size > 0 ? (
            <View style={styles.field}>
              <Text style={styles.label}>Accounts</Text>
              <Text style={styles.hint}>
                Optional. Counts spend paid from any of these.
              </Text>
              <View style={styles.chipCloud}>
                <Pressable
                  onPress={() => setAccountIds(new Set())}
                  style={({ pressed }) => [
                    styles.chip,
                    accountIds.size === 0 && styles.chipOn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: accountIds.size === 0 }}
                  accessibilityLabel="All accounts"
                >
                  <Text
                    style={[
                      styles.chipText,
                      accountIds.size === 0 && styles.chipTextOn,
                    ]}
                  >
                    All accounts
                  </Text>
                </Pressable>
                {accountChoices.map((item) => {
                  const on = accountIds.has(item.id)
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setAccountIds((prev) => toggleMember(prev, item.id))}
                      style={({ pressed }) => [
                        styles.chip,
                        styles.accountChip,
                        on && styles.chipOn,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={item.label}
                    >
                      <AccountIcon iconKey={item.iconKey} emoji={item.emoji} type={item.type} size={18} />
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Labels</Text>
            <Text style={styles.hint}>
              Optional. Counts spend tagged with any of these.
            </Text>
            {catalog.length === 0 ? (
              <Text style={styles.hint}>
                No labels yet. Create them in Customize.
              </Text>
            ) : (
              <View style={styles.chipCloud}>
                {catalog.map((item) => {
                  const on = labelIds.has(item.id)
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        setLabelIds((prev) => {
                          const next = new Set(prev)
                          if (next.has(item.id)) next.delete(item.id)
                          else next.add(item.id)
                          return next
                        })
                      }}
                      style={[styles.chip, on && styles.chipOn]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={item.name}
                    >
                      <Text
                        style={[styles.chipText, on && styles.chipTextOn]}
                      >
                        {item.name}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            )}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Color</Text>
            <View style={styles.colorRow}>
              {BUDGET_COLORS.map((swatch) => {
                const on = color.toLowerCase() === swatch.toLowerCase()
                return (
                  <Pressable
                    key={swatch}
                    onPress={() => setColor(swatch)}
                    style={[
                      styles.colorDot,
                      { backgroundColor: displayAccent(swatch, scheme) },
                      on && styles.colorDotOn,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Color ${swatch}`}
                  />
                )
              })}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Dates</Text>
            <View style={styles.chipCloud}>
              {PRESETS.map((opt) => {
                const range = presetRange(opt.value, new Date())
                const on = repeats
                  && sameLocalDay(startsAt, range.startsAt)
                  && sameLocalDay(endsAt, range.endsAt)
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => applyPreset(opt.value)}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={opt.label}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{repeats ? 'Period start' : 'Starts'}</Text>
            <Pressable
              onPress={() => openDate('start')}
              style={styles.dateBtn}
            >
              <Text style={styles.dateBtnText}>{formatDay(startsAt)}</Text>
            </Pressable>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{repeats ? 'Period end' : 'Ends'}</Text>
            <Pressable
              onPress={() => openDate('end')}
              style={styles.dateBtn}
            >
              <Text style={styles.dateBtnText}>{formatDay(endsAt)}</Text>
            </Pressable>
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.label}>Repeats</Text>
              <Text style={styles.hint}>{scheduleHint}</Text>
            </View>
            <Switch
              value={repeats}
              onValueChange={setRepeats}
              trackColor={{ false: colors.segmentTrack, true: colors.primary }}
              thumbColor={repeats ? colors.onPrimary : colors.knob}
              ios_backgroundColor={colors.segmentTrack}
              accessibilityLabel={`Repeats, ${repeats ? 'on' : 'off'}`}
            />
          </View>

          {Platform.OS === 'ios' && iosField ? (
            <View style={styles.iosPickerWrap}>
              <DateTimePicker
                value={iosField === 'start' ? startsAt : endsAt}
                mode="date"
                display="spinner"
                themeVariant={scheme}
                accentColor={colors.primary}
                onValueChange={onIosValueChange}
              />
              <Pressable
                onPress={() => setIosField(null)}
                style={styles.dateDone}
              >
                <Text style={styles.dateDoneText}>Done</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        <TourAnchor id="budget-save">
          <View style={styles.footer}>
            <Pressable
              onPress={() => void save()}
              style={({ pressed }) => [styles.saveBtn, pressed && styles.pressed]}
            >
              <Text style={styles.saveBtnText}>
                {editing ? 'Save' : 'Add budget'}
              </Text>
            </Pressable>
          </View>
        </TourAnchor>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function toggleMember(selected: Set<string>, id: string): Set<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

function formatDay(d: Date): string {
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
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
    padding: space.lg,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  field: {
    gap: space.sm,
  },
  label: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  hint: {
    fontSize: font.small,
    color: colors.textMuted,
    lineHeight: 18,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  switchCopy: {
    flex: 1,
    gap: space.xs,
  },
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
  accountChip: {
    flexDirection: 'row',
    gap: space.xs,
  },
  chipCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  chip: {
    minHeight: touchMin - 4,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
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
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotOn: {
    borderColor: colors.text,
  },
  dateBtn: {
    minHeight: touchMin,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  dateBtnText: {
    fontSize: font.body,
    color: colors.text,
    fontWeight: '500',
  },
  iosPickerWrap: {
    alignItems: 'center',
  },
  dateDone: {
    minHeight: touchMin,
    paddingHorizontal: space.sm,
    justifyContent: 'center',
  },
  dateDoneText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: font.body,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  saveBtn: {
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
  saveBtnText: {
    color: colors.onPrimary,
    fontSize: font.body,
    fontWeight: '700',
  },
})
}
