import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AccountIcon } from '../components/AccountIcon'
import { EditorChipSheet } from '../components/EditorChipSheet'
import { TourAnchor } from '../components/TourAnchor'
import { useTour } from '../TourContext'
import {
  formatCategoryLabel,
  formatPaiseAsInr,
  formatTxnAccount,
} from '../format'
import {
  filterCategories,
  namesMatch,
  normalizeName,
  parseCategoryToken,
  parseEntryInput,
  stripCategoryTokens,
} from '../parseEntry'
import type { TabParamList } from '../navigation'
import { showEntryLegend } from '../onboarding'
import {
  countTransactions,
  insertTransaction,
  loadAccountRecords,
  loadCategoryRecords,
  loadLabelRecords,
  loadSettings,
  newId,
  updateSettings,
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
  addLabelForPurpose,
  applyAccountSides,
  directionForPurpose,
  kindForPurpose,
  purposeLabel,
} from '../txnKind'

type Props = {
  focusKey?: number
  onSaved?: () => void
}

const CHIP_ROW_HEIGHT = touchMin
/** Same quick row as the transaction editor. The rest open in a sheet. */
const QUICK_CHIPS = 5
/** After the first save this session, do not steal focus back. */
let suppressEntryAutoFocus = false

function quickChips<T>(items: readonly T[], selected: (item: T) => boolean): { shown: T[]; more: boolean } {
  const shown = items.slice(0, QUICK_CHIPS)
  for (const item of items) {
    if (selected(item) && !shown.includes(item)) shown.unshift(item)
  }
  return { shown, more: items.length > QUICK_CHIPS }
}

type ChipItem = {
  key: string
  name: string
  emoji?: string | null
  isNew?: boolean
}

function AccountChip({
  item,
  selected,
  onPress,
}: {
  item: AccountRecord
  selected: boolean
  onPress: () => void
}) {
  const { styles } = useThemedStyles(makeStyles)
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
      onPress={onPress}
      style={[styles.chip, styles.chipAccount, selected && styles.chipOn]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={item.name}
    >
      <AccountIcon
        iconKey={item.icon_key}
        emoji={item.emoji}
        type={item.type}
        name={item.name}
        size={18}
      />
      {caption ? (
        <Text style={[styles.chipText, selected && styles.chipTextOn]}>
          {caption}
        </Text>
      ) : null}
    </Pressable>
  )
}

