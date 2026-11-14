import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  FlatList,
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
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import {
  catalogAllowsCustom,
  catalogCustomLabel,
  catalogCustomPlaceholder,
  catalogForType,
  catalogPickerTitle,
  findCatalogItem,
  type AccountCatalogItem,
} from '../accountCatalog'
import { AccountIcon } from '../components/AccountIcon'
import { FadeScaleModal } from '../components/FadeScaleModal'
import { TourAnchor } from '../components/TourAnchor'
import { MAX_BALANCE_PAISE, normalizeLast4 } from '../db/accountFields'
import { normalizeName } from '../parseEntry'
import {
  ACCOUNT_TYPE_LABELS,
  accountDisplayEmoji,
  formatPaiseForInput,
  parseRupeesToPaise,
} from '../format'
import {
  createAccount,
  loadAccountOpening,
  updateAccount,
  type AccountOpening,
  type AccountRecord,
  type AccountType,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, Card, Chip, DateField } from '../ui'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

const TYPE_OPTIONS: AccountType[] = ['cash', 'bank', 'credit_card', 'wallet', 'other']

type Props = {
  mode: { kind: 'create' } | { kind: 'edit'; account: AccountRecord }
  onBack: () => void
  onSaved: (next: AccountRecord[]) => void
}

export function AccountEditorScreen({ mode, onBack, onSaved }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const editing = mode.kind === 'edit' ? mode.account : null
  const [type, setType] = useState<AccountType>(editing?.type ?? 'bank')
  const [pickedKey, setPickedKey] = useState<string | null>(() =>
    editing ? (findCatalogItem(editing.type, editing.icon_key)?.icon_key ?? null) : null,
  )
  const [useCustom, setUseCustom] = useState(() => {
    if (!editing || !catalogAllowsCustom(editing.type)) return false
    return findCatalogItem(editing.type, editing.icon_key) === null
  })
  const [name, setName] = useState(editing?.name ?? '')
  const [last4, setLast4] = useState(editing?.last4 ?? '')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [openingText, setOpeningText] = useState('')
  /** Null means now: a new balance, or one whose amount changed with no date picked. */
  const [openingAt, setOpeningAt] = useState<string | null>(null)
  const [openingPicked, setOpeningPicked] = useState(false)
  /** A save before the stored balance loads would clear it, so it waits. */
  const [openingLoaded, setOpeningLoaded] = useState(() => !editing)
  const [limitText, setLimitText] = useState('')
  const [iosDatePicker, setIosDatePicker] = useState(false)
  const [today] = useState(() => new Date())
  const [keyboardInset, setKeyboardInset] = useState(0)
  const scrollRef = useRef<ScrollView>(null)
  const bodyRef = useRef<View>(null)

  const title = editing ? 'Edit account' : 'New account'
  const catalog = catalogForType(type)
  const picked = findCatalogItem(type, pickedKey)
  const custom = type === 'other' || useCustom
  const showCatalog = catalog.length > 0
  const showLast4 = type === 'bank' || type === 'credit_card' || type === 'wallet'
  const showName = custom || picked !== null
  const owed = type === 'credit_card'
  const limitPaise = owed ? parseRupeesToPaise(limitText) : null
  const editingId = editing?.id ?? null
  const typeEmoji = accountDisplayEmoji({
    type,
    emoji: null,
    icon_key: null,
  })

  useEffect(() => {
    if (Platform.OS !== 'android') return
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const kbY = e.endCoordinates.screenY
      requestAnimationFrame(() => {
        bodyRef.current?.measureInWindow((_x, y, _w, h) => {
          const overflow = y + h - kbY
          setKeyboardInset(overflow > 0 ? overflow : 0)
          requestAnimationFrame(() => {
            scrollRef.current?.scrollToEnd({ animated: true })
          })
        })
      })
    })
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardInset(0)
    })
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  useEffect(() => {
    if (!editingId) return
    let live = true
    void loadAccountOpening(editingId).then((opening) => {
      if (!live) return
      setOpeningLoaded(true)
      if (opening.openingBalancePaise != null) {
        setOpeningText(formatSignedForInput(opening.openingBalancePaise))
        setOpeningAt(opening.openingBalanceAt)
      }
      if (opening.creditLimitPaise != null) {
        setLimitText(formatPaiseForInput(opening.creditLimitPaise))
      }
    })
    return () => {
      live = false
    }
  }, [editingId])

  /** The balance at the end of a past day, or now for today, so today's rows aren't added twice. */
  function pickOpeningDay(date: Date) {
    const now = new Date()
    const at = isSameLocalDay(date, now) ? now : endOfLocalDay(date)
    setOpeningAt(at.toISOString())
    setOpeningPicked(true)
  }

  function changeOpeningText(next: string) {
    setOpeningText(next)
    // A new figure is today's unless the person picks its date.
    if (!openingPicked) setOpeningAt(null)
  }

  function openOpeningDate() {
    Keyboard.dismiss()
    const value = openingAt ? new Date(openingAt) : new Date()
    const pick = (date: Date) => pickOpeningDay(date)
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        display: 'default',
        maximumDate: new Date(),
        onValueChange: (_event, selected) => pick(selected),
      })
    } else setIosDatePicker(true)
  }

  useAndroidBackPress(
    useCallback(() => {
      if (pickerOpen) {
        setPickerOpen(false)
        return true
      }
      onBack()
      return true
    }, [onBack, pickerOpen]),
  )

  const previewName = useMemo(() => {
    if (custom) return normalizeName(name) || 'Account'
    return normalizeName(name) || picked?.name || catalogPickerTitle(type)
  }, [custom, name, picked, type])

  function applyType(next: AccountType) {
    if (next === type) return
    setPickerOpen(false)
    setType(next)

    if (next === 'cash') {
      const cash = catalogForType('cash')[0] ?? null
      setUseCustom(false)
      setPickedKey(cash?.icon_key ?? null)
      if (cash && (!name.trim() || catalogNameLocked(name, type, pickedKey))) {
        setName(cash.name)
      }
      return
    }

    if (next === 'other') {
      setUseCustom(false)
      setPickedKey(null)
      return
    }

    const nextItem = findCatalogItem(next, pickedKey)
    if (nextItem) {
      setUseCustom(false)
      setPickedKey(nextItem.icon_key)
      if (!name.trim() || catalogNameLocked(name, type, pickedKey)) {
        setName(nextItem.name)
      }
      return
    }

    if (useCustom && catalogAllowsCustom(next)) {
      setPickedKey(null)
      return
    }

    setUseCustom(false)
    setPickedKey(null)
    if (catalogNameLocked(name, type, pickedKey)) setName('')
  }

  function applyItem(item: AccountCatalogItem) {
    const lockName = catalogNameLocked(name, type, pickedKey)
    setUseCustom(false)
    setPickedKey(item.icon_key)
    if (!name.trim() || lockName) setName(item.name)
    setPickerOpen(false)
  }

  function applyCustom() {
    const current = findCatalogItem(type, pickedKey)
    setUseCustom(true)
    setPickedKey(null)
    if (current && normalizeName(name) === current.name) setName('')
    setPickerOpen(false)
  }

  async function save() {
    if (showCatalog && !picked && !useCustom) {
      Alert.alert(
        catalogPickerTitle(type),
        `Pick a ${catalogPickerTitle(type).toLowerCase()} from the list.`,
      )
      return
    }

    const key = custom ? normalizeName(name) : normalizeName(name) || picked?.name || ''
    if (!key) {
      Alert.alert('Account', 'Enter a name for this account.')
      return
    }

    const digits = normalizeLast4(last4)
    if (showLast4 && last4.replace(/\D/g, '').length > 0 && digits?.length !== 4) {
      Alert.alert('Last 4', 'Use four digits, or leave this blank.')
      return
    }

    if (!openingLoaded) return
    const openingPaise = openingText.trim() ? parseSignedRupeesToPaise(openingText) : null
    if (
      openingText.trim() &&
      (openingPaise === null || Math.abs(openingPaise) > MAX_BALANCE_PAISE)
    ) {
      Alert.alert(
        owed ? 'Amount owed' : 'Account balance',
        'Enter an amount in rupees, or leave it blank.',
      )
      return
    }
    if (
      owed &&
      limitText.trim() &&
      (limitPaise === null || limitPaise <= 0 || limitPaise > MAX_BALANCE_PAISE)
    ) {
      Alert.alert('Credit limit', 'Enter the limit in rupees, or leave it blank.')
      return
    }
    const opening: AccountOpening = {
      openingBalancePaise: openingPaise,
      openingBalanceAt: openingPaise === null ? null : (openingAt ?? new Date().toISOString()),
      creditLimitPaise: owed ? limitPaise : null,
    }

    const input = {
      name: key,
      type,
      institution: picked?.institution ?? null,
      last4: showLast4 ? digits : null,
      icon_key: picked?.icon_key ?? null,
      emoji: custom || type === 'cash' ? typeEmoji : null,
    }

    if (!editing) {
      onSaved(await createAccount(input, opening))
      return
    }
    onSaved(await updateAccount(editing.id, input, opening))
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label="Accounts" onPress={onBack} />
        <Text style={styles.heading}>{title}</Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          ref={bodyRef}
          style={[styles.flex, keyboardInset > 0 && { paddingBottom: keyboardInset }]}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            <Card style={styles.preview}>
              <AccountIcon
                iconKey={picked?.icon_key}
                emoji={custom ? typeEmoji : null}
                type={type}
                name={previewName}
                size={40}
              />
              <View style={styles.previewCopy}>
                <Text style={styles.previewName} numberOfLines={1}>
                  {previewName}
                </Text>
                <Text style={styles.previewMeta} numberOfLines={1}>
                  {ACCOUNT_TYPE_LABELS[type]}
                  {showLast4 && last4.length === 4 ? ` · ••••${last4}` : ''}
                </Text>
              </View>
            </Card>

            <TourAnchor id="account-type">
              <View style={styles.field}>
                <Text style={styles.label}>Type</Text>
                <View style={styles.chipCloud}>
                  {TYPE_OPTIONS.map((opt) => {
                    const on = type === opt
                    return (
                      <Chip
                        key={opt}
                        label={ACCOUNT_TYPE_LABELS[opt]}
                        selected={on}
                        onPress={() => applyType(opt)}
                      />
                    )
                  })}
                </View>
              </View>
            </TourAnchor>

            {showCatalog || showName ? (
              <TourAnchor id="account-who">
                {showCatalog ? (
                  <View style={styles.field}>
                    <Text style={styles.label}>{catalogPickerTitle(type)}</Text>
                    {type === 'cash' ? (
                      <Text style={styles.hint}>Physical cash you spend from.</Text>
                    ) : null}
                    <Pressable
                      onPress={() => setPickerOpen(true)}
                      style={styles.dropdown}
                      accessibilityRole="button"
                      accessibilityLabel={`${catalogPickerTitle(type)} picker`}
                      accessibilityHint="Opens the list of institutions"
                    >
                      {picked ? (
                        <>
                          <AccountIcon
                            iconKey={picked.icon_key}
                            type={type}
                            name={picked.name}
                            size={32}
                          />
                          <Text style={styles.dropdownValue} numberOfLines={1}>
                            {picked.name}
                          </Text>
                        </>
                      ) : useCustom ? (
                        <>
                          <AccountIcon emoji={typeEmoji} type={type} name={previewName} size={32} />
                          <Text style={styles.dropdownValue} numberOfLines={1}>
                            {catalogCustomLabel(type)}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.dropdownPlaceholder} numberOfLines={1}>
                          Select a {catalogPickerTitle(type).toLowerCase()}
                        </Text>
                      )}
                      <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
                    </Pressable>
                    {catalogAllowsCustom(type) && !useCustom ? (
                      <Text style={styles.hint}>
                        Not in the list? Choose {catalogCustomLabel(type).toLowerCase()}.
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {showName ? (
                  <View style={styles.field}>
                    <Text style={styles.label}>{custom ? 'Name' : 'Label'}</Text>
                    {custom ? null : (
                      <Text style={styles.hint}>
                        Optional. Defaults to {picked?.name}. Change it if you keep more than one.
                      </Text>
                    )}
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder={
                        custom ? catalogCustomPlaceholder(type) : (picked?.name ?? 'Account')
                      }
                      placeholderTextColor={colors.textMuted}
                      style={styles.input}
                      autoCapitalize="words"
                      autoCorrect={false}
                      autoFocus={custom && !editing}
                    />
                  </View>
                ) : null}
              </TourAnchor>
            ) : null}

            {showLast4 ? (
              <View style={styles.field}>
                <Text style={styles.label}>Last 4 digits</Text>
                <Text style={styles.hint}>
                  Optional. Helps tell two of the same {catalogPickerTitle(type).toLowerCase()}{' '}
                  apart.
                </Text>
                <TextInput
                  value={last4}
                  onChangeText={(next) => setLast4(next.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4321"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  keyboardType="number-pad"
                  maxLength={4}
                />
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>{owed ? 'Amount owed' : 'Account balance'}</Text>
              <View style={styles.balanceRow}>
                <TextInput
                  value={openingText}
                  onChangeText={changeOpeningText}
                  placeholder="Optional"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, styles.balanceInput]}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel={owed ? 'Amount owed in rupees' : 'Account balance in rupees'}
                />
                <DateField
                  value={formatOpeningDate(openingAt)}
                  onPress={openOpeningDate}
                  accessibilityLabel={`As of ${formatOpeningDate(openingAt)}`}
                />
              </View>
              {Platform.OS === 'ios' && iosDatePicker ? (
                <View>
                  <DateTimePicker
                    value={openingAt ? new Date(openingAt) : today}
                    mode="date"
                    display="spinner"
                    maximumDate={today}
                    themeVariant={scheme}
                    accentColor={colors.primary}
                    onValueChange={(_event: DateTimePickerChangeEvent, date: Date) =>
                      pickOpeningDay(date)
                    }
                  />
                  <Button
                    variant="text"
                    size="sm"
                    label="Done"
                    onPress={() => setIosDatePicker(false)}
                  />
                </View>
              ) : null}
            </View>

            {owed ? (
              <View style={styles.field}>
                <Text style={styles.label}>Credit limit</Text>
                <TextInput
                  value={limitText}
                  onChangeText={setLimitText}
                  placeholder="Optional"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Credit limit in rupees"
                />
              </View>
            ) : null}
          </ScrollView>

          <TourAnchor id="account-save">
            <View style={styles.footer}>
              <Button label={editing ? 'Save' : 'Add account'} onPress={() => void save()} />
            </View>
          </TourAnchor>
        </View>
      </KeyboardAvoidingView>

      <FadeScaleModal
        visible={pickerOpen}
        onRequestClose={() => setPickerOpen(false)}
        accessibilityLabel="Close picker"
      >
        <Card padded={false} style={styles.modalCard}>
          <Text style={styles.modalTitle}>{catalogPickerTitle(type)}</Text>
          <FlatList
            data={catalog}
            keyExtractor={(item) => item.icon_key}
            keyboardShouldPersistTaps="handled"
            style={styles.modalList}
            renderItem={({ item, index }) => {
              const on = !useCustom && pickedKey === item.icon_key
              const last = index === catalog.length - 1 && !catalogAllowsCustom(type)
              return (
                <Pressable
                  onPress={() => applyItem(item)}
                  style={[
                    styles.catalogRow,
                    last && styles.catalogRowLast,
                    on && styles.catalogRowOn,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={item.name}
                >
                  <AccountIcon iconKey={item.icon_key} type={type} name={item.name} size={36} />
                  <Text style={styles.catalogName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  {on ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  ) : (
                    <View style={styles.catalogCheckSpacer} />
                  )}
                </Pressable>
              )
            }}
            ListFooterComponent={
              catalogAllowsCustom(type) ? (
                <Pressable
                  onPress={applyCustom}
                  style={[
                    styles.catalogRow,
                    styles.catalogRowLast,
                    useCustom && styles.catalogRowOn,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: useCustom }}
                  accessibilityLabel={catalogCustomLabel(type)}
                >
                  <AccountIcon emoji={typeEmoji} type={type} size={36} />
                  <Text style={styles.catalogName} numberOfLines={2}>
                    {catalogCustomLabel(type)}
                  </Text>
                  {useCustom ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  ) : (
                    <View style={styles.catalogCheckSpacer} />
                  )}
                </Pressable>
              ) : null
            }
          />
        </Card>
      </FadeScaleModal>
    </SafeAreaView>
  )
}

function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** "9 Nov 2026": the day the balance was true on. */
function formatOpeningDate(iso: string | null): string {
  const date = iso ? new Date(iso) : new Date()
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Rupees that may be negative (an overdraft, or a card in credit). */
function parseSignedRupeesToPaise(raw: string): number | null {
  const trimmed = raw.trim()
  const negative = /^[-−]/.test(trimmed)
  const paise = parseRupeesToPaise(negative ? trimmed.slice(1) : trimmed)
  if (paise === null) return null
  return negative ? -paise : paise
}

function formatSignedForInput(paise: number): string {
  return `${paise < 0 ? '-' : ''}${formatPaiseForInput(paise)}`
}

function catalogNameLocked(name: string, type: AccountType, iconKey: string | null): boolean {
  const current = findCatalogItem(type, iconKey)
  if (!current) return true
  return normalizeName(name) === current.name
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
    preview: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      padding: space.md,
    },
    previewCopy: {
      flex: 1,
      gap: space.xxs,
    },
    previewName: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    previewMeta: {
      fontSize: font.small,
      color: colors.textMuted,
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
    balanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
    },
    balanceInput: {
      flex: 1,
    },
    chipCloud: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.sm,
    },
    dropdown: {
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      backgroundColor: colors.surface,
    },
    dropdownValue: {
      flex: 1,
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    dropdownPlaceholder: {
      flex: 1,
      fontSize: font.body,
      color: colors.textMuted,
    },
    modalCard: {
      maxHeight: '70%',
      borderRadius: radius.xl,
      zIndex: 1,
    },
    modalTitle: {
      fontSize: font.body,
      fontWeight: '700',
      color: colors.text,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
    },
    modalList: {
      flexGrow: 0,
      flexShrink: 1,
    },
    catalogRow: {
      minHeight: touchMin + space.sm,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      gap: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    catalogRowLast: {
      borderBottomWidth: 0,
    },
    catalogRowOn: {
      backgroundColor: colors.primaryMuted,
    },
    catalogName: {
      flex: 1,
      fontSize: font.body,
      fontWeight: '600',
      color: colors.text,
    },
    catalogCheckSpacer: {
      width: 20,
      height: 20,
    },
    footer: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
  })
}
