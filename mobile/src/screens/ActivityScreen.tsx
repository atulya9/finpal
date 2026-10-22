import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  useFocusEffect,
  useNavigation,
  type NavigationProp,
} from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { AccountIcon } from '../components/AccountIcon'
import { StepChevron } from '../components/StepChevron'
import { TourAnchor } from '../components/TourAnchor'
import { ActivityBudgets } from '../components/ActivityBudgets'
import { ActivityFilterSheet } from '../components/ActivityFilterSheet'
import {
  ACTIVITY_SEARCH_INSET,
  ActivitySearchBar,
} from '../components/ActivitySearchBar'
import {
  activeFilterCount,
  activeMonthCursor,
  defaultFilters,
  filterRange,
  isCurrentMonthCursor,
  isCurrentMonthView,
  rangeCaption,
  shiftMonthCursor,
  transactionMatchesFilters,
  pruneMissingIds,
  withCurrentMonth,
  type ActivityFilters,
} from '../activityFilters'
import { transactionMatchesSearch } from '../activitySearch'
import { animateLayout } from '../layoutAnim'
import {
  subscribeNotificationDestination,
  takeNotificationDestination,
} from '../notifications/destination'
import { filtersCoveringWindow } from '../notifications/schedule'
import type { ActivityStackParamList, TabParamList } from '../navigation'
import { showActivityHint, showExploreTutorial } from '../onboarding'
import {
  formatAccountRoute,
  formatPaiseAsInr,
  formatPaiseCompact,
  formatTxnAccount,
  formatWhenRelative,
} from '../format'
import {
  deleteTransactions,
  setTransactionsIgnored,
  loadAccountRecords,
  loadAllBudgetProgress,
  loadCategoryRecords,
  loadLabelRecords,
  loadSettings,
  loadTransactionById,
  loadTransactions,
  updateSettings,
  type AccountRecord,
  type AppSettings,
  type BudgetProgress,
  type BudgetRecord,
  type CategoryRecord,
  type LabelRecord,
} from '../storage'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import type { ManualTransaction } from '../types'
import {
  countsAsIncome,
  countsAsSpend,
  countsAsTransfer,
  purposeOf,
} from '../txnKind'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  /** Bump when a new txn is saved so the list reloads. */
  refreshKey?: number
  /** Bump to leave a past month and show the current month. */
  resetKey?: number
  /** `YYYY-MM` asked for by History. Applied once, then cleared. */
  month?: string
}

function activityTitle(item: ManualTransaction): string {
  const note = item.note.trim()
  if (note) return note
  if (item.confirmed === false) return 'Review'
  if (item.category) return item.category
  const purpose = purposeOf(item)
  if (purpose === 'transfer') return 'Transfer'
  return purpose === 'income' ? 'Income' : 'Spend'
}

function activityMark(
  item: ManualTransaction,
):
  | { kind: 'emoji'; value: string }
  | { kind: 'tagged' }
  | { kind: 'transfer' }
  | { kind: 'uncategorised' } {
  if (item.categoryEmoji) return { kind: 'emoji', value: item.categoryEmoji }
  const purpose = purposeOf(item)
  if (purpose === 'transfer') return { kind: 'transfer' }
  if (item.category) return { kind: 'tagged' }
  return { kind: 'uncategorised' }
}

/** Whole rupees when there are no paise, so the net stays on one line. */
function formatActivityNet(paise: number): string {
  const text = formatPaiseAsInr(Math.abs(paise))
  const shown = text.endsWith('.00') ? text.slice(0, -3) : text
  return paise < 0 ? `−${shown}` : shown
}

function amountPrefix(item: ManualTransaction): string {
  const purpose = purposeOf(item)
  if (purpose === 'transfer') return ''
  return item.direction === 'debit' ? '−' : '+'
}

