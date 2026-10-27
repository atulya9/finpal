import { useCallback, useEffect, useRef, useState } from 'react'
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
import { CommonActions, useNavigation, usePreventRemove, useRoute } from '@react-navigation/native'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from '../components/AccountIcon'
import { EditorChipSheet } from '../components/EditorChipSheet'
import {
  formatCategoryLabel,
  formatPaiseAsInr,
  formatPaiseForInput,
  formatTxnAccount,
  formatWhen,
} from '../format'
import {
  deleteTransaction,
  loadAccountRecords,
  loadCategoryRecords,
  loadLabelRecords,
  loadMerchantPreferenceStatus,
  loadTransactionById,
  loadTransactionEditSnapshot,
  restoreTransactionEditSnapshot,
  undoMerchantPreference,
  updateTransaction,
  type AccountRecord,
  type CategoryRecord,
  type LabelRecord,
  type MerchantPreferenceStatus,
  type TransactionEditSnapshot,
} from '../storage'
import { differsFromPreference, pastCountText } from '../merchantPreferenceDiff'
import { createAutosaver, type Autosaver, type AutosaveState } from '../editorAutosave'
import {
  groupEditorAmount,
  buildEditedTransaction,
  hasEditorChanges,
  parseEditorAmount,
  type EditorDraft,
} from '../transactionEditor'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { BackButton, Button, Chip, IconButton, SegmentedControl } from '../ui'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { useToast } from '../ToastContext'
import type { ManualTransaction, TxPurpose } from '../types'
import {
  TX_PURPOSES,
  classificationForPurpose,
  directionForPurpose,
  purposeLabel,
  purposeOf,
} from '../txnKind'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  transaction: ManualTransaction
  onBack: () => void
  onChanged: () => void
}

function draftFrom(row: ManualTransaction): EditorDraft {
  return {
    amountText: formatPaiseForInput(row.amountPaise),
    note: row.note,
    category: row.category,
    purpose: purposeOf(row),
    when: new Date(row.createdAt),
    accountId: row.accountId,
    toAccountId: row.counterpartyAccountId,
    labels: [...row.labels],
    ignored: row.ignored,
  }
}

/**
 * React glue for `createAutosaver`: debounce for text edits, header state, savedRow.
 * `getCurrent` gets the last saved row so an invalid amount can fall back to it
 * while other edits still save.
 */
function useEditorAutosave(
  base: ManualTransaction,
  getCurrent: (lastSaved: ManualTransaction) => ManualTransaction | null,
) {
  const current = useRef(getCurrent)
  current.current = getCurrent
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [state, setState] = useState<AutosaveState>({ saving: false, saved: false, error: false })
  const [savedRow, setSavedRow] = useState(base)
  const saver = useRef<Autosaver<ManualTransaction> | null>(null)
  if (!saver.current) {
    saver.current = createAutosaver(base, {
      getCurrent: (lastSaved) => current.current(lastSaved),
      hasChanges: hasEditorChanges,
      save: async (row) => {
        await updateTransaction(row, { pinSelections: true })
      },
      onState: (next) => {
        setState(next)
        if (saver.current) setSavedRow(saver.current.lastSaved)
      },
    })
  }
  const autosaver = saver.current

  const cancelTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])
  useEffect(() => cancelTimer, [cancelTimer])

  const flush = useCallback(() => {
    cancelTimer()
    return autosaver.flush()
  }, [autosaver, cancelTimer])

  function changed(debounce: boolean) {
    autosaver.markDirty()
    cancelTimer()
    if (debounce) timer.current = setTimeout(() => void flush(), 500)
    else void flush()
  }

  async function discard() {
    cancelTimer()
    await autosaver.discard()
  }

  const reset = useCallback(
    (row: ManualTransaction) => {
      autosaver.reset(row)
      setSavedRow(row)
    },
    [autosaver],
  )

  return {
    current: (lastSaved: ManualTransaction) => current.current(lastSaved),
    changed,
    flush,
    discard,
    reset,
    markSaved: autosaver.markSaved,
    setError: autosaver.setError,
    hasSaved: () => autosaver.hasSaved,
    saved: state.saved,
    saving: state.saving,
    error: state.error,
    savedRow,
  }
}

function accountCaption(account: AccountRecord): string {
  return (
    formatTxnAccount({ ...account, iconKey: account.icon_key }, { fallback: 'bank' }) ??
    account.name
  )
}

