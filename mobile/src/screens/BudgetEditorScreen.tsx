import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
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
import { Ionicons } from '@expo/vector-icons'
import {
  formatCategoryLabel,
  formatPaiseAsInr,
  formatPaiseForInput,
  parseRupeesToPaise,
} from '../format'
import {
  BUDGET_COLORS,
  createBudget,
  loadBudgetRecords,
  loadCategoryRecords,
  loadLabelRecords,
  pickUnusedBudgetColor,
  updateBudget,
  type BudgetRepeat,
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
import { TourAnchor } from '../components/TourAnchor'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useTour } from '../TourContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Preset = 'monthly' | 'yearly' | 'custom'

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom', label: 'Custom' },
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
  const [amountText, setAmountText] = useState(
    editing ? formatPaiseForInput(editing.amountPaise) : '',
  )
  const [categoryId, setCategoryId] = useState<string | null>(
    editing?.categoryId ?? null,
  )
  const [preset, setPreset] = useState<Preset>(() =>
    editing ? repeatToPreset(editing.repeat) : 'monthly',
  )
  const [startsAt, setStartsAt] = useState<Date>(() =>
    editing?.startsAt ? new Date(editing.startsAt) : startOfMonth(),
  )
  const [endsAt, setEndsAt] = useState<Date | null>(
    editing?.endsAt ? new Date(editing.endsAt) : null,
  )
  const [iosField, setIosField] = useState<'start' | 'end' | null>(null)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [catalog, setCatalog] = useState<LabelRecord[]>([])
  const [labelIds, setLabelIds] = useState<Set<string>>(
    () => new Set(editing?.labels.map((l) => l.id) ?? []),
  )
  const [color, setColor] = useState(editing?.color ?? BUDGET_COLORS[0])
  const displayOrder = editing?.displayOrder ?? null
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
    void Promise.all([loadCategoryRecords(), loadLabelRecords()]).then(
      ([nextCategories, nextLabels]) => {
        setCategories(nextCategories)
        setCatalog(nextLabels)
      },
    )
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

  function applyPreset(next: Preset) {
    setPreset(next)
    const now = new Date()
    if (next === 'monthly') setStartsAt(startOfMonth(now))
    else if (next === 'yearly') setStartsAt(startOfYear(now))
    else setStartsAt(now)
  }

  const openAndroidDate = useCallback(
    (which: 'start' | 'end') => {
      const current =
        which === 'start' ? startsAt : (endsAt ?? new Date())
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
    if (preset === 'custom' && !endsAt) {
      Alert.alert('Dates', 'Custom budgets need a start and an end date.')
      return
    }
    if (endsAt && endsAt.getTime() < startsAt.getTime()) {
      Alert.alert('Dates', 'End date cannot be before start date.')
      return
    }

    const input = {
      amountPaise,
      repeat: presetToRepeat(preset),
      categoryId,
      labelIds: [...labelIds],
      startsAt: startsAt.toISOString(),
      endsAt: endsAt ? endsAt.toISOString() : null,
      color,
      displayOrder,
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
              <Text style={styles.label}>Category</Text>
              <Text style={styles.hint}>
                Optional. Overall applies to all spend unless you pick labels.
              </Text>
              <View style={styles.chipCloud}>
                <Pressable
                  onPress={() => setCategoryId(null)}
                  style={[styles.chip, categoryId === null && styles.chipOn]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      categoryId === null && styles.chipTextOn,
                    ]}
                  >
                    Overall
                  </Text>
                </Pressable>
                {categories.map((item) => {
                  const on = categoryId === item.id
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setCategoryId(item.id)}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {formatCategoryLabel(item.name, item.emoji)}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          </TourAnchor>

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
            <Text style={styles.label}>Repeats</Text>
            <View style={styles.segment}>
              {PRESETS.map((opt) => {
                const on = preset === opt.value
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => applyPreset(opt.value)}
                    style={[styles.segmentBtn, on && styles.segmentOn]}
                  >
                    <Text
                      style={[styles.segmentText, on && styles.segmentTextOn]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
            <Text style={styles.hint}>{presetHint(preset)}</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Starts</Text>
            <Pressable
              onPress={() => openDate('start')}
              style={styles.dateBtn}
            >
              <Text style={styles.dateBtnText}>{formatDay(startsAt)}</Text>
            </Pressable>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>
              Ends{preset === 'custom' ? '' : ' (optional)'}
            </Text>
            <View style={styles.dateRow}>
              <Pressable
                onPress={() => openDate('end')}
                style={styles.dateBtn}
              >
                <Text style={styles.dateBtnText}>
                  {endsAt ? formatDay(endsAt) : 'Open-ended'}
                </Text>
              </Pressable>
              {endsAt ? (
                <Pressable
                  onPress={() => setEndsAt(null)}
                  style={styles.clearBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Clear end date"
                >
                  <Text style={styles.clearBtnText}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {Platform.OS === 'ios' && iosField ? (
            <View style={styles.iosPickerWrap}>
              <DateTimePicker
                value={
                  iosField === 'start'
                    ? startsAt
                    : (endsAt ?? new Date())
                }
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

function repeatToPreset(repeat: BudgetRepeat): Preset {
  if (repeat === 'yearly') return 'yearly'
  if (repeat === 'none') return 'custom'
  return 'monthly'
}

function presetToRepeat(preset: Preset): BudgetRepeat {
  if (preset === 'yearly') return 'yearly'
  if (preset === 'custom') return 'none'
  return 'monthly'
}

function presetHint(preset: Preset): string {
  if (preset === 'monthly') {
    return 'Resets each calendar month. End date stops the series.'
  }
  if (preset === 'yearly') {
    return 'Resets each calendar year. End date stops the series.'
  }
  return 'One window from start to end. Does not repeat.'
}

function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

function startOfYear(d = new Date()): Date {
  return new Date(d.getFullYear(), 0, 1)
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
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.segmentTrack,
    borderRadius: radius.lg,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    minHeight: touchMin - 4,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: {
    backgroundColor: colors.segmentFill,
  },
  segmentText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  segmentTextOn: {
    color: colors.text,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  dateBtn: {
    flex: 1,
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
  clearBtn: {
    minHeight: touchMin,
    paddingHorizontal: space.sm,
    justifyContent: 'center',
  },
  clearBtnText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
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
