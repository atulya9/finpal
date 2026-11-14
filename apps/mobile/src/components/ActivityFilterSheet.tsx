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
  TextInput,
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
import type { SavedFilterRecord } from '../db/savedFilters'
import { localMonthRange } from '../db/util'
import {
  addLocalDays,
  formatLocalDay,
  parseLocalDay,
  UNCATEGORIZED_ID,
  type Filter,
} from '../filter'
import {
  LIST_NAME_MAX,
  UNCATEGORIZED_LABEL,
  canSaveAsList,
  cleanListName,
  filtersForList,
  listFilterFromActivity,
  listMatchesNothing,
  listNameTaken,
  pruneListFilter,
  sameListFilter,
} from '../savedLists'
import { AccountIcon } from './AccountIcon'
import { formatBudgetTitle, formatCategoryLabel, formatTxnAccount } from '../format'
import type { AccountRecord, BudgetRecord, CategoryRecord, LabelRecord } from '../storage'
import { displayAccent, font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { TX_PURPOSES, purposeLabel } from '../txnKind'
import { Button, Chip } from '../ui'
import { modalOrientations, wideColumnStyle } from '../ui/ContentColumn'

type Props = {
  visible: boolean
  value: ActivityFilters
  categories: CategoryRecord[]
  labels: LabelRecord[]
  budgets: BudgetRecord[]
  accounts: AccountRecord[]
  /** Saved lists (#255), in the user's order. */
  lists: SavedFilterRecord[]
  /** Store the sheet's filter under a name. Rejects when it could not be saved. */
  onSaveList: (name: string, filter: Filter) => Promise<void>
  onApply: (next: ActivityFilters) => void
  onClose: () => void
}

/** Tax-year views come from the Tax screen (#243), not this sheet. */
type SheetDatePreset = Exclude<DatePreset, 'taxYear'>

const DATE_PRESETS: { value: SheetDatePreset; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom' },
]

function defaultCustomRange(now = new Date()): { from: Date; to: Date } {
  const month = localMonthRange(now)
  return { from: month.from, to: addLocalDays(month.to, -1) }
}

function customRangeFrom(filters: ActivityFilters): { from: Date; to: Date } | null {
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
  lists,
  onSaveList,
  onApply,
  onClose,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const insets = useSafeAreaInsets()
  const [draft, setDraft] = useState(value)
  const [initialCustom] = useState(() => customRangeFrom(value) ?? defaultCustomRange())
  const customRef = useRef(initialCustom)
  const [customFrom, setCustomFrom] = useState(initialCustom.from)
  const [customTo, setCustomTo] = useState(initialCustom.to)
  const [iosField, setIosField] = useState<'from' | 'to' | null>(null)
  const [shown, setShown] = useState(visible)
  /** Null while the name field is closed. */
  const [listName, setListName] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [savingList, setSavingList] = useState(false)
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current

  useEffect(() => {
    const custom = customRangeFrom(value)
    if (custom) customRef.current = custom
  }, [value])

  useEffect(() => {
    if (!visible) return
    setDraft(value)
    setIosField(null)
    setListName(null)
    setListError(null)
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

  function setPreset(preset: SheetDatePreset) {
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

  /** The draft with the custom days as picked: what Done applies and what a list stores. */
  function resolvedDraft(): ActivityFilters {
    if (draft.filter.date?.preset !== 'custom') return draft
    const { from, to } = normalizeCustomRange(customFrom, customTo)
    return {
      ...draft,
      filter: {
        ...draft.filter,
        date: { preset: 'custom', from: formatLocalDay(from), to: formatLocalDay(to) },
      },
    }
  }

  async function apply() {
    // A name typed but not saved: Done saves it, and stays open if it can't.
    if (listName !== null && cleanListName(listName) && !(await saveList())) return
    const { from, to } = normalizeCustomRange(customFrom, customTo)
    customRef.current = { from, to }
    setCustomFrom(from)
    setCustomTo(to)
    onApply(resolvedDraft())
    onClose()
  }

  function pickList(list: SavedFilterRecord) {
    const next = filtersForList(list.filter)
    const custom = customRangeFrom(next)
    if (custom) {
      setCustomFrom(custom.from)
      setCustomTo(custom.to)
    }
    setIosField(null)
    setListName(null)
    setListError(null)
    setDraft(next)
  }

  /** True when the list was saved. */
  async function saveList(): Promise<boolean> {
    if (listName === null || savingList) return false
    const name = cleanListName(listName)
    if (!name) {
      setListError('Give the list a name.')
      return false
    }
    if (listNameTaken(name, lists)) {
      setListError('You already have a list with that name.')
      return false
    }
    setSavingList(true)
    try {
      await onSaveList(name, listFilterFromActivity(resolvedDraft()))
      setListName(null)
      setListError(null)
      return true
    } catch {
      setListError('Could not save the list. Please try again.')
      return false
    } finally {
      setSavingList(false)
    }
  }

  // A list whose category or label was deleted matches nothing; Customize → Lists says so.
  const usableLists = lists.filter(
    (list) => !listMatchesNothing(list.filter, { categories, labels, accounts }),
  )
  const draftListFilter = listFilterFromActivity(resolvedDraft())
  const saveable = canSaveAsList(resolvedDraft())
  const currentList =
    draft.budgetIds.length === 0 && !draft.series
      ? lists.find((list) =>
          sameListFilter(
            pruneListFilter(list.filter, { categories, labels, accounts }),
            draftListFilter,
          ),
        )
      : undefined

  if (!shown) return null

  return (
    <Modal
      visible
      transparent
      animationType="none"
      supportedOrientations={modalOrientations}
      onRequestClose={onClose}
    >
      <View
        style={[styles.root, { paddingLeft: insets.left, paddingRight: insets.right }]}
        pointerEvents="box-none"
      >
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
            wideColumnStyle,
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
              onPress={() => void apply()}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="Apply filters"
            >
              <Text style={[styles.headerBtnText, styles.headerBtnStrong]}>Done</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {usableLists.length > 0 || saveable ? (
              <Section title="Lists">
                {usableLists.length > 0 ? (
                  <View style={styles.chipCloud}>
                    {usableLists.map((list) => (
                      <Chip
                        key={list.id}
                        label={list.name}
                        selected={currentList?.id === list.id}
                        onPress={() => pickList(list)}
                      />
                    ))}
                  </View>
                ) : null}
                {listName !== null ? (
                  <View style={styles.listSave}>
                    <TextInput
                      value={listName}
                      onChangeText={(text) => {
                        setListName(text)
                        setListError(null)
                      }}
                      placeholder="Name this list"
                      placeholderTextColor={colors.textMuted}
                      style={styles.listInput}
                      maxLength={LIST_NAME_MAX}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={() => void saveList()}
                      accessibilityLabel="List name"
                    />
                    <Button
                      size="sm"
                      label="Save"
                      disabled={savingList}
                      onPress={() => void saveList()}
                      accessibilityLabel="Save list"
                    />
                  </View>
                ) : saveable && !currentList ? (
                  <Button
                    variant="text"
                    size="sm"
                    icon="bookmark-outline"
                    label="Save as list"
                    onPress={() => setListName('')}
                    accessibilityHint="Keeps these filters under a name"
                    style={styles.listSaveLink}
                  />
                ) : null}
                {listError ? <Text style={styles.listError}>{listError}</Text> : null}
                {listName !== null && draft.budgetIds.length > 0 ? (
                  <Text style={styles.hint}>A list does not keep the budgets you picked.</Text>
                ) : null}
              </Section>
            ) : null}

            <Section title="Duration">
              <View style={styles.chipCloud}>
                {DATE_PRESETS.map((item) => (
                  <Chip
                    key={item.value}
                    label={item.label}
                    selected={
                      item.value === 'month'
                        ? draft.filter.date?.preset === 'month' && draft.monthCursor == null
                        : draft.filter.date?.preset === item.value
                    }
                    onPress={() => setPreset(item.value)}
                  />
                ))}
              </View>
              {draft.filter.date?.preset === 'custom' ? (
                <View style={styles.dateRow}>
                  <DateField label="From" value={customFrom} onPress={() => openDate('from')} />
                  <DateField label="To" value={customTo} onPress={() => openDate('to')} />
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
                    selected={(draft.filter.kinds ?? []).includes(value)}
                    multiple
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
                  selected={(draft.filter.ignored ?? []).includes('active')}
                  multiple
                  onPress={() =>
                    setDraft((prev) => ({
                      ...prev,
                      filter: {
                        ...prev.filter,
                        ignored: toggleIgnoreStatus(prev.filter.ignored ?? [], 'active'),
                      },
                    }))
                  }
                />
                <Chip
                  label="Ignored"
                  selected={(draft.filter.ignored ?? []).includes('ignored')}
                  multiple
                  onPress={() =>
                    setDraft((prev) => ({
                      ...prev,
                      filter: {
                        ...prev.filter,
                        ignored: toggleIgnoreStatus(prev.filter.ignored ?? [], 'ignored'),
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
                        multiple
                        leading={
                          <AccountIcon
                            iconKey={item.icon_key}
                            emoji={item.emoji}
                            type={item.type}
                            name={item.name}
                            size={18}
                          />
                        }
                        selected={(draft.filter.accountIds ?? []).includes(item.id)}
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            filter: {
                              ...prev.filter,
                              accountIds: toggleString(prev.filter.accountIds ?? [], item.id),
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
              ) : null}
              <View style={styles.chipCloud}>
                {[
                  ...categories,
                  { id: UNCATEGORIZED_ID, name: UNCATEGORIZED_LABEL, emoji: null },
                ].map((item) => (
                  <Chip
                    key={item.id}
                    label={formatCategoryLabel(item.name, item.emoji)}
                    selected={(draft.filter.categoryIds ?? []).includes(item.id)}
                    multiple
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        filter: {
                          ...prev.filter,
                          categoryIds: toggleString(prev.filter.categoryIds ?? [], item.id),
                        },
                      }))
                    }
                  />
                ))}
              </View>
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
                      selected={(draft.filter.labelIds ?? []).includes(item.id)}
                      multiple
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          filter: {
                            ...prev.filter,
                            labelIds: toggleString(prev.filter.labelIds ?? [], item.id),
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
                      label={formatBudgetTitle(item)}
                      selected={draft.budgetIds.includes(item.id)}
                      multiple
                      leading={
                        <View
                          style={[
                            styles.dot,
                            { backgroundColor: displayAccent(item.color, scheme) },
                          ]}
                        />
                      }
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  )
}

function DateField({ label, value, onPress }: { label: string; value: Date; onPress: () => void }) {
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
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    handle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: radius.xs,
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
    listSave: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    listInput: {
      flex: 1,
      minHeight: touchMin,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      fontSize: font.body,
      color: colors.text,
      backgroundColor: colors.surfaceMuted,
    },
    listSaveLink: {
      alignSelf: 'flex-start',
    },
    listError: {
      fontSize: font.small,
      color: colors.danger,
      lineHeight: 18,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: radius.xs,
    },
    dateRow: {
      flexDirection: 'row',
      gap: space.sm,
    },
    dateField: {
      flex: 1,
      minHeight: touchMin + space.sm,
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
      marginTop: space.xxs,
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
  })
}