function AccountChipGroup({
  label,
  accounts,
  selectedId,
  onPick,
  onMore,
}: {
  label: string
  accounts: AccountRecord[]
  selectedId: string | null
  onPick: (id: string) => void
  onMore: () => void
}) {
  const { styles } = useThemedStyles(makeStyles)
  const { shown, more } = quickChips(accounts, (item) => item.id === selectedId)
  return (
    <View style={styles.chipGroup}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={styles.chipCloud}>
        {shown.map((item) => (
          <AccountChip
            key={item.id}
            item={item}
            selected={selectedId === item.id}
            onPress={() => onPick(item.id)}
          />
        ))}
        {more ? (
          <Pressable
            onPress={onMore}
            style={styles.chip}
            accessibilityRole="button"
            accessibilityLabel={`All ${label.toLowerCase()}`}
          >
            <Text style={styles.chipText}>···</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

/**
 * Landing entry: purpose, amount + note, category/label chips, datetime.
 * Submit via the keyboard action key or the Add button.
 */
export function EntryScreen({ focusKey = 0, onSaved }: Props) {
  const navigation = useNavigation<NavigationProp<TabParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const { step: tourStep } = useTour()
  const touringAdd = tourStep?.place.tab === 'Add'
  const touringAddRef = useRef(false)
  touringAddRef.current = touringAdd
  const { height: windowH } = useWindowDimensions()
  const heroOffset = Math.min(96, Math.max(40, Math.round(windowH * 0.1)))
  const inputRef = useRef<TextInput>(null)
  const scrollRef = useRef<ScrollView>(null)
  const savingRef = useRef(false)

  const [text, setText] = useState('')
  const [purpose, setPurpose] = useState<TxPurpose>('spend')
  const [allCategories, setAllCategories] = useState<CategoryRecord[]>([])
  const [labelCatalog, setLabelCatalog] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [pickedCategory, setPickedCategory] = useState<string | null>(null)
  const [pickedAccountId, setPickedAccountId] = useState<string | null>(null)
  const [pickedToAccountId, setPickedToAccountId] = useState<string | null>(
    null,
  )
  const [pickedLabels, setPickedLabels] = useState<Set<string>>(
    () => new Set(),
  )
  const [when, setWhen] = useState(() => new Date())
  const [iosPickerOpen, setIosPickerOpen] = useState(false)
  const [picker, setPicker] = useState<'categories' | 'labels' | 'accounts' | 'to' | null>(null)
  const [showLegend, setShowLegend] = useState(false)
  const savedThisSession = useRef(false)

  const reloadCatalogs = useCallback(async () => {
    const [categories, labels, nextAccounts] = await Promise.all([
      loadCategoryRecords(),
      loadLabelRecords(),
      loadAccountRecords(),
    ])
    setAllCategories(categories)
    setLabelCatalog(labels)
    setAccounts(nextAccounts)
  }, [])

  useEffect(() => {
    void reloadCatalogs()
  }, [reloadCatalogs, focusKey])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [settings, n] = await Promise.all([
          loadSettings(),
          countTransactions(),
        ])
        if (!alive || savedThisSession.current) return
        setShowLegend(showEntryLegend(n, settings))
      } catch {
        // Legend stays off if the ledger cannot be read.
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (suppressEntryAutoFocus || touringAddRef.current) return
    const t = setTimeout(() => inputRef.current?.focus(), 300)
    return () => clearTimeout(t)
  }, [focusKey])

  useEffect(() => {
    if (tourStep?.ensure) setPurpose(tourStep.ensure)
  }, [tourStep])

  useEffect(() => {
    if (tourStep?.place.tab !== 'Add') return
    Keyboard.dismiss()
    const anchor = tourStep.anchor
    if (anchor === 'entry-purpose' || anchor === 'entry-amount') {
      scrollRef.current?.scrollTo({ y: 0, animated: true })
    } else if (
      anchor === 'entry-category' ||
      anchor === 'entry-accounts' ||
      anchor === 'entry-labels'
    ) {
      scrollRef.current?.scrollToEnd({ animated: true })
    }
  }, [tourStep])

  const parsed = useMemo(() => parseEntryInput(text), [text])
  const amountPaise = parsed.amountPaise
  const entryCategory = parsed.category ?? pickedCategory
  const entryNote = parsed.noteTokens.join(' ')
  const entryLabels = useMemo(() => [...pickedLabels], [pickedLabels])
  const needsRoute = purpose === 'transfer'
  const entryAccount = useMemo(
    () => accounts.find((a) => a.id === pickedAccountId) ?? null,
    [accounts, pickedAccountId],
  )
  const entryToAccount = useMemo(
    () => accounts.find((a) => a.id === pickedToAccountId) ?? null,
    [accounts, pickedToAccountId],
  )
  const entryAccountCaption = useMemo(
    () =>
      entryAccount
        ? formatTxnAccount(
            {
              name: entryAccount.name,
              institution: entryAccount.institution,
              last4: entryAccount.last4,
              type: entryAccount.type,
              iconKey: entryAccount.icon_key,
            },
            { fallback: 'bank' },
          )
        : null,
    [entryAccount],
  )

  const categoryNames = useMemo(
    () => allCategories.map((c) => c.name),
    [allCategories],
  )
  const emojiByName = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const c of allCategories) map.set(c.name, c.emoji)
    return map
  }, [allCategories])

  const previewParts = useMemo(() => {
    const parts: string[] = []
    if (amountPaise !== null && amountPaise > 0) {
      parts.push(formatPaiseAsInr(amountPaise))
    }
    if (entryNote) parts.push(entryNote)
    if (entryCategory) {
      parts.push(
        formatCategoryLabel(entryCategory, emojiByName.get(entryCategory)),
      )
    }
    if (needsRoute && (entryAccount || entryToAccount)) {
      const from = entryAccount
        ? (entryAccountCaption ?? entryAccount.name)
        : null
      const to = entryToAccount
        ? formatTxnAccount(
            {
              name: entryToAccount.name,
              institution: entryToAccount.institution,
              last4: entryToAccount.last4,
              type: entryToAccount.type,
              iconKey: entryToAccount.icon_key,
            },
            { fallback: 'bank' },
          ) ?? entryToAccount.name
        : null
      if (from && to) parts.push(`${from} → ${to}`)
      else if (from) parts.push(from)
      else if (to) parts.push(to)
    } else if (entryAccount) {
      parts.push(entryAccountCaption ?? entryAccount.name)
    }
    for (const name of entryLabels) parts.push(name)
    return parts
  }, [
    amountPaise,
    entryNote,
    entryCategory,
    entryAccount,
    entryToAccount,
    entryAccountCaption,
    entryLabels,
    emojiByName,
    needsRoute,
  ])
  const showPreview = previewParts.length > 0

  const visibleCategories = useMemo(
    () => filterCategories(categoryNames, text),
    [categoryNames, text],
  )

  const canCreateCategory = useMemo(() => {
    if (text === '' || text.endsWith(' ')) return false
    const trailing = text.match(/(\S+)$/)
    if (!trailing) return false
    const key = parseCategoryToken(trailing[1]!)
    return (
      key !== null && !categoryNames.some((n) => namesMatch(n, key))
    )
  }, [categoryNames, text])

  const createCategoryKey = useMemo(() => {
    if (!canCreateCategory) return ''
    const trailing = text.match(/(\S+)$/)
    return trailing ? (parseCategoryToken(trailing[1]!) ?? '') : ''
  }, [canCreateCategory, text])

  const chipItems = useMemo(() => {
    const items: ChipItem[] = []
    if (canCreateCategory) {
      items.push({
        key: `new:${createCategoryKey}`,
        name: createCategoryKey,
        isNew: true,
      })
    }
    for (const name of visibleCategories) {
      items.push({ key: name, name, emoji: emojiByName.get(name) })
    }
    return items
  }, [canCreateCategory, createCategoryKey, emojiByName, visibleCategories])

  function applyChip(name: string) {
    const key = normalizeName(name)
    if (!key) return
    const already =
      entryCategory !== null && namesMatch(entryCategory, key)
    const kept = stripCategoryTokens(text)
    setText(kept === '' ? '' : `${kept} `)
    setPickedCategory(already ? null : key)
    inputRef.current?.focus()
  }

  function pickAccount(id: string) {
    setPickedAccountId((prev) => (prev === id ? null : id))
    setPickedToAccountId((prev) => (prev === id ? null : prev))
    inputRef.current?.focus()
  }

  function pickToAccount(id: string) {
    setPickedToAccountId((prev) => (prev === id ? null : id))
    setPickedAccountId((prev) => (prev === id ? null : prev))
    inputRef.current?.focus()
  }

  function toggleLabel(name: string) {
    setPickedLabels((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
    inputRef.current?.focus()
  }

  function pickPurpose(next: TxPurpose) {
    setPurpose(next)
    if (next !== 'transfer') setPickedToAccountId(null)
    inputRef.current?.focus()
  }

  async function save() {
    if (savingRef.current) return
    if (amountPaise === null || amountPaise <= 0) {
      Alert.alert('Amount', 'Include a positive amount, e.g. 500 coffee')
      return
    }

    const sides = applyAccountSides(
      accountSideFrom(entryAccount),
      accountSideFrom(entryToAccount),
    )
    const category = entryCategory ?? ''
    const categoryId = category
      ? (allCategories.find((item) => namesMatch(item.name, category))?.id ?? null)
      : null
    const labelIds = entryLabels.flatMap((name) => {
      const id = labelCatalog.find((item) => namesMatch(item.name, name))?.id
      return id ? [id] : []
    })
    const row: ManualTransaction = {
      id: newId(),
      amountPaise,
      direction: directionForPurpose(purpose),
      kind: kindForPurpose(purpose),
      note: parsed.noteTokens.join(' '),
      category,
      categoryId,
      categoryEmoji: category
        ? (emojiByName.get(category) ?? null)
        : null,
      labels: entryLabels,
      labelIds,
      ...sides,
      ignored: false,
      smsTexts: [],
      createdAt: when.toISOString(),
    }

    savingRef.current = true
    try {
      const [before, settings] = await Promise.all([
        countTransactions(),
        loadSettings(),
      ])
      const isFirst = before === 0 && !settings.hasSavedTransaction
      if (isFirst) savedThisSession.current = true
      await insertTransaction(row)
      if (category) {
        setAllCategories(await loadCategoryRecords())
      }
      setText('')
      setPickedCategory(null)
      setPickedAccountId(null)
      setPickedToAccountId(null)
      setPickedLabels(new Set())
      setWhen(new Date())
      suppressEntryAutoFocus = true
      inputRef.current?.blur()
      Keyboard.dismiss()
      if (isFirst) {
        setShowLegend(false)
        try {
          await updateSettings({
            startSheetSeen: true,
            hasSavedTransaction: true,
            activityHintPending: true,
            exploreTutorialOffered: true,
          })
        } catch {
          // The row is saved. Still show it on Activity if the flag write fails.
        }
        navigation.navigate('Activity', { screen: 'ActivityHome' })
      }
      onSaved?.()
    } finally {
      savingRef.current = false
    }
  }

  function openAndroidDateTime() {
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
            inputRef.current?.focus()
          },
          onDismiss: () => {
            inputRef.current?.focus()
          },
        })
      },
      onDismiss: () => {
        inputRef.current?.focus()
      },
    })
  }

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

  useEffect(() => {
    if (!iosPickerOpen) return
    const t = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true })
    }, 80)
    return () => clearTimeout(t)
  }, [iosPickerOpen])

  const categoryQuick = quickChips(
    chipItems,
    (item) => !item.isNew && entryCategory !== null && namesMatch(entryCategory, item.name),
  )
  const categorySection =
    chipItems.length > 0 ? (
      <TourAnchor id="entry-category">
      <View style={styles.chipGroup}>
        <Text style={styles.groupLabel}>Category</Text>
        <View style={styles.chipCloud}>
          {categoryQuick.shown.map((item) => {
            const on =
              !item.isNew &&
              entryCategory !== null &&
              namesMatch(entryCategory, item.name)
            return (
              <Pressable
                key={item.key}
                onPress={() => applyChip(item.name)}
                style={[
                  styles.chip,
                  on && styles.chipOn,
                  item.isNew && styles.chipNew,
                ]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {item.isNew
                    ? `${item.name} (new)`
                    : formatCategoryLabel(item.name, item.emoji)}
                </Text>
              </Pressable>
            )
          })}
          {categoryQuick.more ? (
            <Pressable
              onPress={() => setPicker('categories')}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel="All categories"
            >
              <Text style={styles.chipText}>···</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      </TourAnchor>
    ) : null

  const showLabelTour =
    tourStep?.anchor === 'entry-labels' && labelCatalog.length === 0
  const labelQuick = quickChips(labelCatalog, (item) => pickedLabels.has(item.name))
  const labelsSection =
    labelCatalog.length > 0 ? (
      <TourAnchor id="entry-labels">
      <View style={styles.chipGroup}>
        <Text style={styles.groupLabel}>Labels</Text>
        <View style={styles.chipCloud}>
          {labelQuick.shown.map((item) => {
            const on = pickedLabels.has(item.name)
            return (
              <Pressable
                key={item.id}
                onPress={() => toggleLabel(item.name)}
                style={[styles.chip, on && styles.chipOn]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={item.name}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {item.name}
                </Text>
              </Pressable>
            )
          })}
          {labelQuick.more ? (
            <Pressable
              onPress={() => setPicker('labels')}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel="All labels"
            >
              <Text style={styles.chipText}>···</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      </TourAnchor>
    ) : showLabelTour ? (
      <TourAnchor id="entry-labels">
        <View style={styles.chipGroup}>
          <Text style={styles.groupLabel}>Labels</Text>
          <Text style={styles.legendHint}>
            None yet. Create one, then it shows up here.
          </Text>
        </View>
      </TourAnchor>
    ) : null

  const accountsSection =
    accounts.length > 0 ? (
      <TourAnchor id="entry-accounts">
        {needsRoute ? (
          <>
            <AccountChipGroup
              label="From"
              accounts={accounts}
              selectedId={pickedAccountId}
              onPick={pickAccount}
              onMore={() => setPicker('accounts')}
            />
            <AccountChipGroup
              label="To"
              accounts={accounts}
              selectedId={pickedToAccountId}
              onPick={pickToAccount}
              onMore={() => setPicker('to')}
            />
          </>
        ) : (
          <AccountChipGroup
            label="Accounts"
            accounts={accounts}
            selectedId={pickedAccountId}
            onPick={pickAccount}
            onMore={() => setPicker('accounts')}
          />
        )}
      </TourAnchor>
    ) : null

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={[
          styles.screenContent,
          iosPickerOpen && styles.screenContentPicker,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.formCluster, { paddingTop: heroOffset }]}>
          <TourAnchor id="entry-purpose">
          <View style={styles.typeBar}>
            <View style={styles.purposeRow} accessibilityRole="tablist">
              {TX_PURPOSES.map((value) => {
                const on = purpose === value
                return (
                  <Pressable
                    key={value}
                    onPress={() => pickPurpose(value)}
                    style={[
                      styles.purposeBtn,
                      on &&
                        (value === 'spend'
                          ? styles.segmentOnExpense
                          : value === 'income'
                            ? styles.segmentOnIncome
                            : styles.segmentOnTransfer),
                    ]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={purposeLabel(value)}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        on &&
                          (value === 'spend'
                            ? styles.segmentTextExpense
                            : value === 'income'
                              ? styles.segmentTextIncome
                              : styles.segmentTextTransfer),
                      ]}
                    >
                      {purposeLabel(value)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
          </TourAnchor>

          <TourAnchor id="entry-amount">
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder="500 coffee"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            keyboardType="default"
            autoFocus={!suppressEntryAutoFocus && !touringAdd}
            showSoftInputOnFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="go"
            enablesReturnKeyAutomatically
            blurOnSubmit={false}
            onSubmitEditing={() => void save()}
          />
          </TourAnchor>

          {showPreview ? (
            <View
              style={styles.previewSlot}
              accessibilityLiveRegion="polite"
              accessibilityLabel={previewParts.join(', ')}
            >
              <View style={styles.previewRow}>
                {previewParts.map((part, i) => (
                  <Text
                    key={`${i}:${part}`}
                    style={styles.preview}
                    numberOfLines={1}
                  >
                    {part}
                  </Text>
                ))}
              </View>
            </View>
          ) : showLegend && text.trim() === '' ? (
            <View
              style={styles.legendBlock}
              accessibilityLabel="Example: 500 coffee .food"
            >
              <View style={styles.previewRow}>
                <Text style={styles.legendPart}>500</Text>
                <Text style={styles.legendPart}>coffee</Text>
                <Text style={styles.legendPart}>.food</Text>
              </View>
              <Text style={styles.legendHint}>
                Type an amount. Add a note. Tap a category, or type .food.
              </Text>
            </View>
          ) : null}

          {needsRoute ? (
            <>
              {accountsSection}
              {categorySection}
              {labelsSection}
            </>
          ) : (
            <>
              {categorySection}
              {labelsSection}
              {accountsSection}
            </>
          )}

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
                onPress={() => {
                  setIosPickerOpen(false)
                  inputRef.current?.focus()
                }}
                style={styles.dateDone}
              >
                <Text style={styles.dateDoneText}>Done</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.spacerBottom} />
      </ScrollView>
      <TourAnchor id="entry-save">
      <View style={styles.addBar}>
        <Pressable
          onPress={() => void save()}
          style={({ pressed }) => [
            styles.addBtn,
            purpose === 'spend'
              ? styles.addBtnExpense
              : purpose === 'income'
                ? styles.addBtnIncome
                : styles.addBtnTransfer,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={addLabelForPurpose(purpose)}
        >
          <Text
            style={[
              styles.addBtnText,
              purpose === 'spend'
                ? styles.addBtnTextExpense
                : purpose === 'income'
                  ? styles.addBtnTextIncome
                  : styles.addBtnTextTransfer,
            ]}
          >
            {addLabelForPurpose(purpose)}
          </Text>
        </Pressable>
      </View>
      </TourAnchor>
      <EditorChipSheet
        visible={picker !== null}
        title={
          picker === 'categories'
            ? 'Category'
            : picker === 'labels'
              ? 'Labels'
              : picker === 'to'
                ? 'To account'
                : 'Account'
        }
        onClose={() => setPicker(null)}
      >
        {picker === 'categories' ? (
          <View style={styles.chipCloud}>
            {chipItems.map((item) => {
              const on =
                !item.isNew &&
                entryCategory !== null &&
                namesMatch(entryCategory, item.name)
              return (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    applyChip(item.name)
                    setPicker(null)
                  }}
                  style={[
                    styles.chip,
                    on && styles.chipOn,
                    item.isNew && styles.chipNew,
                  ]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {item.isNew
                      ? `${item.name} (new)`
                      : formatCategoryLabel(item.name, item.emoji)}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        ) : picker === 'labels' ? (
          <View style={styles.chipCloud}>
            {labelCatalog.map((item) => {
              const on = pickedLabels.has(item.name)
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleLabel(item.name)}
                  style={[styles.chip, on && styles.chipOn]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={item.name}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {item.name}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        ) : picker === 'accounts' || picker === 'to' ? (
          <View style={styles.chipCloud}>
            {accounts.map((item) => (
              <AccountChip
                key={item.id}
                item={item}
                selected={(picker === 'to' ? pickedToAccountId : pickedAccountId) === item.id}
                onPress={() => {
                  if (picker === 'to') pickToAccount(item.id)
                  else pickAccount(item.id)
                  setPicker(null)
                }}
              />
            ))}
          </View>
        ) : null}
      </EditorChipSheet>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
  screenContent: {
    flexGrow: 1,
  },
  screenContentPicker: {
    paddingBottom: space.xl,
  },
  typeBar: {
    alignItems: 'center',
    gap: space.sm,
  },
  purposeRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    backgroundColor: colors.segmentTrack,
    borderRadius: radius.pill,
    padding: 3,
    gap: 3,
  },
  purposeBtn: {
    flex: 1,
    minHeight: touchMin,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOnExpense: {
    backgroundColor: colors.debitMuted,
  },
  segmentOnIncome: {
    backgroundColor: colors.creditMuted,
  },
  segmentOnTransfer: {
    backgroundColor: colors.segmentFill,
  },
  segmentText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  segmentTextExpense: {
    color: colors.onDebitMuted,
  },
  segmentTextIncome: {
    color: colors.onCreditMuted,
  },
  segmentTextTransfer: {
    color: colors.text,
  },
  spacerBottom: {
    flex: 1,
    minHeight: space.md,
  },
  formCluster: {
    width: '100%',
    gap: space.md,
  },
  input: {
    width: '100%',
    fontSize: 40,
    fontWeight: '600',
    color: colors.text,
    letterSpacing: -0.5,
    textAlign: 'left',
    paddingVertical: space.sm,
    paddingHorizontal: 0,
  },
  previewSlot: {
    minHeight: 18,
    justifyContent: 'center',
    marginTop: -space.sm,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xl,
  },
  preview: {
    flexShrink: 1,
    fontSize: font.small,
    color: colors.primary,
    fontWeight: '600',
    lineHeight: 18,
  },
  legendBlock: {
    gap: space.xs,
    marginTop: -space.sm,
  },
  legendPart: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
    lineHeight: 18,
  },
  legendHint: {
    fontSize: font.caption,
    lineHeight: 16,
    color: colors.textMuted,
  },
  chipGroup: {
    gap: space.xs,
  },
  groupLabel: {
    fontSize: font.small,
    fontWeight: '500',
    color: colors.textMuted,
  },
  chipCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignContent: 'flex-start',
    gap: space.sm,
    width: '100%',
  },
  chip: {
    height: CHIP_ROW_HEIGHT - 4,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipAccount: {
    flexDirection: 'row',
    gap: space.sm,
  },
  chipOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  chipNew: {
    borderStyle: 'dashed',
  },
  chipText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipTextOn: {
    color: colors.primary,
  },
  dateBtn: {
    alignSelf: 'center',
    minHeight: touchMin,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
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
  addBar: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  addBtn: {
    minHeight: touchMin + 8,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnExpense: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  addBtnIncome: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  addBtnTransfer: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  addBtnText: {
    fontSize: font.body,
    fontWeight: '700',
  },
  addBtnTextExpense: {
    color: colors.background,
  },
  addBtnTextIncome: {
    color: colors.background,
  },
  addBtnTextTransfer: {
    color: colors.background,
  },
  pressed: {
    opacity: 0.88,
  },
})
}