export function TransactionEditorScreen({ transaction, onBack, onChanged }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const { scheme } = useTheme()
  const navigation = useNavigation()
  const toast = useToast()
  const [base, setBase] = useState(transaction)
  const [draft, setDraft] = useState(() => draftFrom(transaction))
  const draftRef = useRef(draft)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [catalog, setCatalog] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [status, setStatus] = useState<MerchantPreferenceStatus | null>(null)
  const snapshot = useRef<TransactionEditSnapshot | null>(null)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [loadKey, setLoadKey] = useState(0)
  const [editCount, setEditCount] = useState(0)
  const [sheet, setSheet] = useState<'actions' | 'from' | 'to' | 'categories' | 'labels' | null>(
    null,
  )
  const [iosPickerOpen, setIosPickerOpen] = useState(false)
  const [smsOpen, setSmsOpen] = useState(false)
  const [amountFocused, setAmountFocused] = useState(false)
  const [applyToPast, setApplyToPast] = useState(false)
  const [remembered, setRemembered] = useState<{ id: number; pastCount: number | null } | null>(
    null,
  )
  const [appliedThisSession, setAppliedThisSession] = useState(false)
  const [busy, setBusy] = useState(false)
  const operation = useRef<Promise<void> | null>(null)
  const leaving = useRef(false)
  const deleted = useRef(false)
  const scrollRef = useRef<ScrollView>(null)
  const sessionRevisions = useRef<number[]>([])
  const route = useRoute()
  const autosave = useEditorAutosave(base, (lastSaved) => {
    if (!ready) return null
    const draft = draftRef.current
    // An invalid amount is never written; other edits still save with the last valid one.
    const amountText =
      parseEditorAmount(draft.amountText) === null
        ? formatPaiseForInput(lastSaved.amountPaise)
        : draft.amountText
    return buildEditedTransaction(base, {
      ...draft,
      amountText,
      categories,
      accounts,
      labelCatalog: catalog,
    })
  })

  const resetAutosave = autosave.reset
  useEffect(() => {
    let active = true
    setLoadError(false)
    void Promise.all([
      loadTransactionEditSnapshot(transaction.id),
      loadMerchantPreferenceStatus(transaction.id),
      loadCategoryRecords(),
      loadLabelRecords(),
      loadAccountRecords(),
      loadTransactionById(transaction.id),
    ])
      .then(
        ([initialSnapshot, preferenceStatus, nextCategories, nextLabels, nextAccounts, fresh]) => {
          if (!active) return
          if (!initialSnapshot || !fresh) throw new Error('Transaction no longer exists')
          snapshot.current = initialSnapshot
          // The route param is the list row and may be stale; edits are locked until ready.
          const next = draftFrom(fresh)
          draftRef.current = next
          setDraft(next)
          setBase(fresh)
          resetAutosave(fresh)
          setStatus(preferenceStatus)
          setCategories(nextCategories)
          setCatalog(nextLabels)
          setAccounts(nextAccounts)
          setReady(true)
        },
      )
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [transaction.id, loadKey, resetAutosave])

  // Leaving waits for the last write. On native-stack this also turns off the iOS
  // swipe-back gesture for the editor; the back button and Android back still work.
  const [leaveAction, setLeaveAction] = useState<Parameters<typeof navigation.dispatch>[0] | null>(
    null,
  )
  usePreventRemove(leaveAction === null, ({ data }) => {
    if (leaving.current) return
    leaving.current = true
    setBusy(true)
    Keyboard.dismiss()
    void (async () => {
      await operation.current
      const ok = deleted.current || (await autosave.flush())
      if (!ok) {
        leaving.current = false
        setBusy(false)
        Alert.alert("Couldn't save your last change", 'Stay to try again, or leave without it.', [
          { text: 'Stay', style: 'cancel' },
          { text: 'Leave', style: 'destructive', onPress: () => finishLeave(data.action) },
        ])
        return
      }
      finishLeave(data.action)
    })()
  })

  function finishLeave(action: Parameters<typeof navigation.dispatch>[0]) {
    leaving.current = true
    const initial = snapshot.current
    if (!deleted.current && autosave.hasSaved() && initial) {
      const revisions = [...sessionRevisions.current]
      onChanged()
      toast.show({
        message: 'Changes saved',
        actionLabel: 'Undo',
        durationMs: 3000,
        onAction: () => {
          void restoreTransactionEditSnapshot(initial, { preferenceRevisionIds: revisions })
            .then(onChanged)
            .catch(() => {
              toast.show({ message: "Couldn't undo changes." })
            })
        },
      })
    }
    // A notification may have pushed another editor while this one was saving; then the
    // original action (e.g. pop to Activity) would close it too. Remove only this screen.
    setLeaveAction(
      navigation.isFocused() ? action : { ...CommonActions.goBack(), source: route.key },
    )
  }

  // Dispatch after the render that stops preventing removal, so no listener blocks it.
  useEffect(() => {
    if (leaveAction) navigation.dispatch(leaveAction)
  }, [leaveAction, navigation])

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  useEffect(() => {
    if (!iosPickerOpen) return
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80)
    return () => clearTimeout(timer)
  }, [iosPickerOpen])

  function edit(patch: Partial<EditorDraft>, debounce = false) {
    if (!ready || operation.current || leaving.current) return
    if (
      Object.entries(patch).every(
        ([key, value]) => value === draftRef.current[key as keyof EditorDraft],
      )
    )
      return
    const next = { ...draftRef.current, ...patch }
    draftRef.current = next
    setDraft(next)
    setEditCount((count) => count + 1)
    autosave.changed(debounce)
  }

  function switchPurpose(purpose: TxPurpose) {
    const prev = draftRef.current
    const next = classificationForPurpose(
      {
        kind: prev.purpose,
        direction: directionForPurpose(prev.purpose),
        accountId: prev.accountId,
        counterpartyAccountId: prev.toAccountId,
        accountLast4: null,
        counterpartyLast4: null,
      },
      purpose,
    )
    edit({
      purpose,
      accountId: next.accountId,
      toAccountId: purpose === 'transfer' ? next.counterpartyAccountId : null,
    })
  }

  function pickAccount(id: string | null) {
    const prev = draftRef.current
    if (sheet === 'to')
      edit({ toAccountId: id, accountId: id && prev.accountId === id ? null : prev.accountId })
    else
      edit({
        accountId: id,
        toAccountId:
          prev.purpose === 'transfer' && id && prev.toAccountId === id ? null : prev.toAccountId,
      })
    setSheet(null)
  }

  function toggleLabel(name: string) {
    const labels = draftRef.current.labels
    edit({
      labels: labels.includes(name) ? labels.filter((label) => label !== name) : [...labels, name],
    })
  }

  function openSheet(next: NonNullable<typeof sheet>) {
    Keyboard.dismiss()
    setSheet(next)
  }

  function openDateTime() {
    Keyboard.dismiss()
    if (Platform.OS !== 'android') {
      setIosPickerOpen(true)
      return
    }
    const when = draftRef.current.when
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
        edit({ when: withDate })
        DateTimePickerAndroid.open({
          value: withDate,
          mode: 'time',
          display: 'default',
          is24Hour: false,
          onValueChange: (_e, selectedTime) => {
            const next = new Date(withDate)
            next.setHours(selectedTime.getHours(), selectedTime.getMinutes(), 0, 0)
            edit({ when: next })
          },
        })
      },
    })
  }

  function onIosValueChange(_event: DateTimePickerChangeEvent, date: Date) {
    edit({ when: date })
  }

  // Operations freeze the draft, drain the writer, and never race an autosave.
  function runOperation(task: () => Promise<void>) {
    if (operation.current || leaving.current) return
    setBusy(true)
    operation.current = Promise.resolve()
      .then(task)
      .catch(() => autosave.setError(true))
      .finally(() => {
        operation.current = null
        if (!leaving.current) setBusy(false)
      })
    Keyboard.dismiss()
  }

  function flushOnBlur() {
    if (!operation.current && !leaving.current) void autosave.flush()
  }

  function undoChanges() {
    setSheet(null)
    runOperation(async () => {
      await autosave.discard()
      if (!snapshot.current) return
      await restoreTransactionEditSnapshot(snapshot.current, {
        preferenceRevisionIds: sessionRevisions.current,
      })
      sessionRevisions.current = []
      setRemembered(null)
      setAppliedThisSession(false)
      const restored = await loadTransactionById(transaction.id)
      if (!restored) throw new Error('Transaction no longer exists')
      const next = draftFrom(restored)
      draftRef.current = next
      setDraft(next)
      setBase(restored)
      autosave.reset(restored)
      setEditCount(0)
      setStatus(await loadMerchantPreferenceStatus(transaction.id))
      onChanged()
    })
  }

  function confirmDelete() {
    setSheet(null)
    Alert.alert('Delete transaction?', 'It will be permanently deleted. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          runOperation(async () => {
            await autosave.discard()
            await deleteTransaction(transaction.id)
            deleted.current = true
            onChanged()
            onBack()
          }),
      },
    ])
  }

  function remember() {
    runOperation(async () => {
      await autosave.flush()
      const current = buildEditedTransaction(base, {
        ...draftRef.current,
        categories,
        accounts,
        labelCatalog: catalog,
      })
      if (!current) return
      const toPast = applyToPast && (status?.pastCount ?? 0) > 0
      const pastCount = toPast ? (status?.pastCount ?? 0) : null
      const { preferenceRevisionId } = await updateTransaction(current, {
        pinSelections: true,
        rememberMerchant: true,
        applyToPast: toPast,
      })
      autosave.markSaved(current)
      if (preferenceRevisionId !== null) {
        sessionRevisions.current.push(preferenceRevisionId)
        setRemembered({ id: preferenceRevisionId, pastCount })
        setAppliedThisSession(true)
      }
      setStatus(await loadMerchantPreferenceStatus(transaction.id))
      onChanged()
    })
  }

  /** Without a Save button, a correct review row needs an explicit confirm (any write confirms). */
  function confirmReview() {
    runOperation(async () => {
      await autosave.flush()
      const current = autosave.current(autosave.savedRow)
      if (!current) return
      await updateTransaction(current, { pinSelections: true })
      autosave.markSaved(current)
      onChanged()
    })
  }

  function undoRemembered() {
    if (!remembered) return
    runOperation(async () => {
      await autosave.flush()
      // Every Apply this session added a revision; Undo removes them all, newest first.
      for (const id of [...sessionRevisions.current].reverse()) await undoMerchantPreference(id)
      sessionRevisions.current = []
      setRemembered(null)
      setAppliedThisSession(false)
      setStatus(await loadMerchantPreferenceStatus(transaction.id))
      onChanged()
    })
  }

  const { purpose, category, note, labels, ignored, when } = draft
  const invalidAmount = parseEditorAmount(draft.amountText) === null
  // Any successful write confirms the row, so the prompt goes away after the first save.
  const needsReview = ready && base.confirmed === false && !autosave.hasSaved()
  const current = { name: note, category, labels, kind: purpose, ignored }
  // Offer Remember only once this visit changed something it would remember.
  const touched =
    appliedThisSession ||
    differsFromPreference(
      {
        name: base.note,
        category: base.category || null,
        labels: base.labels,
        kind: purposeOf(base),
        ignored: base.ignored,
      },
      current,
    )
  const differs = status && touched && differsFromPreference(status.preference, current)
  const merchantName = base.enrichment?.merchantName ?? base.merchant ?? 'this merchant'
  const quickCategories = categories.slice(0, 5)
  if (category && !quickCategories.some((item) => item.name === category)) {
    const selected = categories.find((item) => item.name === category)
    quickCategories.unshift(
      selected ?? { id: 'selected', name: category, emoji: base.categoryEmoji, kind: 'either' },
    )
  }
  const selectedAccount = accounts.find(
    (account) => account.id === (sheet === 'to' ? draft.toAccountId : draft.accountId),
  )
  const locked = busy || !ready

  function accountChip(side: 'from' | 'to') {
    const id = side === 'to' ? draft.toAccountId : draft.accountId
    const account = accounts.find((item) => item.id === id)
    const label = account ? accountCaption(account) : 'No account'
    const sideName = purpose === 'transfer' ? (side === 'from' ? 'From' : 'To') : 'Account'
    return (
      <Chip
        label={purpose === 'transfer' ? `${side === 'from' ? 'From' : 'To'}: ${label}` : label}
        onPress={() => openSheet(side)}
        accessibilityLabel={`${sideName}: ${label}`}
        leading={
          account ? (
            <AccountIcon
              iconKey={account.icon_key}
              emoji={account.emoji}
              type={account.type}
              name={account.name}
              size={20}
            />
          ) : undefined
        }
        style={styles.accountChip}
      />
    )
  }

  const whenLabel = formatWhen(when.toISOString())
  const dateChip = (
    <Pressable
      onPress={openDateTime}
      style={styles.dateBtn}
      accessibilityRole="button"
      accessibilityLabel={whenLabel}
    >
      <Text style={styles.dateBtnText}>{whenLabel}</Text>
    </Pressable>
  )
  const purposeOptions = TX_PURPOSES.map((value) => ({
    value,
    label: purposeLabel(value),
    tint: value === 'spend' ? colors.debit : value === 'income' ? colors.credit : undefined,
  }))

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label="Activity" onPress={onBack} />
        <View style={styles.titleRow}>
          <Text style={styles.heading} accessibilityRole="header">
            Edit transaction
          </Text>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {autosave.saving || busy ? 'Saving…' : autosave.saved ? '✓ Saved' : ''}
          </Text>
          <IconButton
            icon="ellipsis-horizontal"
            tone="muted"
            size={24}
            accessibilityLabel="More actions"
            onPress={() => openSheet('actions')}
            disabled={locked}
          />
        </View>
      </View>
      {autosave.error ? (
        <Text style={styles.error} accessibilityRole="alert">
          Couldn't save. Retrying when you edit again.
        </Text>
      ) : null}
      {needsReview ? (
        <View style={[styles.rememberBar, styles.reviewBar]}>
          <View style={styles.rememberRow}>
            <Text style={styles.rememberText}>
              Waiting for review. Check the details, then confirm.
            </Text>
            <Button
              variant="text"
              size="sm"
              label="Confirm"
              onPress={confirmReview}
              disabled={locked}
              accessibilityLabel="Confirm transaction"
              style={styles.centered}
            />
          </View>
        </View>
      ) : null}
      {loadError ? (
        <Pressable
          onPress={() => setLoadKey((key) => key + 1)}
          style={styles.retry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading editor"
        >
          <Text style={styles.errorText}>Couldn't load the editor. Tap to retry.</Text>
        </Pressable>
      ) : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={styles.fields}
            pointerEvents={locked ? 'none' : 'auto'}
            accessibilityElementsHidden={locked}
            importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
          >
            <SegmentedControl options={purposeOptions} value={purpose} onChange={switchPurpose} />

            <View style={styles.hero}>
              <View style={[styles.amountRow, invalidAmount && styles.amountInvalid]}>
                <Text style={[styles.amountPrefix, ignored && styles.ignoredAmount]}>₹</Text>
                <TextInput
                  value={amountFocused ? draft.amountText : groupEditorAmount(draft.amountText)}
                  onChangeText={(amountText) => edit({ amountText }, true)}
                  onFocus={() => setAmountFocused(true)}
                  onBlur={() => {
                    setAmountFocused(false)
                    flushOnBlur()
                  }}
                  keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                  autoCorrect={false}
                  editable={!locked}
                  style={[styles.amountInput, ignored && styles.ignoredAmount]}
                  accessibilityRole="none"
                  accessibilityLabel="Amount in rupees"
                />
              </View>
              {invalidAmount ? (
                <Text style={styles.errorText} accessibilityRole="alert">
                  Enter an amount above 0. Last saved:{' '}
                  {formatPaiseAsInr(autosave.savedRow.amountPaise)}
                </Text>
              ) : null}
              <TextInput
                value={note}
                onChangeText={(value) => edit({ note: value }, true)}
                onBlur={flushOnBlur}
                placeholder="Add a note"
                placeholderTextColor={colors.textMuted}
                editable={!locked}
                style={styles.nameInput}
                accessibilityRole="none"
                accessibilityLabel="Name or note"
              />
              {base.enrichment?.fields?.displayMerchant ? (
                <Text style={[styles.hint, styles.centerText]}>
                  {note !== base.note
                    ? 'Your change to this transaction.'
                    : enrichmentCaption(base.enrichment.fields.displayMerchant.source)}
                </Text>
              ) : null}
              {ignored ? <Text style={styles.badge}>Ignored</Text> : null}
            </View>

            <View style={styles.accountDate}>
              <View style={styles.centerRow}>
                {accountChip('from')}
                {purpose === 'transfer' ? (
                  <>
                    <Text style={styles.hint}>→</Text>
                    {accountChip('to')}
                  </>
                ) : (
                  dateChip
                )}
              </View>
              {purpose === 'transfer' ? <View style={styles.centerRow}>{dateChip}</View> : null}
            </View>

            {purpose !== 'transfer' ? (
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>Category</Text>
                  <Button
                    variant="text"
                    size="sm"
                    label="All"
                    onPress={() => openSheet('categories')}
                    accessibilityLabel="All categories"
                    style={styles.centered}
                  />
                </View>
                <View style={styles.chipCloud}>
                  {quickCategories.map((item) => (
                    <Chip
                      key={item.id}
                      label={item.name}
                      selected={category === item.name}
                      accessibilityLabel={formatCategoryLabel(item.name, item.emoji)}
                      leading={
                        item.emoji ? <Text style={styles.emoji}>{item.emoji}</Text> : undefined
                      }
                      onPress={() => edit({ category: item.name })}
                    />
                  ))}
                  <Chip
                    label="···"
                    accessibilityLabel="All categories"
                    onPress={() => openSheet('categories')}
                  />
                </View>
                {base.enrichment?.fields?.category ? (
                  <Text style={styles.hint}>
                    {category !== base.category
                      ? 'Your change to this transaction.'
                      : base.enrichment.fields.category.confidence === 'unknown'
                        ? base.enrichment.fields.category.source === 'catalogue'
                          ? base.enrichment.fields.category.reason
                          : 'Choose a category when the payee alone does not identify the purchase.'
                        : enrichmentCaption(base.enrichment.fields.category.source)}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Labels</Text>
              <View style={styles.chipCloud}>
                {labels.map((name) => (
                  <Chip
                    key={name}
                    label={name}
                    multiple
                    selected
                    onPress={() => toggleLabel(name)}
                  />
                ))}
                <Chip label="+ Add" onPress={() => openSheet('labels')} />
              </View>
            </View>

            <View style={styles.ignoreRow}>
              <View style={styles.flex}>
                <Text style={styles.label}>Ignore</Text>
                <Text style={styles.hint}>Leave out of totals</Text>
              </View>
              <Switch
                value={ignored}
                onValueChange={(value) => edit({ ignored: value })}
                style={styles.switch}
                trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                thumbColor={ignored ? colors.onPrimary : colors.knob}
                accessibilityRole="switch"
                accessibilityLabel="Ignore, leave out of totals"
                accessibilityState={{ checked: ignored }}
              />
            </View>

            {base.smsTexts.length ? (
              <View style={styles.field}>
                <Pressable
                  onPress={() => setSmsOpen((open) => !open)}
                  style={styles.labelRow}
                  accessibilityRole="button"
                  accessibilityLabel="Original SMS"
                  accessibilityState={{ expanded: smsOpen }}
                >
                  <Text style={styles.label}>
                    Original SMS{base.smsTexts.length > 1 ? ` (${base.smsTexts.length})` : ''}
                  </Text>
                  <Ionicons
                    name={smsOpen ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.textMuted}
                  />
                </Pressable>
                {smsOpen
                  ? base.smsTexts.map((leg, index) => (
                      <View key={`${leg.sender}-${index}`} style={styles.field}>
                        {leg.sender ? (
                          <Text selectable style={styles.label}>
                            {leg.sender}
                          </Text>
                        ) : null}
                        <Text selectable style={styles.smsBody}>
                          {leg.body}
                        </Text>
                      </View>
                    ))
                  : null}
              </View>
            ) : null}

            {Platform.OS === 'ios' && iosPickerOpen ? (
              <View
                style={styles.iosPickerWrap}
                onLayout={() => scrollRef.current?.scrollToEnd({ animated: true })}
              >
                <DateTimePicker
                  value={when}
                  mode="datetime"
                  display="spinner"
                  themeVariant={scheme}
                  accentColor={colors.primary}
                  onValueChange={onIosValueChange}
                  accessibilityRole="adjustable"
                  accessibilityLabel="Transaction date and time"
                />
                <Button
                  variant="text"
                  size="sm"
                  label="Done"
                  onPress={() => setIosPickerOpen(false)}
                  accessibilityLabel="Done choosing date and time"
                  style={styles.centered}
                />
              </View>
            ) : null}
          </View>
        </ScrollView>

        {status && (differs || remembered) ? (
          <View style={styles.rememberBar}>
            <View style={styles.rememberRow}>
              <Text style={[styles.rememberText, styles.accentText]}>
                {differs
                  ? `${appliedThisSession ? 'Update remembered' : 'Remember'} for ${merchantName}`
                  : `✓ Remembered for ${merchantName}`}
              </Text>
              <Button
                variant="text"
                size="sm"
                label={differs ? 'Apply' : 'Undo'}
                onPress={differs ? remember : undoRemembered}
                disabled={locked || (!!differs && invalidAmount)}
                style={styles.centered}
                accessibilityLabel={
                  differs
                    ? `Apply remembered selections for ${merchantName}`
                    : `Undo remembered selections for ${merchantName}`
                }
              />
            </View>
            {differs ? (
              <Text style={styles.hint}>Saves name, type, category, labels, ignore</Text>
            ) : null}
            {differs && status.pastCount > 0 ? (
              <Pressable
                onPress={() => setApplyToPast((value) => !value)}
                disabled={locked}
                style={styles.checkboxRow}
                accessibilityRole="checkbox"
                accessibilityLabel={`Also update ${pastCountText(status.pastCount)}`}
                accessibilityState={{ checked: applyToPast, disabled: locked }}
              >
                <Ionicons
                  name={applyToPast ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={colors.primary}
                />
                <Text style={[styles.hint, styles.flex]}>
                  Also update {pastCountText(status.pastCount)}
                </Text>
              </Pressable>
            ) : null}
            {!differs && remembered && remembered.pastCount !== null ? (
              <Text style={styles.hint}>{pastCountText(remembered.pastCount)} updated</Text>
            ) : null}
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <EditorChipSheet
        visible={sheet !== null}
        title={
          sheet === 'actions'
            ? 'More actions'
            : sheet === 'categories'
              ? 'Category'
              : sheet === 'labels'
                ? 'Labels'
                : sheet === 'to'
                  ? 'To account'
                  : purpose === 'transfer'
                    ? 'From account'
                    : 'Account'
        }
        onClose={() => setSheet(null)}
      >
        {sheet === 'actions' ? (
          <>
            <Pressable
              onPress={undoChanges}
              disabled={editCount === 0 && !autosave.saved}
              style={styles.menuItem}
              accessibilityRole="button"
              accessibilityLabel="Undo changes"
              accessibilityState={{ disabled: editCount === 0 && !autosave.saved }}
            >
              <Text style={[styles.label, editCount === 0 && !autosave.saved && styles.muted]}>
                Undo changes
              </Text>
            </Pressable>
            <Pressable
              onPress={confirmDelete}
              style={styles.menuItem}
              accessibilityRole="button"
              accessibilityLabel="Delete transaction"
            >
              <Text style={styles.errorText}>Delete</Text>
            </Pressable>
          </>
        ) : sheet === 'from' || sheet === 'to' ? (
          <>
            <Pressable
              onPress={() => pickAccount(null)}
              style={styles.menuItem}
              accessibilityRole="radio"
              accessibilityLabel="None"
              accessibilityState={{ selected: !selectedAccount }}
            >
              <Ionicons
                name={!selectedAccount ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={colors.primary}
              />
              <Text style={styles.label}>None</Text>
            </Pressable>
            {accounts.map((account) => (
              <Pressable
                key={account.id}
                onPress={() => pickAccount(account.id)}
                style={styles.menuItem}
                accessibilityRole="radio"
                accessibilityLabel={account.name}
                accessibilityState={{ selected: selectedAccount?.id === account.id }}
              >
                <AccountIcon
                  iconKey={account.icon_key}
                  emoji={account.emoji}
                  type={account.type}
                  name={account.name}
                  size={24}
                />
                <Text style={[styles.label, styles.flex]}>{accountCaption(account)}</Text>
                <Ionicons
                  name={selectedAccount?.id === account.id ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={colors.primary}
                />
              </Pressable>
            ))}
            {accounts.length === 0 ? (
              <Text style={styles.hint}>No accounts yet. Create them in Customize.</Text>
            ) : null}
          </>
        ) : sheet === 'categories' ? (
          <View style={styles.chipCloud}>
            <Chip
              label="Uncategorised"
              selected={!category}
              onPress={() => {
                edit({ category: '' })
                setSheet(null)
              }}
            />
            {categories.map((item) => (
              <Chip
                key={item.id}
                label={item.name}
                selected={category === item.name}
                accessibilityLabel={formatCategoryLabel(item.name, item.emoji)}
                leading={item.emoji ? <Text style={styles.emoji}>{item.emoji}</Text> : undefined}
                onPress={() => {
                  edit({ category: item.name })
                  setSheet(null)
                }}
              />
            ))}
          </View>
        ) : sheet === 'labels' ? (
          catalog.length ? (
            <View style={styles.chipCloud}>
              {catalog.map((item) => (
                <Chip
                  key={item.id}
                  label={item.name}
                  multiple
                  selected={labels.includes(item.name)}
                  onPress={() => toggleLabel(item.name)}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.hint}>No labels yet. Create them in Customize.</Text>
          )
        ) : null}
      </EditorChipSheet>
    </SafeAreaView>
  )
}

function enrichmentCaption(source: string): string {
  if (source === 'catalogue') return 'Recognised by Finpal.'
  if (source === 'remembered') return 'From your saved merchant preference.'
  if (source === 'rule') return 'From your rule.'
  if (source === 'edit') return 'Your correction to this transaction.'
  return 'From the bank text.'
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
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text, flexShrink: 1 },
    status: { flex: 1, textAlign: 'right', fontSize: font.small, color: colors.textMuted },
    error: {
      color: colors.danger,
      fontSize: font.small,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
    },
    errorText: { color: colors.danger, fontSize: font.small },
    retry: { minHeight: touchMin, justifyContent: 'center', paddingHorizontal: space.lg },
    scroll: { padding: space.lg, paddingBottom: space.xl },
    fields: { gap: space.lg },
    field: { gap: space.sm },
    hero: { alignItems: 'center', gap: space.xs },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      maxWidth: '100%',
    },
    amountInvalid: { borderBottomColor: colors.danger },
    amountPrefix: { fontSize: font.display, color: colors.textMuted, paddingRight: space.xs },
    amountInput: {
      flexShrink: 1,
      minWidth: touchMin,
      minHeight: touchMin,
      fontSize: font.hero,
      fontWeight: '600',
      letterSpacing: -0.5,
      color: colors.text,
      textAlign: 'center',
      paddingVertical: space.sm,
    },
    ignoredAmount: { color: colors.textMuted, textDecorationLine: 'line-through' },
    nameInput: {
      width: '100%',
      minHeight: touchMin,
      fontSize: font.title,
      color: colors.text,
      textAlign: 'center',
      paddingVertical: space.xs,
    },
    badge: {
      color: colors.textMuted,
      backgroundColor: colors.surfaceMuted,
      fontSize: font.caption,
      paddingHorizontal: space.sm,
      paddingVertical: space.xs,
      borderRadius: radius.sm,
    },
    accountDate: { gap: space.sm },
    centerRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: space.sm,
    },
    centerText: { textAlign: 'center' },
    accountChip: { flexShrink: 1, maxWidth: '100%' },
    labelRow: {
      minHeight: touchMin,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: space.sm,
    },
    label: { fontSize: font.body, fontWeight: '600', color: colors.text },
    accentText: { fontSize: font.body, fontWeight: '600', color: colors.primary },
    muted: { color: colors.textMuted, opacity: 0.5 }, // design-exempt: quieter than opacity.disabled
    hint: { fontSize: font.small, color: colors.textMuted, lineHeight: font.label },
    chipCloud: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    emoji: { fontSize: font.small },
    centered: { alignSelf: 'center' },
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
    dateBtnText: { fontSize: font.body, color: colors.text, fontWeight: '500', flexShrink: 1 },
    ignoreRow: { minHeight: touchMin, flexDirection: 'row', alignItems: 'center', gap: space.sm },
    switch: { minWidth: touchMin, minHeight: touchMin },
    smsBody: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: font.small,
      lineHeight: 20,
      color: colors.text,
      backgroundColor: colors.surface,
    }, // design-exempt: SMS body rhythm
    iosPickerWrap: { alignItems: 'center' },
    rememberBar: {
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.primaryMuted,
    },
    reviewBar: {
      borderTopWidth: 0,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rememberRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    rememberText: { flex: 1, fontSize: font.small },
    checkboxRow: { minHeight: touchMin, flexDirection: 'row', alignItems: 'center', gap: space.sm },
    menuItem: {
      minHeight: touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      paddingVertical: space.sm,
    },
  })
}
