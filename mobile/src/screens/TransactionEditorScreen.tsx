import { useCallback, useEffect, useRef, useState } from 'react'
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
import { AccountIcon } from '../components/AccountIcon'
import {
  formatCategoryLabel,
  formatPaiseForInput,
  formatTxnAccount,
  parseRupeesToPaise,
} from '../format'
import {
  deleteTransaction,
  loadAccountRecords,
  loadCategoryRecords,
  loadLabelRecords,
  updateTransaction,
  type AccountRecord,
  type CategoryRecord,
  type LabelRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useTheme, useThemedStyles } from '../ThemeContext'
import type { ManualTransaction, TxPurpose } from '../types'
import {
  TX_PURPOSES,
  accountSideFrom,
  applyAccountSides,
  directionForPurpose,
  kindForPurpose,
  purposeLabel,
  purposeOf,
} from '../txnKind'
import { useAndroidBackPress } from '../useAndroidBackPress'
import { parseLinkedSms } from '../sms/smsText'

type Props = {
  transaction: ManualTransaction
  onBack: () => void
  onSaved: () => void
}

function EditorAccountField({
  label,
  accounts,
  selectedId,
  onPick,
}: {
  label: string
  accounts: AccountRecord[]
  selectedId: string | null
  onPick: (id: string | null) => void
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {accounts.length === 0 ? (
        <Text style={styles.hint}>
          No accounts yet. Create them in Customize.
        </Text>
      ) : (
        <View style={styles.chipCloud}>
          {accounts.map((item) => {
            const on = selectedId === item.id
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
              <Pressable
                key={item.id}
                onPress={() => onPick(on ? null : item.id)}
                style={[styles.chip, on && styles.chipOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={item.name}
              >
                <AccountIcon
                  iconKey={item.icon_key}
                  emoji={item.emoji}
                  type={item.type}
                  name={item.name}
                  size={22}
                />
                {caption ? (
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {caption}
                  </Text>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      )}
    </View>
  )
}

export function TransactionEditorScreen({
  transaction,
  onBack,
  onSaved,
}: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const [amountText, setAmountText] = useState(
    formatPaiseForInput(transaction.amountPaise),
  )
  const [note, setNote] = useState(transaction.note)
  const [category, setCategory] = useState(transaction.category)
  const [purpose, setPurpose] = useState<TxPurpose>(() =>
    purposeOf(transaction),
  )
  const [when, setWhen] = useState(() => new Date(transaction.createdAt))
  const [iosPickerOpen, setIosPickerOpen] = useState(false)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [catalog, setCatalog] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [accountId, setAccountId] = useState<string | null>(
    transaction.accountId,
  )
  const [toAccountId, setToAccountId] = useState<string | null>(
    transaction.counterpartyAccountId,
  )
  const [pickedLabels, setPickedLabels] = useState<Set<string>>(
    () => new Set(transaction.labels),
  )
  const [ignored, setIgnored] = useState(transaction.ignored)
  const scrollRef = useRef<ScrollView>(null)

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
  }, [])

  useEffect(() => {
    if (!iosPickerOpen) return
    const t = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true })
    }, 80)
    return () => clearTimeout(t)
  }, [iosPickerOpen])

  const openAndroidDateTime = useCallback(() => {
    DateTimePickerAndroid.open({
      value: when,
      mode: 'date',
      display: 'default',
      onValueChange: (_event, selectedDate) => {
        const withDate = new Date(when)
        withDate.setFullYear(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
        )
        setWhen(withDate)
        DateTimePickerAndroid.open({
          value: withDate,
          mode: 'time',
          display: 'default',
          is24Hour: false,
          onValueChange: (_e, selectedTime) => {
            const next = new Date(withDate)
            next.setHours(
              selectedTime.getHours(),
              selectedTime.getMinutes(),
              0,
              0,
            )
            setWhen(next)
          },
        })
      },
    })
  }, [when])

  function openDateTime() {
    Keyboard.dismiss()
    if (Platform.OS === 'android') {
      openAndroidDateTime()
    } else {
      setIosPickerOpen(true)
    }
  }

  function onIosValueChange(_event: DateTimePickerChangeEvent, date: Date) {
    setWhen(date)
  }

  function confirmDelete() {
    Alert.alert(
      'Delete transaction?',
      'It will be permanently deleted. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteTransaction(transaction.id).then(onSaved)
          },
        },
      ],
    )
  }

  async function save() {
    const amountPaise = parseRupeesToPaise(amountText)
    if (amountPaise === null || amountPaise <= 0) {
      Alert.alert('Amount', 'Enter a positive amount.')
      return
    }
    const from = accounts.find((a) => a.id === accountId) ?? null
    const to = accounts.find((a) => a.id === toAccountId) ?? null
    const picked = categories.find((c) => c.name === category)
    const savedCategory = category
    await updateTransaction({
      ...transaction,
      amountPaise,
      direction: directionForPurpose(purpose),
      kind: kindForPurpose(purpose),
      note: note.trim(),
      category: savedCategory,
      categoryEmoji: savedCategory
        ? (picked?.emoji ?? transaction.categoryEmoji)
        : null,
      labels: [...pickedLabels],
      ...applyAccountSides(accountSideFrom(from), accountSideFrom(to)),
      ignored,
      createdAt: when.toISOString(),
    })
    onSaved()
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to activity"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Activity</Text>
        </Pressable>
        <View style={styles.titleRow}>
          <Text style={styles.heading}>Edit transaction</Text>
          <Pressable
            onPress={confirmDelete}
            style={styles.deleteBtn}
            accessibilityRole="button"
            accessibilityLabel="Delete transaction"
          >
            <Text style={styles.deleteText}>Delete</Text>
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.field}>
            <Text style={styles.label}>Amount</Text>
            <TextInput
              value={amountText}
              onChangeText={setAmountText}
              keyboardType={
                Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'
              }
              style={styles.input}
              autoCorrect={false}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Note</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="optional"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Category</Text>
            <View style={styles.chipCloud}>
              {categories.map((item) => {
                const on = category === item.name
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setCategory(item.name)}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text
                      style={[styles.chipText, on && styles.chipTextOn]}
                    >
                      {formatCategoryLabel(item.name, item.emoji)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>

          {purpose === 'transfer' ? (
            <>
              <EditorAccountField
                label="From"
                accounts={accounts}
                selectedId={accountId}
                onPick={(id) => {
                  setAccountId(id)
                  setToAccountId((prev) => (id && prev === id ? null : prev))
                }}
              />
              <EditorAccountField
                label="To"
                accounts={accounts}
                selectedId={toAccountId}
                onPick={(id) => {
                  setToAccountId(id)
                  setAccountId((prev) => (id && prev === id ? null : prev))
                }}
              />
            </>
          ) : (
            <EditorAccountField
              label="Account"
              accounts={accounts}
              selectedId={accountId}
              onPick={setAccountId}
            />
          )}

          <View style={styles.field}>
            <Text style={styles.label}>Labels</Text>
            {catalog.length === 0 ? (
              <Text style={styles.hint}>
                No labels yet. Create them in Customize.
              </Text>
            ) : (
              <View style={styles.chipCloud}>
                {catalog.map((item) => {
                  const on = pickedLabels.has(item.name)
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        setPickedLabels((prev) => {
                          const next = new Set(prev)
                          if (next.has(item.name)) next.delete(item.name)
                          else next.add(item.name)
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
            <Text style={styles.label}>Type</Text>
            <View style={styles.purposeGrid}>
              {TX_PURPOSES.map((value) => {
                const on = purpose === value
                return (
                  <Pressable
                    key={value}
                    onPress={() => {
                      setPurpose(value)
                      if (value !== 'transfer') setToAccountId(null)
                    }}
                    style={[styles.purposeBtn, on && styles.segmentOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        on && styles.segmentTextOn,
                      ]}
                    >
                      {purposeLabel(value)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Ignored</Text>
            <View style={styles.segment}>
              <Pressable
                onPress={() => setIgnored(true)}
                style={[styles.segmentBtn, ignored && styles.segmentOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: ignored }}
                accessibilityLabel="Ignored, yes"
              >
                <Text
                  style={[styles.segmentText, ignored && styles.segmentTextOn]}
                >
                  Yes
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setIgnored(false)}
                style={[styles.segmentBtn, !ignored && styles.segmentOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: !ignored }}
                accessibilityLabel="Ignored, no"
              >
                <Text
                  style={[
                    styles.segmentText,
                    !ignored && styles.segmentTextOn,
                  ]}
                >
                  No
                </Text>
              </Pressable>
            </View>
            <Text style={styles.hint}>
              Ignored transactions stay in Activity but do not count toward
              spend, income, transfers, or budgets.
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>SMS</Text>
            {transaction.smsBody ? (
              parseLinkedSms(transaction.smsBody).map((leg, index) => (
                <View key={`${leg.sender}-${index}`} style={styles.smsBlock}>
                  {leg.sender ? (
                    <Text selectable style={styles.smsSender}>
                      {leg.sender}
                    </Text>
                  ) : null}
                  <Text selectable style={styles.smsBody}>
                    {leg.body}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.hint}>No text linked.</Text>
            )}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>When</Text>
            <Pressable onPress={openDateTime} style={styles.dateBtn}>
              <Text style={styles.dateBtnText}>
                {when.toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </Pressable>
            {Platform.OS === 'ios' && iosPickerOpen ? (
              <View
                style={styles.iosPickerWrap}
                onLayout={() => {
                  scrollRef.current?.scrollToEnd({ animated: true })
                }}
              >
                <DateTimePicker
                  value={when}
                  mode="datetime"
                  display="spinner"
                  themeVariant={scheme}
                  accentColor={colors.primary}
                  onValueChange={onIosValueChange}
                />
                <Pressable
                  onPress={() => setIosPickerOpen(false)}
                  style={styles.dateDone}
                >
                  <Text style={styles.dateDoneText}>Done</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={() => void save()}
            style={({ pressed }) => [styles.saveBtn, pressed && styles.pressed]}
          >
            <Text style={styles.saveBtnText}>Save</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  heading: {
    flex: 1,
    fontSize: font.title,
    fontWeight: '700',
    color: colors.text,
  },
  deleteBtn: {
    flexShrink: 0,
    minHeight: touchMin - 8,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
    marginRight: -space.sm,
  },
  deleteText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.danger,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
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
  hint: {
    fontSize: font.small,
    color: colors.textMuted,
    lineHeight: 18,
  },
  smsBlock: {
    gap: space.xs,
  },
  smsSender: {
    fontSize: font.small,
    fontWeight: '700',
    color: colors.text,
  },
  smsBody: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: font.small,
    lineHeight: 20,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  purposeGrid: {
    flexDirection: 'row',
    backgroundColor: colors.segmentTrack,
    borderRadius: radius.lg,
    padding: 3,
    gap: 3,
  },
  purposeBtn: {
    flex: 1,
    minHeight: touchMin - 4,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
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