export function ActivityScreen({ refreshKey = 0, resetKey = 0, month }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<ActivityStackParamList>>()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [rows, setRows] = useState<ManualTransaction[] | null>(null)
  const [budgetActive, setBudgetActive] = useState<BudgetProgress[]>([])
  const [budgetInactive, setBudgetInactive] = useState<BudgetRecord[]>([])
  const [budgetsExpanded, setBudgetsExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<ActivityFilters>(() =>
    defaultFilters(),
  )
  const [filterOpen, setFilterOpen] = useState(false)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [labels, setLabels] = useState<LabelRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [hints, setHints] = useState<AppSettings | null>(null)
  const [reviewOnly, setReviewOnly] = useState(false)
  const monthSwipe = useRef({
    enabled: false,
    shift: (_delta: number) => {},
  })
  const monthPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (event, gesture) => {
        if (!monthSwipe.current.enabled) return false
        // Leave the screen-edge back swipe alone.
        if (event.nativeEvent.pageX < 32) return false
        return Math.abs(gesture.dx) > 28 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.8
      },
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx <= -64) monthSwipe.current.shift(1)
        else if (gesture.dx >= 64) monthSwipe.current.shift(-1)
      },
    }),
  ).current

  useEffect(() => {
    if (!month) return
    setFilters((prev) => ({
      ...prev,
      monthCursor: month,
      filter: { ...prev.filter, date: { preset: 'month' } },
    }))
    setReviewOnly(false)
    navigation.setParams({ month: undefined })
  }, [month, navigation])

  useEffect(() => {
    function apply() {
      const destination = takeNotificationDestination()
      if (!destination) return
      if (destination.kind === 'range') {
        const next = filtersCoveringWindow(destination.from, destination.to)
        if (!next) return
        setReviewOnly(false)
        setSelecting(false)
        setSelected(new Set())
        setFilterOpen(false)
        setFilters(next)
        return
      }
      void loadTransactionById(destination.id).then((row) => {
        if (row) navigation.navigate('TransactionEditor', { transaction: row })
      })
    }
    apply()
    return subscribeNotificationDestination(apply)
  }, [navigation])

  const [appliedReset, setAppliedReset] = useState(resetKey)
  if (appliedReset !== resetKey) {
    setAppliedReset(resetKey)
    if (!isCurrentMonthView(filters)) {
      setFilterOpen(false)
      setReviewOnly(false)
      setSelecting(false)
      setSelected(new Set())
      setFilters(withCurrentMonth(filters))
    }
  }

  const range = useMemo(() => filterRange(filters), [filters])
  const rangeFrom = range.from.getTime()
  const rangeTo = range.to.getTime()
  const datePreset = filters.filter.date?.preset
  const budgetMonthFrom =
    (datePreset === 'month' && !isCurrentMonthView(filters)) || datePreset === 'lastMonth'
      ? rangeFrom
      : null

  const reload = useCallback(async (isActive: () => boolean) => {
    const [txns, budgets, nextCategories, nextLabels, nextAccounts, settings] =
      await Promise.all([
        loadTransactions({
          from: new Date(rangeFrom),
          to: new Date(rangeTo),
        }),
        loadAllBudgetProgress(undefined, budgetMonthFrom === null ? undefined : new Date(budgetMonthFrom)),
        loadCategoryRecords(),
        loadLabelRecords(),
        loadAccountRecords(),
        loadSettings(),
      ])
    if (!isActive()) return
    setRows(txns)
    setHints(settings)
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
    setCategories(nextCategories)
    setLabels(nextLabels)
    setFilters((prev) =>
      pruneMissingIds(
        prev,
        new Set(nextCategories.map((item) => item.id)),
        new Set(nextLabels.map((item) => item.id)),
      ),
    )
    setAccounts(nextAccounts)
  }, [rangeFrom, rangeTo, budgetMonthFrom])

  const refreshBudgets = useCallback(async () => {
    const budgets = await loadAllBudgetProgress(undefined, budgetMonthFrom === null ? undefined : new Date(budgetMonthFrom))
    setBudgetActive(budgets.active)
    setBudgetInactive(budgets.inactive)
  }, [budgetMonthFrom])

  useFocusEffect(
    useCallback(() => {
      let active = true
      void reload(() => active)
      return () => { active = false }
    }, [reload, refreshKey]),
  )

  const budgetRecords = useMemo(
    () => [...budgetActive.map((item) => item.budget), ...budgetInactive],
    [budgetActive, budgetInactive],
  )

  const sorted = useMemo(() => {
    if (!rows) return []
    return [...rows].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [rows])

  const filtered = useMemo(
    () =>
      sorted.filter((item) =>
        transactionMatchesFilters(item, filters, budgetRecords),
      ),
    [sorted, filters, budgetRecords],
  )

  const reviewRows = useMemo(
    () => filtered.filter((item) => item.confirmed === false && !item.ignored),
    [filtered],
  )

  const visible = useMemo(() => {
    const base = reviewOnly ? reviewRows : filtered
    return base.filter((item) => transactionMatchesSearch(item, query))
  }, [filtered, query, reviewOnly, reviewRows])

  const monthTotals = useMemo(() => {
    let spend = 0
    let income = 0
    let transferred = 0
    for (const t of filtered) {
      if (countsAsSpend(t)) spend += t.amountPaise
      else if (countsAsIncome(t)) income += t.amountPaise
      if (countsAsTransfer(t)) transferred += t.amountPaise
    }
    return { spend, income, net: income - spend, transferred }
  }, [filtered])

  const searching = query.trim().length > 0
  const filterCount = activeFilterCount(filters)
  const periodLabel = rangeCaption(filters)
  const monthCursor = activeMonthCursor(filters)
  const monthMode = datePreset === 'month'
  const atCurrentMonth = isCurrentMonthCursor(monthCursor)

  const selectedCount = selected.size
  const unignoreSelected = useMemo(() => {
    if (selectedCount === 0 || !rows) return false
    let matched = 0
    for (const row of rows) {
      if (!selected.has(row.id)) continue
      if (!row.ignored) return false
      matched += 1
    }
    return matched === selectedCount
  }, [rows, selected, selectedCount])
  const shownBudgetActive = useMemo(() => {
    if (filters.budgetIds.length === 0) return budgetActive
    const picked = new Set(filters.budgetIds)
    return budgetActive.filter((item) => picked.has(item.budget.id))
  }, [budgetActive, filters.budgetIds])
  const shownBudgetInactive = useMemo(() => {
    if (filters.budgetIds.length === 0) return budgetInactive
    const picked = new Set(filters.budgetIds)
    return budgetInactive.filter((item) => picked.has(item.id))
  }, [budgetInactive, filters.budgetIds])
  const showBudgetChrome =
    shownBudgetActive.length > 0 || shownBudgetInactive.length > 0

  function exitSelectMode() {
    animateLayout(200)
    setSelecting(false)
    setSelected(new Set())
  }

  useAndroidBackPress(
    useCallback(() => {
      if (selecting) {
        animateLayout(200)
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      if (filterOpen) {
        setFilterOpen(false)
        return true
      }
      // A past month is not a new screen, so back must not leave the app.
      if (!isCurrentMonthView(filters)) {
        setReviewOnly(false)
        setFilters((prev) => withCurrentMonth(prev))
        return true
      }
      return false
    }, [filterOpen, filters, selecting]),
  )

  function enterSelectMode(initial?: string) {
    Keyboard.dismiss()
    animateLayout(200)
    setSelecting(true)
    setSelected(initial ? new Set([initial]) : new Set())
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function shiftMonth(delta: number) {
    if (!monthMode || selecting) return
    if (delta > 0 && atCurrentMonth) return
    const next = shiftMonthCursor(monthCursor, delta)
    setReviewOnly(false)
    setFilters((prev) => ({
      ...prev,
      monthCursor: isCurrentMonthCursor(next) ? null : next,
      filter: { ...prev.filter, date: { preset: 'month' } },
    }))
  }

  monthSwipe.current = {
    enabled: monthMode && !selecting,
    shift: shiftMonth,
  }

  function applySelectedIgnore() {
    const ids = [...selected]
    if (ids.length === 0) return
    const ignored = !unignoreSelected
    void (async () => {
      await setTransactionsIgnored(ids, ignored)
      const chosen = new Set(ids)
      setRows((curr) =>
        (curr ?? []).map((row) =>
          chosen.has(row.id) ? { ...row, ignored } : row,
        ),
      )
      await refreshBudgets()
      exitSelectMode()
    })()
  }

  function confirmDeleteSelected() {
    const ids = [...selected]
    if (ids.length === 0) return
    Alert.alert(
      ids.length === 1
        ? 'Delete transaction?'
        : `Delete ${ids.length} transactions?`,
      'They will be permanently deleted. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await deleteTransactions(ids)
              const gone = new Set(ids)
              setRows((curr) =>
                (curr ?? []).filter((t) => !gone.has(t.id)),
              )
              await refreshBudgets()
              exitSelectMode()
            })()
          },
        },
      ],
    )
  }

  async function dismissActivityHint() {
    animateLayout(200)
    setHints(await updateSettings({ activityHintPending: false }))
  }

  async function dismissExploreTutorial() {
    animateLayout(200)
    setHints(await updateSettings({ exploreTutorialDismissed: true }))
  }

  async function openTutorial() {
    const next = await updateSettings({ tutorialSeen: true })
    setHints(next)
    navigation
      .getParent<NavigationProp<TabParamList>>()
      ?.navigate('Settings', { screen: 'Tutorial' })
  }

  const showHint = hints != null && showActivityHint(hints) && !selecting
  const showTourLink =
    hints != null && showExploreTutorial(hints) && !selecting

  if (rows === null) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.listWrap} {...monthPan.panHandlers}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.list,
          !selecting && styles.listSearchPad,
        ]}
        ListHeaderComponent={
          <View>
            <View style={styles.monthRow}>
              {monthMode ? (
                <TourAnchor id="activity-month" style={styles.monthSwitcher}>
                  <StepChevron
                    direction="back"
                    onPress={() => shiftMonth(-1)}
                    accessibilityLabel="Previous month"
                  />
                  <Text
                    style={styles.monthName}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {periodLabel}
                  </Text>
                  <StepChevron
                    direction="forward"
                    onPress={() => shiftMonth(1)}
                    disabled={atCurrentMonth}
                    accessibilityLabel="Next month"
                  />
                </TourAnchor>
              ) : (
                <TourAnchor id="activity-month" style={styles.monthLead}>
                  <Text style={styles.monthNamePlain} numberOfLines={1}>
                    {periodLabel}
                  </Text>
                </TourAnchor>
              )}
              <View style={styles.monthActions}>
                <Pressable
                  onPress={() =>
                    navigation.push('History', {
                      year: range.from.getFullYear(),
                    })
                  }
                  style={styles.monthAction}
                  hitSlop={{ top: 6, bottom: 6, right: space.lg }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${range.from.getFullYear()} in History`}
                >
                  <Text style={styles.monthActionText}>History</Text>
                </Pressable>
                {selecting ? (
                  <Pressable
                    onPress={exitSelectMode}
                    style={styles.monthAction}
                    hitSlop={{ top: 6, bottom: 6, right: space.lg }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel selection"
                  >
                    <Text style={styles.monthActionText}>Cancel</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
            <Text
              style={[
                styles.hero,
                monthTotals.net > 0
                  ? styles.credit
                  : monthTotals.net < 0
                    ? styles.debit
                    : null,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
            >
              {formatActivityNet(monthTotals.net)}
            </Text>
            <Text style={styles.heroSub}>
              <Text style={styles.credit}>
                {formatPaiseCompact(monthTotals.income)} income
              </Text>
              {' · '}
              <Text style={styles.debit}>
                {formatPaiseCompact(monthTotals.spend)} spend
              </Text>
              {monthTotals.transferred > 0 ? (
                <Text style={styles.moved}>
                  {' · '}
                  {formatPaiseCompact(monthTotals.transferred)} moved
                </Text>
              ) : null}
            </Text>
            {showHint || showTourLink ? (
              <View style={styles.intro}>
                {showHint ? (
                  <View style={styles.introRow}>
                    <Text style={styles.introText}>
                      Activity is this month. History is the whole year.
                    </Text>
                    <Pressable
                      onPress={() => void dismissActivityHint()}
                      style={styles.introDismiss}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss"
                    >
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ) : null}
                {showTourLink ? (
                  <View style={styles.introRow}>
                    <Pressable
                      onPress={() => void openTutorial()}
                      style={styles.introLinkHit}
                      accessibilityRole="button"
                      accessibilityLabel="Explore the tutorial"
                    >
                      <Text style={styles.introLink}>Explore the tutorial</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void dismissExploreTutorial()}
                      style={styles.introDismiss}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss tutorial link"
                    >
                      <Ionicons name="close" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
            {reviewRows.length > 0 ? (
              <Pressable
                onPress={() => setReviewOnly((on) => !on)}
                style={styles.review}
                accessibilityRole="button"
                accessibilityState={{ selected: reviewOnly }}
                accessibilityLabel={
                  reviewOnly
                    ? 'Show every transaction'
                    : `${reviewRows.length} texts to review`
                }
              >
                <View style={styles.reviewCopy}>
                  <Text style={styles.reviewTitle}>
                    {reviewOnly
                      ? 'Showing texts to review'
                      : `${reviewRows.length} text${reviewRows.length === 1 ? '' : 's'} to review`}
                  </Text>
                  <Text style={styles.reviewBody}>
                    Confirm or ignore. They are not in the totals.
                  </Text>
                </View>
                <Text style={styles.reviewMore}>{reviewOnly ? 'All' : '›'}</Text>
              </Pressable>
            ) : null}
            <ActivityBudgets
              active={shownBudgetActive}
              inactive={shownBudgetInactive}
              expanded={budgetsExpanded}
              periodLabel={budgetMonthFrom === null ? undefined : periodLabel}
              fillCollapsed={filters.budgetIds.length > 0 || (budgetMonthFrom !== null && shownBudgetActive.length === 0)}
              onToggle={() => {
                animateLayout(200)
                setBudgetsExpanded((open) => !open)
              }}
            />
            {monthMode ? (
              <Pressable
                onPress={() =>
                  navigation.push('HistoryMonth', { month: monthCursor })
                }
                style={[styles.detailLink, showBudgetChrome && styles.detailLinkAfterBudget]}
                accessibilityRole="button"
                accessibilityLabel={`${periodLabel} in detail`}
              >
                <Text style={styles.detailLinkText}>
                  {periodLabel.replace(/ \d{4}$/, '')} in detail ›
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View
            style={[
              styles.empty,
              showBudgetChrome && styles.emptyUnderHeader,
            ]}
          >
            <Text style={styles.emptyTitle}>
              {sorted.length === 0
                ? datePreset === 'month'
                  ? 'No transactions this month'
                  : 'No transactions in this period'
                : 'No matching transactions'}
            </Text>
            <Text style={styles.emptyBody}>
              {sorted.length === 0
                ? 'Open the Add tab and save a transaction.'
                : searching
                  ? 'Try a note, category, account, label, or amount.'
                  : 'Try different filters.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const isOn = selected.has(item.id)
          const title = activityTitle(item)
          const mark = activityMark(item)
          const fromCaption = formatTxnAccount(
            {
              name: item.accountName,
              institution: item.accountInstitution,
              last4: item.accountLast4,
              type: item.accountType,
              iconKey: item.accountIconKey,
            },
            { fallback: 'bank' },
          )
          const toCaption = item.counterpartyAccountId
            ? formatTxnAccount(
                {
                  name: item.counterpartyAccountName,
                  institution: item.counterpartyAccountInstitution,
                  last4: item.counterpartyAccountLast4,
                  type: item.counterpartyAccountType,
                  iconKey: item.counterpartyAccountIconKey,
                },
                { fallback: 'bank' },
              )
            : null
          const purpose = purposeOf(item)
          const held = item.confirmed === false && !item.ignored
          const quiet = item.ignored || held
          const accountCaption =
            purpose === 'transfer'
              ? formatAccountRoute(fromCaption, toCaption)
              : fromCaption
          const showAccount = Boolean(
            item.accountId ||
              item.accountName ||
              item.accountLast4 ||
              item.counterpartyAccountId,
          )
          const accountMark = item.accountId
            ? {
                iconKey: item.accountIconKey,
                type: item.accountType,
                name: item.accountName,
              }
            : {
                iconKey: item.counterpartyAccountIconKey,
                type: item.counterpartyAccountType,
                name: item.counterpartyAccountName,
              }
          return (
            <Pressable
              onPress={() => {
                if (selecting) toggleSelected(item.id)
                else navigation.navigate('TransactionEditor', { transaction: item })
              }}
              onLongPress={() => {
                if (!selecting) enterSelectMode(item.id)
                else toggleSelected(item.id)
              }}
              delayLongPress={280}
              style={({ pressed }) => [
                styles.row,
                quiet && styles.rowIgnored,
                pressed && styles.rowPressed,
              ]}
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isOn } : undefined}
              accessibilityLabel={
                item.ignored ? `${title}, ignored` : held ? `${title}, needs review` : title
              }
              accessibilityHint={
                selecting ? undefined : 'Opens the transaction. Hold to select.'
              }
            >
              <View style={styles.rowEmoji} accessibilityElementsHidden>
                {mark.kind === 'emoji' ? (
                  <Text style={styles.rowEmojiText}>{mark.value}</Text>
                ) : (
                  <Ionicons
                    name={
                      mark.kind === 'tagged'
                        ? 'pricetag-outline'
                        : mark.kind === 'transfer'
                          ? 'swap-horizontal-outline'
                          : 'alert-circle-outline'
                    }
                    size={22}
                    color={colors.textMuted}
                  />
                )}
              </View>
              <View style={styles.rowMain}>
                <Text
                  style={[
                    styles.rowTitle,
                    quiet && styles.rowTitleIgnored,
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {title}
                </Text>
                <View style={styles.rowMeta}>
                  {item.ignored || held ? (
                    <Text style={[styles.rowMetaText, styles.rowMetaFixed]}>
                      {item.ignored ? 'Ignored · ' : 'Review · '}
                    </Text>
                  ) : null}
                  {showAccount ? (
                    <>
                      <AccountIcon
                        iconKey={accountMark.iconKey}
                        type={accountMark.type ?? 'other'}
                        name={accountMark.name}
                        size={16}
                      />
                      {accountCaption ? (
                        <View style={styles.rowMetaAccount}>
                          <Text
                            style={styles.rowMetaText}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {' '}{accountCaption}
                          </Text>
                        </View>
                      ) : null}
                      <Text style={[styles.rowMetaText, styles.rowMetaFixed]}> · </Text>
                    </>
                  ) : null}
                  <Text style={[styles.rowMetaText, styles.rowMetaFixed]} numberOfLines={1}>
                    {formatWhenRelative(item.createdAt)}
                  </Text>
                </View>
                {item.labels.length > 0 ? (
                  <View style={styles.rowLabelCloud}>
                    {item.labels.map((name) => (
                      <View key={name} style={styles.rowLabelChip}>
                        <Text style={styles.rowLabelChipText} numberOfLines={1}>
                          {name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.rowAmount,
                  quiet
                    ? styles.amountIgnored
                    : purpose === 'spend'
                      ? styles.debit
                      : purpose === 'income'
                        ? styles.credit
                        : styles.amountNeutral,
                ]}
              >
                {amountPrefix(item)}
                {formatPaiseAsInr(item.amountPaise)}
              </Text>
              {selecting ? (
                <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
                  {isOn ? (
                    <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          )
        }}
      />
      </View>

      {selecting ? (
        <View style={styles.footer}>
          <View style={styles.footerActions}>
            <Pressable
              onPress={applySelectedIgnore}
              disabled={selectedCount === 0}
              style={({ pressed }) => [
                styles.ignoreBtn,
                selectedCount === 0 && styles.btnDisabled,
                pressed && selectedCount > 0 && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: selectedCount === 0 }}
              accessibilityLabel={unignoreSelected ? 'Unignore selected' : 'Ignore selected'}
            >
              <Ionicons
                name={unignoreSelected ? 'eye-outline' : 'eye-off-outline'}
                size={18}
                color={colors.primary}
              />
              <Text style={styles.ignoreBtnText}>
                {unignoreSelected ? 'Unignore selected' : 'Ignore selected'}
              </Text>
            </Pressable>
            <Pressable
              onPress={confirmDeleteSelected}
              disabled={selectedCount === 0}
              style={({ pressed }) => [
                styles.deleteBtn,
                selectedCount === 0 && styles.btnDisabled,
                pressed && selectedCount > 0 && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: selectedCount === 0 }}
              accessibilityLabel="Delete selected"
            >
              <Ionicons name="trash-outline" size={18} color={colors.onDanger} />
              <Text style={styles.deleteBtnText}>Delete selected</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <ActivitySearchBar
          value={query}
          onChangeText={setQuery}
          filterCount={filterCount}
          onFilterPress={() => {
            Keyboard.dismiss()
            setFilterOpen(true)
          }}
        />
      )}
      <ActivityFilterSheet
        visible={filterOpen}
        value={filters}
        categories={categories}
        labels={labels}
        budgets={budgetRecords}
        accounts={accounts}
        onApply={setFilters}
        onClose={() => setFilterOpen(false)}
      />
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    fontSize: font.title,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  monthAction: {
    flexShrink: 0,
    minHeight: touchMin - 8,
    justifyContent: 'center',
    paddingLeft: space.sm,
  },
  monthActionText: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.primary,
  },
  monthRow: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    // Arrows start at the amount's inset. History stays on the trailing edge.
    justifyContent: 'flex-start',
  },
  monthLead: { flex: 1, minWidth: 0 },
  monthSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
    gap: space.xs,
  },
  monthName: {
    // Fits “September 2026”, the longest label, so shorter months
    // stay centered and the arrows do not move.
    width: 148,
    flexShrink: 1,
    textAlign: 'center',
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  monthNamePlain: {
    fontSize: font.body,
    fontWeight: '700',
    color: colors.text,
  },
  monthActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    marginLeft: 'auto',
  },
  hero: {
    marginTop: space.sm,
    paddingHorizontal: space.lg,
    fontSize: 40,
    fontWeight: '600',
    letterSpacing: -0.8,
    color: colors.text,
  },
  heroSub: {
    marginTop: space.sm,
    paddingHorizontal: space.lg,
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  moved: { color: colors.textMuted, fontWeight: '600' },
  review: {
    marginTop: space.md,
    marginHorizontal: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  reviewCopy: { flex: 1 },
  reviewTitle: { fontSize: font.body, fontWeight: '700', color: colors.text },
  reviewBody: { marginTop: 2, fontSize: font.caption, color: colors.textMuted },
  reviewMore: { color: colors.textMuted, fontSize: 18, fontWeight: '600' },
  detailLink: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.sm,
    alignSelf: 'flex-start',
  },
  detailLinkAfterBudget: {
    paddingTop: 0,
  },
  detailLinkText: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
  subheadingRow: {
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  subheading: {
    fontSize: font.caption,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  debit: { color: colors.debit },
  credit: { color: colors.credit },
  amountNeutral: { color: colors.text },
  intro: {
    marginTop: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs,
  },
  introRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  introText: {
    flex: 1,
    fontSize: font.small,
    lineHeight: 18,
    color: colors.textMuted,
  },
  introLinkHit: {
    flex: 1,
    minHeight: touchMin - 8,
    justifyContent: 'center',
  },
  introLink: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.primary,
  },
  introDismiss: {
    minWidth: touchMin,
    minHeight: touchMin - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listWrap: {
    flex: 1,
  },
  list: {
    paddingBottom: space.xl,
  },
  listSearchPad: {
    paddingBottom: ACTIVITY_SEARCH_INSET,
  },
  listSpaced: {
    paddingTop: space.sm,
  },
  listEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
  },
  emptyUnderHeader: {
    paddingHorizontal: space.xl,
    paddingVertical: space.xl,
  },
  emptyTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  emptyBody: {
    fontSize: font.small,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  row: {
    minHeight: touchMin + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: space.sm,
  },
  rowPressed: {
    opacity: 0.92,
  },
  rowIgnored: {
    backgroundColor: colors.surfaceMuted,
  },
  amountIgnored: {
    color: colors.textMuted,
  },
  rowEmoji: {
    width: 32,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowEmojiText: {
    fontSize: 22,
    lineHeight: 28,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    marginRight: space.sm,
  },
  rowTitle: {
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
  },
  rowTitleIgnored: {
    color: colors.textMuted,
  },
  rowMeta: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  rowMetaAccount: {
    flexShrink: 1,
    minWidth: 0,
    overflow: 'hidden',
  },
  rowMetaText: {
    fontSize: font.caption,
    color: colors.textMuted,
  },
  rowMetaFixed: {
    flexShrink: 0,
  },
  rowLabelCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  rowLabelChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  rowLabelChipText: {
    fontSize: font.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  rowAmount: {
    fontSize: font.body,
    fontWeight: '700',
  },
  rowActions: {
    width: touchMin,
    minHeight: touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  rowActionsSelect: {
    justifyContent: 'center',
  },
  iconBtn: {
    minWidth: touchMin,
    minHeight: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerActions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  ignoreBtn: {
    flex: 1,
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  ignoreBtnText: {
    color: colors.primary,
    fontSize: font.small,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 1,
  },
  deleteBtn: {
    flex: 1,
    minHeight: touchMin + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  deleteBtnText: {
    color: colors.onDanger,
    fontSize: font.small,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 1,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.88,
  },
})
}
